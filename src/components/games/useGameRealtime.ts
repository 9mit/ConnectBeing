"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { clientAction } from "@/lib/client-action";
import { authorizeRealtimeTopicAction } from "@/actions/realtime-auth";
import { getGameSessionAction, syncActiveGameAction } from "@/actions/games";
import {
  GAME_REACTIONS,
  type GameReaction,
  type GameSessionDTO,
  type GameType,
} from "@/lib/games/types";
import { gameSound } from "@/lib/games/sound";

export interface FloatingReaction {
  id: string;
  emoji: GameReaction;
  fromPartner: boolean;
  offsetX: number;
}

interface UseGameRealtimeOptions {
  coupleId: string;
  userId: string;
  gameType: GameType;
  session: GameSessionDTO | null;
  onRemoteSession: (session: GameSessionDTO) => void;
  onRematchRequest?: (newSessionId: string) => void;
}

export function useGameRealtime({
  coupleId,
  userId,
  gameType,
  session,
  onRemoteSession,
  onRematchRequest,
}: UseGameRealtimeOptions) {
  const [rtPartnerPresent, setRtPartnerPresent] = useState(false);
  const [serverPartnerPresent, setServerPartnerPresent] = useState(false);
  const [channelReady, setChannelReady] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const onRemoteRef = useRef(onRemoteSession);
  onRemoteRef.current = onRemoteSession;
  const onRematchRef = useRef(onRematchRequest);
  onRematchRef.current = onRematchRequest;
  const syncInFlightRef = useRef(false);

  const pushReaction = useCallback((emoji: GameReaction, fromPartner: boolean) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const offsetX = (Math.random() - 0.5) * 60;
    setReactions((prev) => [...prev.slice(-8), { id, emoji, fromPartner, offsetX }]);
    if (fromPartner) gameSound.reaction();
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2200);
  }, []);

  // Fetches specific session ID (used on direct broadcast signal)
  const fetchLatest = useCallback(async (sessionId?: string) => {
    const targetId = sessionId ?? sessionRef.current?.id;
    if (!targetId) return;
    const res = await clientAction(() => getGameSessionAction({ sessionId: targetId }));
    if (res.ok) {
      const current = sessionRef.current;
      if (
        !current ||
        res.data.session.id !== current.id ||
        res.data.session.version > current.version
      ) {
        onRemoteRef.current(res.data.session);
      }
    }
  }, []);

  // Reliable hybrid sync: catches missed broadcasts, new rematches, AND updates Redis presence!
  const syncActive = useCallback(async () => {
    if (syncInFlightRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    syncInFlightRef.current = true;
    try {
      const current = sessionRef.current;
      const res = await clientAction(() =>
        syncActiveGameAction({
          gameType,
          knownSessionId: current?.id,
          knownVersion: current?.version ?? 0,
        }),
      );
      if (res.ok) {
        setServerPartnerPresent(res.data.partnerPresent);
        if (res.data.changed && res.data.session) {
          const incoming = res.data.session;
          if (!current || incoming.id !== current.id || incoming.version > current.version) {
            onRemoteRef.current(incoming);
            if (current && incoming.id !== current.id) {
              onRematchRef.current?.(incoming.id);
            }
          }
        }
      }
    } finally {
      syncInFlightRef.current = false;
    }
  }, [gameType]);

  // 1. Private Supabase Realtime channel (sub-50ms live updates when connected)
  useEffect(() => {
    let disposed = false;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    const topic = `couple:${coupleId}:games`;
    const channel = supabase.channel(topic, {
      config: { private: true, presence: { key: `${userId}:${gameType}` } },
    });
    channelRef.current = channel;

    void clientAction(() => authorizeRealtimeTopicAction(topic)).then((auth) => {
      if (disposed || !auth.ok) {
        setChannelReady(false);
        return;
      }

      channel
        .on("broadcast", { event: "game:update" }, ({ payload }: { payload: Record<string, unknown> }) => {
          if (payload?.gameType !== gameType) return;
          if (payload?.actorUserId === userId) return;
          const incomingId = typeof payload?.sessionId === "string" ? payload.sessionId : null;
          const incomingVersion = typeof payload?.version === "number" ? payload.version : 0;

          if (incomingId && sessionRef.current && incomingId !== sessionRef.current.id) {
            void fetchLatest(incomingId);
            onRematchRef.current?.(incomingId);
            return;
          }

          // For Uno (secret hands), ALWAYS fetch redacted state from server — never trust broadcast state
          const isSecret = gameType === "uno" || payload?.isSecret === true;
          if (!isSecret && payload?.session && typeof payload.session === "object") {
            const candidate = payload.session as GameSessionDTO;
            if (
              candidate.coupleId === coupleId &&
              candidate.gameType === gameType &&
              typeof candidate.version === "number" &&
              (!sessionRef.current || candidate.version > sessionRef.current.version)
            ) {
              onRemoteRef.current(candidate);
              if (sessionRef.current && candidate.version > sessionRef.current.version + 1) {
                void fetchLatest(candidate.id);
              }
              return;
            }
          }

          if (!sessionRef.current || incomingVersion >= sessionRef.current.version) {
            void fetchLatest(incomingId ?? undefined);
          }
        })
        .on("broadcast", { event: "game:new" }, ({ payload }: { payload: Record<string, unknown> }) => {
          if (payload?.gameType !== gameType) return;
          if (payload?.actorUserId === userId) return;
          const newId = typeof payload?.sessionId === "string" ? payload.sessionId : null;
          if (newId) {
            void fetchLatest(newId);
            onRematchRef.current?.(newId);
          }
        })
        .on("broadcast", { event: "game:reaction" }, ({ payload }: { payload: Record<string, unknown> }) => {
          if (payload?.gameType !== gameType) return;
          if (payload?.actorUserId === userId) return;
          const emoji = payload?.emoji as GameReaction;
          if (GAME_REACTIONS.includes(emoji)) {
            pushReaction(emoji, true);
          }
        })
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          const others = Object.keys(state).filter(
            (key) => key !== `${userId}:${gameType}` && key.endsWith(`:${gameType}`),
          );
          setRtPartnerPresent(others.length > 0);
        })
        .subscribe(async (status: string) => {
          if (disposed) return;
          if (status === "SUBSCRIBED") {
            setChannelReady(true);
            await channel.track({ userId, gameType, onlineAt: Date.now() });
          } else if (status === "CHANNEL_ERROR" || status === "CLOSED" || status === "TIMED_OUT") {
            setChannelReady(false);
          }
        });
    });

    const handleReconnect = () => {
      if (document.visibilityState === "visible") {
        void syncActive();
      }
    };
    document.addEventListener("visibilitychange", handleReconnect);
    window.addEventListener("online", handleReconnect);
    window.addEventListener("focus", handleReconnect);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleReconnect);
      window.removeEventListener("online", handleReconnect);
      window.removeEventListener("focus", handleReconnect);
      channelRef.current = null;
      setChannelReady(false);
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId, gameType, fetchLatest, syncActive, pushReaction]);

  // 2. Reliable Redis/DB sync heartbeat — fast (2.5s) when WebSocket isn't subscribed, gentle (10s) when healthy
  //    Avoids saturating Next.js's sequential Server Action queue during active play.
  useEffect(() => {
    void syncActive();
    const intervalMs = channelReady ? 10000 : 2500;
    const timer = setInterval(() => {
      void syncActive();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [channelReady, syncActive]);

  const broadcastMove = useCallback(
    (updatedSession: GameSessionDTO, isSecretState: boolean) => {
      const channel = channelRef.current;
      if (!channel) return;
      void channel.send({
        type: "broadcast",
        event: "game:update",
        payload: {
          gameType,
          sessionId: updatedSession.id,
          version: updatedSession.version,
          actorUserId: userId,
          isSecret: isSecretState,
          // Never broadcast Uno state over WebSocket — partner fetches redacted copy!
          session: isSecretState ? undefined : updatedSession,
          ts: Date.now(),
        },
      });
    },
    [gameType, userId],
  );

  const broadcastNewGame = useCallback(
    (newSessionId: string) => {
      const channel = channelRef.current;
      if (!channel) return;
      void channel.send({
        type: "broadcast",
        event: "game:new",
        payload: {
          gameType,
          sessionId: newSessionId,
          actorUserId: userId,
          ts: Date.now(),
        },
      });
    },
    [gameType, userId],
  );

  const sendReaction = useCallback(
    (emoji: GameReaction) => {
      pushReaction(emoji, false);
      const channel = channelRef.current;
      if (!channel) return;
      void channel.send({
        type: "broadcast",
        event: "game:reaction",
        payload: {
          gameType,
          actorUserId: userId,
          emoji,
          ts: Date.now(),
        },
      });
    },
    [gameType, userId, pushReaction],
  );

  return {
    partnerPresent: rtPartnerPresent || serverPartnerPresent,
    channelReady,
    reactions,
    broadcastMove,
    broadcastNewGame,
    sendReaction,
    refreshSession: syncActive,
  };
}

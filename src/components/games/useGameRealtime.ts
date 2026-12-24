"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { clientAction } from "@/lib/client-action";
import { authorizeRealtimeTopicAction } from "@/actions/realtime-auth";
import { getGameSessionAction } from "@/actions/games";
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
  const [partnerPresent, setPartnerPresent] = useState(false);
  const [channelReady, setChannelReady] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const onRemoteRef = useRef(onRemoteSession);
  onRemoteRef.current = onRemoteSession;
  const onRematchRef = useRef(onRematchRequest);
  onRematchRef.current = onRematchRequest;

  const pushReaction = useCallback((emoji: GameReaction, fromPartner: boolean) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const offsetX = (Math.random() - 0.5) * 60;
    setReactions((prev) => [...prev.slice(-8), { id, emoji, fromPartner, offsetX }]);
    if (fromPartner) gameSound.reaction();
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2200);
  }, []);

  const fetchLatest = useCallback(async (sessionId?: string) => {
    const targetId = sessionId ?? sessionRef.current?.id;
    if (!targetId) return;
    const res = await clientAction(() => getGameSessionAction({ sessionId: targetId }));
    if (res.ok) {
      const current = sessionRef.current;
      if (!current || res.data.session.id !== current.id || res.data.session.version > current.version) {
        onRemoteRef.current(res.data.session);
      }
    }
  }, []);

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
      if (disposed || !auth.ok) return;

      channel
        .on("broadcast", { event: "game:update" }, ({ payload }: { payload: Record<string, unknown> }) => {
          if (payload?.gameType !== gameType) return;
          if (payload?.actorUserId === userId) return;
          const incomingId = typeof payload?.sessionId === "string" ? payload.sessionId : null;
          const incomingVersion = typeof payload?.version === "number" ? payload.version : 0;

          // If this is a new session / rematch started by partner, switch to it cleanly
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
              // Gap detection safety: if version jumped by more than 1, reconcile with server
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
          setPartnerPresent(others.length > 0);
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
        void fetchLatest();
      }
    };
    document.addEventListener("visibilitychange", handleReconnect);
    window.addEventListener("online", handleReconnect);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleReconnect);
      window.removeEventListener("online", handleReconnect);
      channelRef.current = null;
      setChannelReady(false);
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId, gameType, fetchLatest, pushReaction]);

  // Lightweight fallback sync ONLY when Realtime socket isn't connected
  useEffect(() => {
    if (channelReady) return;
    const timer = setInterval(() => {
      void fetchLatest();
    }, 3500);
    return () => clearInterval(timer);
  }, [channelReady, fetchLatest]);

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
    partnerPresent,
    channelReady,
    reactions,
    broadcastMove,
    broadcastNewGame,
    sendReaction,
    refreshSession: fetchLatest,
  };
}

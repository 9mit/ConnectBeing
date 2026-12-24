"use client";

import { clientAction } from "@/lib/client-action";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { motion, AnimatePresence } from "framer-motion";

import Link from "next/link";
import { authorizeRealtimeTopicAction } from "@/actions/realtime-auth";
import { sendNudgeNotificationAction, checkPendingNudgeAction } from "@/actions/nudge";
import { recordHeartbeatAction, getPartnerPresenceAction } from "@/actions/presence";
import {
  getUnreadNotificationsCountAction,
  pollPendingNotificationsAction,
} from "@/actions/notifications";
import { createClient } from "@/lib/supabase/client";

type ConnHealth = "connected" | "reconnecting" | "offline";
type PresenceStatus = "online" | "offline";

export type InAppNotificationItem = {
  id: string;
  title: string;
  body: string;
  kind?: string;
  link?: string | null;
  timestamp: string;
};

type PresenceContextType = {
  partnerOnline: boolean;
  health: ConnHealth;
  myStatus: PresenceStatus;
  toggleMyStatus: () => void;
  nudgePartner: () => Promise<{ ok: boolean; message?: string }>;
  nudgePending: boolean;
  activeNudge: { senderName: string; timestamp: string } | null;
  dismissNudge: () => void;
  unreadNotificationsCount: number;
  activeNotification: InAppNotificationItem | null;
  dismissNotification: () => void;
  refreshNotifications: () => Promise<void>;
};

const PresenceContext = createContext<PresenceContextType>({
  partnerOnline: false,
  health: "offline",
  myStatus: "online",
  toggleMyStatus: () => {},
  nudgePartner: async () => ({ ok: false, message: "Not initialized" }),
  nudgePending: false,
  activeNudge: null,
  dismissNudge: () => {},
  unreadNotificationsCount: 0,
  activeNotification: null,
  dismissNotification: () => {},
  refreshNotifications: async () => {},
});

export function usePresence() {
  return useContext(PresenceContext);
}

// Gentle synthetic notification chime using Web Audio API (zero external assets)
let sharedAudioCtx: AudioContext | null = null;
function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playGentleNudgeSound() {
  try {
    if (typeof window !== "undefined") {
      const soundPref = localStorage.getItem("madlove_sound_enabled");
      if (soundPref === "false") {
        return;
      }
    }

    // Mobile haptic feedback for partner connections
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate([25, 40, 25]);
      } catch {
        // Ignore unsupported vibration constraints
      }
    }

    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.18); // A5

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(440, now); // A4
    osc2.frequency.exponentialRampToValueAtTime(659.25, now + 0.18); // E5

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.5);
    osc2.stop(now + 0.5);
  } catch {
    /* AudioContext not allowed or unsupported */
  }
}

export function PresenceProvider({
  coupleId,
  userId,
  children,
}: {
  coupleId?: string | null;
  userId?: string | null;
  children: ReactNode;
}) {
  const [rtPartnerOnline, setRtPartnerOnline] = useState(false);
  const [serverPartnerOnline, setServerPartnerOnline] = useState(false);
  const partnerOnline = rtPartnerOnline || serverPartnerOnline;
  const [health, setHealth] = useState<ConnHealth>("offline");
  const [myStatus, setMyStatus] = useState<PresenceStatus>("online");
  const [nudgePending, setNudgePending] = useState(false);
  const [activeNudge, setActiveNudge] = useState<{
    senderName: string;
    timestamp: string;
  } | null>(null);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [activeNotification, setActiveNotification] = useState<InAppNotificationItem | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const myStatusRef = useRef<PresenceStatus>("online");
  const syncInFlightRef = useRef(false);
  myStatusRef.current = myStatus;

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await clientAction(() => getUnreadNotificationsCountAction());
      if (res.ok) {
        setUnreadNotificationsCount(res.data.unreadCount);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (coupleId && userId) {
      void refreshNotifications();
    }
  }, [coupleId, userId, refreshNotifications]);

  const triggerNotificationDisplay = useCallback((notif: InAppNotificationItem) => {
    setActiveNotification(notif);
    setUnreadNotificationsCount((c) => c + 1);
    playGentleNudgeSound();

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      try {
        new Notification(notif.title, {
          body: notif.body,
        });
      } catch {
        /* ignore */
      }
    }
  }, []);

  const triggerNudgeDisplay = useCallback((senderName: string, timestamp: string) => {
    setActiveNudge({
      senderName: senderName || "Your partner",
      timestamp: timestamp || new Date().toISOString(),
    });
    triggerNotificationDisplay({
      id: Math.random().toString(),
      title: "🔔 Partner Nudge",
      body: `${senderName || "Your partner"} pinged you to connect! Thinking of you ❤️`,
      kind: "nudge",
      link: "/dashboard",
      timestamp: timestamp || new Date().toISOString(),
    });
  }, [triggerNotificationDisplay]);

  const syncPresence = useCallback(async () => {
    if (!coupleId || !userId || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      const [, res] = await Promise.all([
        clientAction(() => recordHeartbeatAction(myStatusRef.current)),
        clientAction(() => getPartnerPresenceAction()),
      ]);
      if (res.ok) {
        setServerPartnerOnline(res.data.partnerOnline);
      }
    } catch {
      /* ignore network hiccups */
    } finally {
      syncInFlightRef.current = false;
    }
  }, [coupleId, userId]);

  // Main Realtime Connection
  useEffect(() => {
    if (!coupleId || !userId) {
      setHealth("offline");
      setRtPartnerOnline(false);
      setServerPartnerOnline(false);
      return;
    }

    let disposed = false;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      setHealth("offline");
      return;
    }

    const topic = `couple:${coupleId}:presence`;

    void clientAction(() => authorizeRealtimeTopicAction(topic)).then((auth) => {
      if (disposed || !auth.ok) {
        setHealth("offline");
      }
    });

    const channel = supabase.channel(topic, {
      config: { private: true, presence: { key: userId } },
    });
    channelRef.current = channel;

    const updateFromPresenceState = () => {
      if (disposed) return;
      const state = channel.presenceState();
      const otherKeys = Object.keys(state).filter((k) => k !== userId);
      let isPartnerActive = false;
      let isPartnerExplicitlyOffline = false;

      for (const key of otherKeys) {
        const presences = (state[key] || []) as Array<{ online?: boolean }>;
        if (presences.some((p) => p.online !== false)) {
          isPartnerActive = true;
          break;
        }
        if (presences.length > 0 && presences.every((p) => p.online === false)) {
          isPartnerExplicitlyOffline = true;
        }
      }

      setRtPartnerOnline(isPartnerActive);
      // Only clear server fallback when the partner explicitly set quiet/offline mode;
      // otherwise an empty Realtime state (dropped socket / expired JWT) must not hide
      // a valid Redis heartbeat.
      if (!isPartnerActive && isPartnerExplicitlyOffline) {
        setServerPartnerOnline(false);
      }
    };

    channel
      .on("presence", { event: "sync" }, updateFromPresenceState)
      .on("presence", { event: "join" }, updateFromPresenceState)
      .on("presence", { event: "leave" }, updateFromPresenceState)
      .on("broadcast", { event: "nudge" }, ({ payload }: { payload: any }) => {
        if (payload && payload.senderId !== userId) {
          triggerNudgeDisplay(payload.senderName, payload.timestamp);
        }
      })
      .on("broadcast", { event: "notification" }, ({ payload }: { payload: any }) => {
        if (payload && payload.recipientId === userId) {
          triggerNotificationDisplay({
            id: payload.id || Math.random().toString(),
            title: payload.title || "Notification",
            body: payload.body || "",
            kind: payload.kind || "general",
            link: payload.link || null,
            timestamp: payload.timestamp || new Date().toISOString(),
          });
        }
      });

    channel.subscribe(async (status: string) => {
      if (disposed) return;
      if (status === "SUBSCRIBED") {
        setHealth("connected");
        await channel.track({
          userId,
          online: myStatusRef.current === "online",
          at: Date.now(),
        });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setHealth("reconnecting");
      } else if (status === "CLOSED") {
        setHealth("offline");
      }
    });

    const onOnline = () => {
      setHealth("reconnecting");
      void syncPresence();
    };
    const onOffline = () => setHealth("offline");
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void syncPresence();
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId, triggerNudgeDisplay, triggerNotificationDisplay, syncPresence]);

  // Immediate + periodic heartbeat & Redis presence fallback:
  // Back off polling so Next.js's sequential Server Action queue stays responsive
  // for user actions (e.g., chess moves, chat sends). Redis TTL is 120s.
  useEffect(() => {
    if (!coupleId || !userId) return;

    void syncPresence();
    const intervalMs = health === "connected" ? 30000 : 12000;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void syncPresence();
    }, intervalMs);

    return () => {
      clearInterval(interval);
    };
  }, [coupleId, userId, health, syncPresence]);

  // Periodic Nudge Check Fallback (relaxed when Realtime broadcasts are healthy)
  useEffect(() => {
    if (!coupleId || !userId) return;
    let isMounted = true;
    const intervalMs = health === "connected" ? 30000 : 15000;

    const interval = setInterval(async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await clientAction(() => checkPendingNudgeAction());
        if (isMounted && res.ok && res.data.hasNudge) {
          triggerNudgeDisplay(res.data.senderName || "Your partner", res.data.timestamp || "");
        }
      } catch {
        /* ignore */
      }
    }, intervalMs);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [coupleId, userId, health, triggerNudgeDisplay]);

  // Periodic Notifications Check Fallback (relaxed when Realtime broadcasts are healthy)
  useEffect(() => {
    if (!coupleId || !userId) return;
    let isMounted = true;
    const intervalMs = health === "connected" ? 25000 : 12000;

    const interval = setInterval(async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await clientAction(() => pollPendingNotificationsAction());
        if (isMounted && res.ok && res.data.notifications.length > 0) {
          for (const notif of res.data.notifications) {
            triggerNotificationDisplay(notif);
          }
        }
      } catch {
        /* ignore */
      }
    }, intervalMs);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [coupleId, userId, health, triggerNotificationDisplay]);

  // Auto-dismiss nudge after 7s
  useEffect(() => {
    if (!activeNudge) return;
    const timer = setTimeout(() => {
      setActiveNudge(null);
    }, 7000);
    return () => clearTimeout(timer);
  }, [activeNudge]);

  // Auto-dismiss activeNotification after 7s
  useEffect(() => {
    if (!activeNotification) return;
    const timer = setTimeout(() => {
      setActiveNotification(null);
    }, 7000);
    return () => clearTimeout(timer);
  }, [activeNotification]);

  // Manual On/Off Switch
  const toggleMyStatus = useCallback(() => {
    const nextStatus: PresenceStatus = myStatus === "online" ? "offline" : "online";
    setMyStatus(nextStatus);
    myStatusRef.current = nextStatus;

    void clientAction(() => recordHeartbeatAction(nextStatus));

    if (channelRef.current) {
      if (nextStatus === "online") {
        void channelRef.current.track({ userId, online: true, at: Date.now() });
      } else {
        void channelRef.current.track({ userId, online: false, at: Date.now() });
      }
    }
  }, [myStatus, userId]);

  const nudgePartner = useCallback(async (): Promise<{ ok: boolean; message?: string }> => {
    if (!coupleId || !userId) {
      return { ok: false, message: "You are not connected to a couple." };
    }
    setNudgePending(true);
    try {
      const res = await clientAction(() => sendNudgeNotificationAction());
      if (!res.ok) {
        return { ok: false, message: res.error.message };
      }

      // Broadcast via Supabase channel if available
      if (channelRef.current) {
        try {
          await channelRef.current.send({
            type: "broadcast",
            event: "nudge",
            payload: {
              senderId: userId,
              senderName: res.data.senderName,
              timestamp: res.data.timestamp,
            },
          });
        } catch {
          /* broadcast failed, but db & redis notification is already stored */
        }
      }

      return { ok: true, message: "🔔 Ping sent to your partner!" };
    } catch {
      return { ok: false, message: "Unable to send ping." };
    } finally {
      setNudgePending(false);
    }
  }, [coupleId, userId]);

  const dismissNudge = useCallback(() => {
    setActiveNudge(null);
  }, []);

  const dismissNotification = useCallback(() => {
    setActiveNotification(null);
  }, []);

  return (
    <PresenceContext.Provider
      value={{
        partnerOnline,
        health,
        myStatus,
        toggleMyStatus,
        nudgePartner,
        nudgePending,
        activeNudge,
        dismissNudge,
        unreadNotificationsCount,
        activeNotification,
        dismissNotification,
        refreshNotifications,
      }}
    >
      {children}

      {/* Floating Real-time Notification Banner Toast */}
      <AnimatePresence>
        {activeNotification && (
          <motion.div
            initial={{ opacity: 0, y: -60, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -40, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 28 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-50 w-full max-w-md px-4 pointer-events-auto"
          >
            <div className="relative overflow-hidden rounded-3xl border border-amber-200/25 bg-[#0d0216]/95 p-4 sm:p-5 backdrop-blur-3xl shadow-[0_15px_50px_rgba(212,175,55,0.35)] flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-rose-500 to-amber-500 text-2xl border border-amber-300 shadow-[0_0_15px_rgba(244,63,94,0.4)] animate-bounce">
                {activeNotification.kind === "watch"
                  ? "🍿"
                  : activeNotification.kind === "nudge"
                    ? "🔔"
                    : activeNotification.kind === "quiz"
                      ? "❓"
                      : activeNotification.kind === "achievement"
                        ? "🏆"
                        : activeNotification.kind === "verification"
                          ? "💍"
                          : "💬"}
              </div>
              <div className="flex-1 space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  <span>
                    {activeNotification.kind === "watch"
                      ? "Movie Night Date"
                      : activeNotification.kind === "nudge"
                        ? "Heartbeat Ping"
                        : activeNotification.kind === "quiz"
                          ? "Couple Quiz"
                          : "Partner Activity"}
                  </span>
                </div>
                <h4 className="text-sm font-extrabold text-white font-display truncate">
                  {activeNotification.title}
                </h4>
                <p className="text-xs text-slate-300 font-medium line-clamp-2">
                  {activeNotification.body}
                </p>
                {activeNotification.link && (
                  <div className="pt-1">
                    <Link
                      href={activeNotification.link}
                      onClick={() => setActiveNotification(null)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-white transition-colors"
                    >
                      <span>Open Sanctuary Space →</span>
                    </Link>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={dismissNotification}
                className="rounded-full bg-white/10 p-2 text-xs font-bold text-slate-300 hover:bg-white/20 hover:text-white transition-colors shrink-0"
                aria-label="Dismiss notification"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PresenceContext.Provider>
  );
}

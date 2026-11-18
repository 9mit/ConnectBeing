"use client";

import { clientAction } from "@/lib/client-action";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Navigation, Compass, Heart, ShieldCheck } from "lucide-react";

import { recordLocationMinutesAction } from "@/actions/realtime";
import { authorizeRealtimeTopicAction } from "@/actions/realtime-auth";
import { createClient } from "@/lib/supabase/client";

const MapView = dynamic(() => import("@/components/location-map"), { ssr: false });

function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371; // Radius of the Earth in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function LocationShare({
  coupleId,
  userId,
}: {
  coupleId: string;
  userId: string;
}) {
  const [enabled, setEnabled] = useState(false);
  const [partnerPos, setPartnerPos] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const [fuzzyMode, setFuzzyMode] = useState(false);
  const fuzzyModeRef = useRef(false);
  const uptimeRef = useRef(0);
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("madlove_fuzzy_location");
      if (stored === "true") {
        setFuzzyMode(true);
        fuzzyModeRef.current = true;
      }
    }
  }, []);

  const handleFuzzyToggle = (checked: boolean) => {
    setFuzzyMode(checked);
    fuzzyModeRef.current = checked;
    if (typeof window !== "undefined") {
      localStorage.setItem("madlove_fuzzy_location", String(checked));
    }
  };

  useEffect(() => {
    let disposed = false;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    const topic = `couple:${coupleId}:location`;
    const channel = supabase.channel(topic, { config: { private: true } });
    channelRef.current = channel;

    void clientAction(() => authorizeRealtimeTopicAction(topic)).then((auth) => {
      if (disposed || !auth.ok) return;
      channel
        .on("broadcast", { event: "location" }, ({ payload }: { payload: any }) => {
          if (payload.userId !== userId) {
            setPartnerPos({ lat: payload.lat, lng: payload.lng });
          }
        })
        .on("broadcast", { event: "location:off" }, ({ payload }: { payload: any }) => {
          if (payload.userId !== userId) setPartnerPos(null);
        })
        .subscribe();
    });

    return () => {
      disposed = true;
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId]);

  useEffect(() => {
    if (!enabled) return;

    const tick = () => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        console.warn("[location-share] Geolocation is not supported in this environment");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          let lat = pos.coords.latitude;
          let lng = pos.coords.longitude;
          if (fuzzyModeRef.current) {
            lat = Math.round(lat * 100) / 100;
            lng = Math.round(lng * 100) / 100;
          }
          setMyPos({ lat, lng });
          void channelRef.current?.send({
            type: "broadcast",
            event: "location",
            payload: { userId, lat, lng, timestamp: Date.now() },
          });
        },
        (err) => {
          console.warn("[location-share] Geolocation error:", err.message);
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 30000 },
      );
      uptimeRef.current += 0.5;
      if (uptimeRef.current >= 1) {
        const mins = Math.floor(uptimeRef.current);
        uptimeRef.current -= mins;
        void clientAction(() => recordLocationMinutesAction({ minutes: mins }));
      }
    };

    tick();
    const id = setInterval(tick, 30_000);
    return () => {
      clearInterval(id);
      void channelRef.current?.send({
        type: "broadcast",
        event: "location:off",
        payload: { userId },
      });
    };
  }, [enabled, userId]);

  const distanceKm =
    myPos && partnerPos
      ? calculateDistanceKm(myPos.lat, myPos.lng, partnerPos.lat, partnerPos.lng)
      : null;

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-3xl glass-panel border border-amber-500/30 bg-purple-950/50 p-6 md:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-[0_0_35px_rgba(212,175,55,0.12)]">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>Privacy-Preserved Distance Sync</span>
          </span>
          <h1 className="text-3xl font-extrabold text-white font-display mt-1 text-glow-gold">
            Live Distance & Presence
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 font-medium mt-1">
            See the distance separating you and your partner in real time, with end-to-end privacy.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          className={`px-6 py-2.5 rounded-full text-xs font-extrabold uppercase tracking-wider transition-all flex items-center gap-2 shadow-lg ${
            enabled
              ? "bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500 hover:text-white"
              : "btn-madlove-gold"
          }`}
        >
          <Navigation className="w-4 h-4" />
          <span>{enabled ? "Stop Sharing" : "Share Live Location"}</span>
        </button>
      </div>

      {/* Privacy Mode Option */}
      <div className="flex items-center justify-between px-5 py-3 rounded-2xl border border-white/[0.08] bg-purple-950/30 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-white">Approximate Area Privacy Mode</p>
            <p className="text-[11px] text-slate-400">
              Blurs exact coordinates to ~1km city precision to protect private addresses while preserving distance calculations.
            </p>
          </div>
        </div>
        <input
          type="checkbox"
          checked={fuzzyMode}
          onChange={(e) => handleFuzzyToggle(e.target.checked)}
          className="w-4 h-4 accent-amber-400 cursor-pointer ml-4"
        />
      </div>

      {/* Distance Metric Card */}
      {distanceKm !== null ? (
        <div className="rounded-2xl glass-panel border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-purple-950/40 to-pink-500/10 p-6 text-center shadow-lg">
          <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
            Distance Between Souls
          </span>
          <div className="text-4xl font-extrabold text-white font-display mt-1 text-glow-gold flex items-center justify-center gap-2">
            <Heart className="w-6 h-6 text-rose-400 fill-rose-400" />
            <span>{distanceKm === 0 ? "Together in the same room" : `${distanceKm} km apart`}</span>
          </div>
          <p className="text-xs text-slate-300 mt-2">
            No matter the distance, you build your universe together.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl glass-panel p-4 border border-amber-500/15 bg-purple-950/30 text-xs text-slate-300 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {enabled
                ? "Waiting for partner to enable location sharing…"
                : "Enable sharing to see live distance between you and your partner."}
            </span>
          </div>
        </div>
      )}

      {/* Map View */}
      <div className="rounded-3xl overflow-hidden border border-amber-500/30 shadow-2xl">
        <MapView myPos={myPos} partnerPos={partnerPos} />
      </div>
    </div>
  );
}

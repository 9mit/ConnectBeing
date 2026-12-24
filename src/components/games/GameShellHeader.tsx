"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw, Volume2, VolumeX, Wifi } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { GAME_REACTIONS, type GameReaction } from "@/lib/games/types";
import { isGamesMuted, setGamesMuted } from "@/lib/games/sound";
import type { FloatingReaction } from "./useGameRealtime";

interface GameShellHeaderProps {
  title: string;
  subtitle: string;
  partnerName: string;
  partnerPresent: boolean;
  channelReady: boolean;
  isMyTurn: boolean;
  isGameOver: boolean;
  reactions: FloatingReaction[];
  onSendReaction: (emoji: GameReaction) => void;
  onNewGame: () => void;
  isResetting?: boolean;
  extraActions?: React.ReactNode;
}

export function GameShellHeader({
  title,
  subtitle,
  partnerName,
  partnerPresent,
  channelReady,
  isMyTurn,
  isGameOver,
  reactions,
  onSendReaction,
  onNewGame,
  isResetting = false,
  extraActions,
}: GameShellHeaderProps) {
  const [muted, setMuted] = useState(false);
  const [showReactions, setShowReactions] = useState(false);

  useEffect(() => {
    setMuted(isGamesMuted());
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setGamesMuted(next);
  };

  return (
    <div className="relative space-y-2.5">
      {/* Floating reaction particles */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center"
        aria-hidden="true"
      >
        <AnimatePresence>
          {reactions.map((r) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 20, scale: 0.6, x: r.offsetX }}
              animate={{ opacity: 1, y: -140, scale: 1.35, x: r.offsetX * 1.4 }}
              exit={{ opacity: 0, y: -190, scale: 0.9 }}
              transition={{ duration: 1.9, ease: "easeOut" }}
              className="absolute flex flex-col items-center gap-0.5"
            >
              <span className="text-4xl drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]">
                {r.emoji}
              </span>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-black/70 text-[#f7f6f2] border border-white/10">
                {r.fromPartner ? partnerName : "You"}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.06] pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/games"
            className="p-2 -ml-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            aria-label="Back to Games Arcade"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-xl sm:text-2xl font-light text-[#f7f6f2] tracking-tight truncate">
                {title}
              </h1>
              {!isGameOver && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium tracking-wider uppercase border ${
                    isMyTurn
                      ? "bg-amber-400/15 text-amber-200 border-amber-400/30"
                      : "bg-white/[0.03] text-zinc-400 border-white/[0.08]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isMyTurn ? "bg-amber-300 animate-pulse" : "bg-zinc-500"
                    }`}
                  />
                  {isMyTurn ? "Your turn" : `${partnerName}'s turn`}
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 font-light truncate">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Partner live room pill */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] text-[11px]"
            title={channelReady ? "Real-time sync active" : "Reconnecting sync…"}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                partnerPresent
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                  : "bg-zinc-600"
              }`}
            />
            <span className={partnerPresent ? "text-[#f7f6f2] font-medium" : "text-zinc-400"}>
              {partnerPresent ? `${partnerName} in room` : `${partnerName} away`}
            </span>
            <Wifi
              className={`w-3 h-3 hidden sm:block ${
                channelReady ? "text-emerald-400/80" : "text-amber-300/70"
              }`}
            />
          </div>

          {/* Quick reaction popover trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowReactions((v) => !v)}
              title="Send reaction"
              aria-label="Send reaction"
              className="px-2.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] text-xs hover:bg-white/[0.08] transition-colors min-h-[34px]"
            >
              ❤️
            </button>
            <AnimatePresence>
              {showReactions && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.95 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-full mt-2 z-40 flex items-center gap-1 p-1.5 rounded-full bg-[#12141c]/95 backdrop-blur-xl border border-white/[0.12] shadow-2xl"
                >
                  {GAME_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onSendReaction(emoji);
                        setShowReactions(false);
                      }}
                      className="w-9 h-9 rounded-full hover:bg-white/[0.1] active:scale-90 transition-all text-lg flex items-center justify-center"
                    >
                      {emoji}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Mute toggle */}
          <button
            type="button"
            onClick={toggleMute}
            title={muted ? "Unmute sound effects" : "Mute sound effects"}
            aria-label={muted ? "Unmute" : "Mute"}
            className="p-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors min-h-[34px] min-w-[34px] flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {extraActions}

          <button
            type="button"
            onClick={onNewGame}
            disabled={isResetting}
            title="Start a new match"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.1] text-[11px] font-medium text-[#f7f6f2] hover:bg-white/[0.09] transition-all disabled:opacity-50 min-h-[34px]"
          >
            <RotateCcw className={`w-3 h-3 ${isResetting ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">{isGameOver ? "Rematch" : "New Game"}</span>
          </button>
        </div>
      </div>

      {/* Mobile turn pill */}
      {!isGameOver && (
        <div className="sm:hidden flex items-center justify-center">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium tracking-wide border ${
              isMyTurn
                ? "bg-amber-400/15 text-amber-200 border-amber-400/30"
                : "bg-white/[0.03] text-zinc-400 border-white/[0.08]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isMyTurn ? "bg-amber-300 animate-pulse" : "bg-zinc-500"
              }`}
            />
            {isMyTurn ? "Your turn" : `Waiting for ${partnerName}`}
          </span>
        </div>
      )}
    </div>
  );
}

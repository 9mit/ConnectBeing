"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Crown,
  Dices,
  Flame,
  Gamepad2,
  Layers,
  Palette,
  Sparkles,
  Trophy,
} from "lucide-react";
import { GAME_CATALOG, type GameScoreboard, type GameType } from "@/lib/games/types";

interface GamesArcadeClientProps {
  userId: string;
  partnerName: string;
  scoreboard: GameScoreboard;
}

function GameArtIcon({ type }: { type: GameType }) {
  switch (type) {
    case "chess":
      return <Crown className="w-7 h-7 text-[#e6c594]" />;
    case "ludo":
      return <Dices className="w-7 h-7 text-[#f4aab9]" />;
    case "snakes":
      return <Flame className="w-7 h-7 text-[#6ee7b7]" />;
    case "uno":
      return <Layers className="w-7 h-7 text-[#7dd3fc]" />;
  }
}

export function GamesArcadeClient({
  userId,
  partnerName,
  scoreboard,
}: GamesArcadeClientProps) {
  const activeByType = new Map(
    scoreboard.activeSessions.map((s) => [s.gameType, s]),
  );

  return (
    <div className="max-w-5xl mx-auto space-y-10">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-6 pt-2">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.22em] uppercase text-amber-200/80">
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>Play Lounge</span>
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-light text-[#f7f6f2] tracking-tight">
            Games for Two
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 font-light max-w-xl leading-relaxed">
            Private, zero-lag real-time games built exclusively for you and {partnerName}.
            Server-verified rules, instant sync, and zero peeking.
          </p>
        </div>

        {/* Couple Head-to-Head Scoreboard */}
        <div className="flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-[#0e1015] border border-white/[0.08] shrink-0">
          <div className="text-center">
            <p className="text-[10px] uppercase tracking-wider text-zinc-400">You</p>
            <p className="text-2xl font-serif text-[#f7f6f2] leading-tight">
              {scoreboard.overallMyWins}
            </p>
          </div>
          <div className="flex flex-col items-center gap-0.5 px-2 border-x border-white/[0.07]">
            <Trophy className="w-3.5 h-3.5 text-amber-200/80" />
            <span className="text-[9px] font-mono text-zinc-500">
              {scoreboard.totalPlayed} played
            </span>
          </div>
          <div className="text-center">
            <p className="text-[10px] uppercase tracking-wider text-zinc-400 truncate max-w-[72px]">
              {partnerName}
            </p>
            <p className="text-2xl font-serif text-[#f7f6f2] leading-tight">
              {scoreboard.overallPartnerWins}
            </p>
          </div>
        </div>
      </section>

      {/* Active Games Strip */}
      {scoreboard.activeSessions.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[11px] font-medium tracking-[0.2em] uppercase text-zinc-400">
            In Progress
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {scoreboard.activeSessions.map((s) => {
              const meta = GAME_CATALOG.find((g) => g.type === s.gameType);
              if (!meta) return null;
              const isMyTurn = s.currentTurnUserId === userId;
              return (
                <Link
                  key={s.id}
                  href={meta.href}
                  className="group p-4 rounded-2xl bg-[#11131b] border border-white/[0.08] hover:border-white/[0.2] transition-all flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#f7f6f2]">{meta.title}</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        isMyTurn ? "text-amber-200 font-medium" : "text-zinc-400"
                      }`}
                    >
                      {isMyTurn ? "Your turn now" : `${partnerName}'s turn`}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Main 4-Game Showcase Grid */}
      <section className="grid gap-5 sm:grid-cols-2">
        {GAME_CATALOG.map((game, i) => {
          const stat = scoreboard.totals[game.type];
          const active = activeByType.get(game.type);
          const isMyTurn = active?.currentTurnUserId === userId;

          return (
            <motion.div
              key={game.type}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, duration: 0.35 }}
            >
              <Link
                href={game.href}
                className="group relative h-full flex flex-col justify-between p-6 sm:p-7 rounded-3xl bg-[#0e1015] border border-white/[0.07] hover:border-white/[0.18] transition-all overflow-hidden"
              >
                {/* Soft ambient corner tint */}
                <div
                  className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full blur-3xl opacity-30 group-hover:opacity-50 transition-opacity"
                  style={{ backgroundColor: game.accent }}
                  aria-hidden="true"
                />

                <div className="relative z-10 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div
                      className="w-14 h-14 rounded-2xl border border-white/[0.1] flex items-center justify-center group-hover:scale-105 transition-transform"
                      style={{ backgroundColor: game.accentSoft }}
                    >
                      <GameArtIcon type={game.type} />
                    </div>
                    <div className="flex items-center gap-2">
                      {active ? (
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-medium uppercase tracking-wider border ${
                            isMyTurn
                              ? "bg-amber-400/15 text-amber-200 border-amber-400/35"
                              : "bg-white/[0.04] text-zinc-300 border-white/[0.1]"
                          }`}
                        >
                          {isMyTurn ? "Your turn" : "Resume"}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider text-zinc-400 bg-white/[0.03] border border-white/[0.06]">
                          {game.duration}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-400">
                      {game.subtitle}
                    </p>
                    <h2 className="text-2xl font-serif font-light text-[#f7f6f2] mt-0.5">
                      {game.title}
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed mt-2">
                      {game.description}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <span className="text-[11px] text-zinc-400 font-mono">
                    {stat.played > 0
                      ? `You ${stat.myWins} – ${stat.partnerWins} ${partnerName}`
                      : game.vibe}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f7f6f2] group-hover:translate-x-0.5 transition-transform">
                    <span>{active ? "Resume Match" : "Play Now"}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            </motion.div>
          );
        })}
      </section>

      {/* Companion Creative Space Link (Doodle Canvas) */}
      <section>
        <Link
          href="/doodle"
          className="group p-6 rounded-3xl bg-gradient-to-r from-[#12141e] to-[#0e1015] border border-white/[0.07] hover:border-white/[0.16] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-300/10 border border-amber-300/20 flex items-center justify-center shrink-0">
              <Palette className="w-6 h-6 text-amber-200" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-base font-serif font-light text-[#f7f6f2]">
                  Shared Doodle Canvas
                </h3>
                <Sparkles className="w-3.5 h-3.5 text-amber-200/70" />
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Leave midnight sketches, love notes, and playful drawings synced live.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-200 shrink-0">
            <span>Open Sketchbook</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </Link>
      </section>
    </div>
  );
}

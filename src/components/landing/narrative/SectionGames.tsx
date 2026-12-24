"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Crown,
  Dices,
  Flame,
  Layers,
  Palette,
  ShieldCheck,
  Zap,
} from "lucide-react";

const PLAY_ITEMS = [
  {
    name: "Chess",
    tag: "Strategy",
    desc: "Full tournament-legal rules — castling, en passant, promotion, checkmate, draw offers, and SAN move history.",
    accent: "#e6c594",
    soft: "rgba(230, 197, 148, 0.12)",
    icon: Crown,
  },
  {
    name: "Ludo",
    tag: "Classic Duel",
    desc: "Symmetrical Rose vs Champagne board, 8 star safe zones, captures, bonus rolls, and server-verified fair dice.",
    accent: "#f4aab9",
    soft: "rgba(244, 170, 185, 0.12)",
    icon: Dices,
  },
  {
    name: "Snakes & Ladders",
    tag: "Pure Joy",
    desc: "10×10 serpentine ascent with golden brass ladders, curved serpents, exact-100 finish, and silky spring hops.",
    accent: "#6ee7b7",
    soft: "rgba(110, 231, 183, 0.12)",
    icon: Flame,
  },
  {
    name: "Uno",
    tag: "Zero-Peek",
    desc: "Complete 108-card deck with Skip/Reverse extra turns, Wild Draw 4, UNO calls, Catch penalties, and anti-peek hands.",
    accent: "#7dd3fc",
    soft: "rgba(125, 211, 252, 0.12)",
    icon: Layers,
  },
];

export function SectionGames() {
  return (
    <section
      id="games"
      className="landing-section relative py-20 md:py-28 px-5"
      aria-label="Real-Time Play Lounge"
    >
      <div className="relative z-10 mx-auto max-w-5xl space-y-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.35 }}
          className="text-center max-w-2xl mx-auto space-y-3"
        >
          <p className="font-mono text-[10px] md:text-[11px] uppercase tracking-[0.28em] text-[#e6c594]">
            Play Lounge · Live Together
          </p>
          <h2 className="font-serif text-[clamp(2.2rem,5vw,3.6rem)] font-light tracking-[-0.015em] leading-[1.1] text-[#f7f6f2]">
            Late-night games, <br />
            <span className="font-serif italic font-normal text-[#efe7d8]">
              without the lag or noise.
            </span>
          </h2>
          <p className="text-sm md:text-base text-zinc-300/80 font-sans font-light leading-relaxed">
            Every move is validated server-side with optimistic concurrency and streamed instantaneously over your private couple channel.
          </p>
        </motion.div>

        <div className="grid gap-5 sm:grid-cols-2">
          {PLAY_ITEMS.map((item, i) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.name}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ duration: 0.32, delay: i * 0.04 }}
                className="group relative p-6 sm:p-7 rounded-3xl bg-[#0c0d14]/85 border border-white/[0.08] hover:border-white/[0.18] transition-all overflow-hidden"
              >
                <div
                  className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full blur-3xl opacity-25 group-hover:opacity-45 transition-opacity"
                  style={{ backgroundColor: item.accent }}
                  aria-hidden="true"
                />
                <div className="relative z-10 flex items-start justify-between gap-4">
                  <div
                    className="w-12 h-12 rounded-2xl border border-white/[0.1] flex items-center justify-center"
                    style={{ backgroundColor: item.soft }}
                  >
                    <Icon className="w-6 h-6" style={{ color: item.accent }} />
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider text-zinc-300 bg-white/[0.04] border border-white/[0.08]">
                    {item.tag}
                  </span>
                </div>
                <div className="relative z-10 mt-5 space-y-2">
                  <h3 className="font-serif text-2xl font-light text-[#f7f6f2]">
                    {item.name}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Highlight Strip: Doodle + Real-Time Architecture */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.35 }}
          className="rounded-3xl bg-gradient-to-r from-[#11121c] via-[#0c0d14] to-[#11121c] border border-white/[0.08] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
        >
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#e6c594]/10 border border-[#e6c594]/25 flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5 text-[#e6c594]" />
            </div>
            <div>
              <h3 className="font-serif text-xl font-light text-[#f7f6f2]">
                Plus a real-time Shared Doodle Canvas
              </h3>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-[11px] font-mono text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <Zap className="w-3 h-3 text-[#e6c594]" /> Live Broadcast Sync
                </span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400/80" /> Private Couple Channel
                </span>
              </div>
            </div>
          </div>

          <Link
            href="/register"
            className="btn-cta-primary shrink-0 w-full md:w-auto"
          >
            <span>Start Playing Together</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </motion.div>
      </div>
    </section>
  );
}

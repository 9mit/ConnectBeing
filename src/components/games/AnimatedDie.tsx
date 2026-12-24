"use client";

import { motion } from "framer-motion";

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

interface AnimatedDieProps {
  value: number | null;
  rolling: boolean;
  canRoll: boolean;
  accent?: "rose" | "gold" | "emerald";
  onClick?: () => void;
  size?: "md" | "lg";
}

export function AnimatedDie({
  value,
  rolling,
  canRoll,
  accent = "gold",
  onClick,
  size = "lg",
}: AnimatedDieProps) {
  const pips = value && PIP_POSITIONS[value] ? PIP_POSITIONS[value] : [];
  const dim = size === "lg" ? "w-16 h-16 sm:w-[72px] sm:h-[72px]" : "w-12 h-12";
  const ring =
    accent === "rose"
      ? "ring-rose-300/60 shadow-[0_0_24px_rgba(244,170,185,0.28)]"
      : accent === "emerald"
        ? "ring-emerald-300/60 shadow-[0_0_24px_rgba(110,231,183,0.28)]"
        : "ring-amber-300/60 shadow-[0_0_24px_rgba(230,197,148,0.28)]";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={!canRoll || rolling}
      aria-label={value ? `Die showing ${value}. ${canRoll ? "Click to roll" : ""}` : "Roll die"}
      animate={
        rolling
          ? {
              rotate: [0, 18, -22, 16, -12, 0],
              scale: [1, 1.08, 0.96, 1.06, 1],
            }
          : { rotate: 0, scale: 1 }
      }
      transition={{ duration: 0.45, ease: "easeInOut" }}
      whileTap={canRoll ? { scale: 0.93 } : undefined}
      className={`${dim} relative rounded-2xl bg-gradient-to-br from-[#faf8f2] to-[#e4decb] border border-white/80 shadow-[0_8px_24px_rgba(0,0,0,0.45),inset_0_2px_0_rgba(255,255,255,0.9)] flex items-center justify-center transition-all ${
        canRoll && !rolling ? `ring-2 ${ring} cursor-pointer hover:-translate-y-0.5` : "opacity-80 cursor-default"
      }`}
    >
      {value ? (
        <svg viewBox="0 0 100 100" className="w-full h-full p-1">
          {pips.map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r="9.5"
              fill={
                value === 1 || value === 6
                  ? accent === "rose"
                    ? "#be185d"
                    : accent === "emerald"
                      ? "#047857"
                      : "#92400e"
                  : "#18181b"
              }
            />
          ))}
        </svg>
      ) : (
        <span className="text-[10px] font-semibold tracking-wider uppercase text-zinc-700">
          Roll
        </span>
      )}
    </motion.button>
  );
}

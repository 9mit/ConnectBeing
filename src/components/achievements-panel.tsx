"use client";

import { clientAction } from "@/lib/client-action";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Sparkles, Lock } from "lucide-react";

import { listAchievementsAction } from "@/actions/achievements";
import { formatDateMedium } from "@/lib/date";

type AchievementItem = {
  code: string;
  title: string;
  description: string;
  icon: string;
  tier: string;
  unlocked: boolean;
  unlockedAt: string | null;
};

const TIERS = [
  { value: "all", label: "All Trophies" },
  { value: "celestial", label: "👑 Celestial" },
  { value: "gold", label: "✨ Gold" },
  { value: "silver", label: "💎 Silver" },
  { value: "bronze", label: "🌟 Bronze" },
] as const;

function getTierStyle(tier: string, unlocked: boolean) {
  if (!unlocked) {
    return "border-white/[0.08] bg-white/[0.03] opacity-50 grayscale";
  }

  switch (tier) {
    case "celestial":
      return "border-amber-200/40 bg-gradient-to-br from-amber-300/15 via-rose-300/10 to-[#12141c] shadow-[0_8px_30px_rgba(0,0,0,0.45)]";
    case "gold":
      return "border-amber-200/30 bg-gradient-to-br from-amber-300/10 to-[#0e1015] shadow-[0_8px_24px_rgba(0,0,0,0.35)]";
    case "silver":
      return "border-zinc-300/25 bg-gradient-to-br from-zinc-300/10 to-[#0e1015] shadow-[0_6px_18px_rgba(0,0,0,0.3)]";
    case "bronze":
    default:
      return "border-amber-500/20 bg-gradient-to-br from-amber-700/10 to-[#0e1015] shadow-sm";
  }
}

export function AchievementsPanel({
  initialData,
}: {
  initialData?: { items: AchievementItem[]; unlockedCount: number; totalCount: number };
} = {}) {
  const [items, setItems] = useState<AchievementItem[]>(initialData?.items ?? []);
  const [unlockedCount, setUnlockedCount] = useState(initialData?.unlockedCount ?? 0);
  const [totalCount, setTotalCount] = useState(initialData?.totalCount ?? 0);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(!initialData);

  async function loadData() {
    const res = await clientAction(() => listAchievementsAction());
    if (res.ok) {
      setItems(res.data.items);
      setUnlockedCount(res.data.unlockedCount);
      setTotalCount(res.data.totalCount);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!initialData) {
      void loadData();
    }
  }, [initialData]);

  const filtered =
    filter === "all" ? items : items.filter((i) => i.tier === filter);

  const progressPercent = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-10 max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-3xl glass-panel border border-white/[0.1] bg-[#0e1015] p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-[0_12px_36px_rgba(0,0,0,0.4)]">
        <div className="space-y-1 text-center md:text-left">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-400">
            Couple Milestones & Badges
          </span>
          <h1 className="text-3xl font-extrabold text-white font-display mt-1">
            Trophy Vault
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 font-medium max-w-md">
            Celebrate every milestone, ritual completed, and intimate memory forged in your universe.
          </p>
        </div>

        {/* Progress Display */}
        <div className="flex items-center gap-4 bg-[#12141c]/95 border border-white/[0.1] px-6 py-4 rounded-2xl shadow-inner">
          <div className="text-center">
            <span className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 to-amber-400 font-display">
              {progressPercent}%
            </span>
            <span className="block text-[9px] font-bold tracking-widest uppercase text-slate-400 mt-0.5">
              Completed
            </span>
          </div>
          <div className="w-px h-10 bg-amber-500/20" />
          <div className="text-center">
            <span className="text-2xl font-bold text-white font-display">
              {unlockedCount} / {totalCount}
            </span>
            <span className="block text-[9px] font-bold tracking-widest uppercase text-amber-400/80 mt-0.5">
              Unlocked
            </span>
          </div>
        </div>
      </div>

      {/* Tier Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {TIERS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setFilter(t.value)}
            className={`px-4 py-2 rounded-full text-xs font-bold tracking-wider uppercase transition-all whitespace-nowrap ${
              filter === t.value
                ? "bg-amber-500/20 text-amber-300 border border-amber-200/25 shadow-[0_0_12px_rgba(212,175,55,0.2)]"
                : "bg-white/[0.03] text-slate-400 border border-white/[0.08] hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Trophies Grid */}
      {loading ? (
        <p className="text-sm text-amber-300/70 italic py-12 text-center">Loading trophies…</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-2">
          {filtered.map((item, idx) => {
            const isUnlocked = item.unlocked;
            const style = getTierStyle(item.tier, isUnlocked);

            return (
              <motion.div
                key={item.code}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05 }}
                className={`rounded-2xl glass-panel p-5 border flex items-start gap-4 transition-all duration-300 ${style}`}
              >
                {/* Trophy Icon */}
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shrink-0 border ${
                    isUnlocked
                      ? "bg-amber-500/20 border-amber-400/60 shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
                      : "bg-[#0e1015] border-white/[0.08] text-slate-600"
                  }`}
                >
                  {isUnlocked ? item.icon : <Lock className="w-5 h-5 text-slate-500" />}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-white text-base font-display truncate">
                      {item.title}
                    </h3>
                    <span className="text-[9px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/[0.04] text-amber-300 border border-white/[0.07] shrink-0">
                      {item.tier}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 font-medium leading-relaxed">
                    {item.description}
                  </p>

                  {isUnlocked && item.unlockedAt && (
                    <p className="text-[10px] text-amber-400/80 pt-1 font-semibold flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      Unlocked on {formatDateMedium(item.unlockedAt)}
                    </p>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { matchmakingProfiles } from "@/db/schema";
import { getUserMatchmakingCounts, isUserQuarantined } from "@/features/matchmaking";
import { requireOnboardedUser, redirectPathForAuthError } from "@/lib/auth";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default async function OnboardingDecisionPage() {
  let user;
  try {
    user = await requireOnboardedUser();
  } catch (error) {
    redirect(redirectPathForAuthError(error));
  }

  // If already in an active couple, go straight to dashboard
  if (user.couple && user.couple.status === "active" && user.couple.userBId) {
    redirect("/dashboard");
  }

  // Check if a returning single user already registered for matchmaking
  const [matchProfile, counts, quarantined] = await Promise.all([
    db.query.matchmakingProfiles.findFirst({
      where: eq(matchmakingProfiles.userId, user.id),
      columns: {
        matchmakingEnabled: true,
        matchmakingPaused: true,
      },
    }),
    getUserMatchmakingCounts(user.id),
    isUserQuarantined(user.id),
  ]);

  const isRegisteredForMatchmaking = Boolean(matchProfile?.matchmakingEnabled);

  return (
    <div className="min-h-screen bg-[#07020f] text-slate-100 px-4 py-16 relative overflow-hidden flex items-center justify-center">
      {/* Ambient background glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full blur-[140px] opacity-20 bg-gradient-to-br from-amber-500 via-rose-500 to-purple-600 pointer-events-none" />
      <div className="absolute bottom-10 -right-20 w-[400px] h-[400px] rounded-full blur-[120px] opacity-15 bg-amber-400 pointer-events-none" />

      <div className="mx-auto max-w-2xl relative z-10 space-y-10 text-center w-full">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/[0.1] bg-[#0e1015] text-[11px] font-bold uppercase tracking-widest text-amber-300">
            <span>✨</span> {BRAND.name} Sanctuary
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-300 to-amber-500 font-display">
            Do you already have someone?
          </h1>
          <p className="text-sm sm:text-base text-slate-300 max-w-lg mx-auto leading-relaxed">
            {BRAND.name} is crafted for authentic, private connection. Choose how you would like to begin.
          </p>
        </div>

        {isRegisteredForMatchmaking && (
          <div className={`p-5 rounded-3xl border backdrop-blur-xl text-left flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl ${quarantined ? "border-rose-500/30 bg-rose-500/10" : "border-amber-300/25 bg-amber-500/10"}`}>
            <div className="space-y-1">
              <div className={`inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest ${quarantined ? "text-rose-300" : "text-amber-300"}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${quarantined ? "bg-rose-400" : "bg-amber-400 animate-pulse"}`} aria-hidden="true" />
                {quarantined
                  ? "Matchmaking Temporarily Unavailable"
                  : counts.connectionCount > 0
                    ? `${counts.connectionCount} Mutual Match${counts.connectionCount > 1 ? "es" : ""} Ready`
                    : matchProfile?.matchmakingPaused
                      ? "Matchmaking Paused · No Match Yet"
                      : "Matchmaking Active · No Match Yet"}
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {quarantined
                  ? "Your compatibility discovery profile is temporarily paused pending a safety review. You will not appear in discovery while this review is active."
                  : counts.connectionCount > 0
                    ? "Great news! You have a mutual compatibility match waiting for your introduction."
                    : matchProfile?.matchmakingPaused
                      ? "You are registered for matchmaking, and your discovery is currently paused. No match has been made yet — resume anytime to keep looking."
                      : counts.interestsSentCount > 0
                        ? `You are registered and we're still looking — no mutual match has been made yet (${counts.interestsSentCount} interest${counts.interestsSentCount > 1 ? "s" : ""} noted). We'll update you here as soon as someone compatible connects.`
                        : "You are registered in compatibility discovery, and no match has been made yet. We're waiting for a verified, compatible single member who meets our standards."}
              </p>
            </div>
            <Link
              href="/matchmaking"
              className="py-2.5 px-4 rounded-xl border border-amber-200/30 bg-amber-500/20 text-amber-200 text-xs font-bold uppercase tracking-wider hover:bg-amber-500 hover:text-slate-950 transition-all shrink-0"
            >
              {counts.connectionCount > 0 && !quarantined ? "View Match →" : "Check Status →"}
            </Link>
          </div>
        )}

        <div className="grid gap-6 sm:grid-cols-2 text-left">
          {/* Card A: I have my person */}
          <Link
            href="/invite"
            className="group relative flex flex-col justify-between p-8 rounded-3xl border border-white/[0.1] bg-gradient-to-b from-purple-950/70 to-[#0c0418]/90 backdrop-blur-2xl hover:border-amber-400 hover:shadow-[0_0_35px_rgba(212,175,55,0.25)] transition-all duration-300"
          >
            <div className="space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-500/20 to-amber-500/20 border border-white/[0.1] flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">
                ❤️
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400/80">
                  Primary Path
                </span>
                <h2 className="text-2xl font-bold text-white font-display mt-0.5 group-hover:text-amber-200 transition-colors">
                  I have my person
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Generate a single-use, cryptographically verified partner link to unlock your private 2-person digital home.
              </p>
            </div>

            <div className="mt-8 pt-4 border-t border-white/[0.07] flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300 group-hover:text-amber-100">
              <span>Create Partner Invite</span>
              <span className="text-lg">→</span>
            </div>
          </Link>

          {/* Card B: I wanna try my luck */}
          <Link
            href="/matchmaking"
            className="group relative flex flex-col justify-between p-8 rounded-3xl border border-white/[0.08] bg-gradient-to-b from-purple-950/40 to-[#0a0316]/90 backdrop-blur-2xl hover:border-amber-200/25 hover:shadow-[0_0_35px_rgba(168,85,247,0.2)] transition-all duration-300"
          >
            <div className="space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-500/20 to-indigo-500/20 border border-purple-500/30 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">
                ✨
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-purple-400">
                  Discovery Layer
                </span>
                <h2 className="text-2xl font-bold text-white font-display mt-0.5 group-hover:text-[#f7f6f2] transition-colors">
                  I wanna try my luck
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Voluntarily enter our privacy-first compatibility engine to discover a potentially compatible person based on values and shared vibe.
              </p>
            </div>

            <div className="mt-8 pt-4 border-t border-white/[0.08] flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-300 group-hover:text-amber-200">
              <span>{isRegisteredForMatchmaking ? "Check Match Status" : "Explore Compatibility"}</span>
              <span className="text-lg">→</span>
            </div>
          </Link>
        </div>

        <div className="p-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] text-xs text-slate-400 max-w-lg mx-auto flex items-center gap-3 text-left">
          <span className="text-base flex-shrink-0">🔒</span>
          <span>
            <strong>Zero Pressure & Private:</strong> Other users will never see your identity, email, or exact location. Mutual consent is strictly required before any introduction.
          </span>
        </div>
      </div>
    </div>
  );
}

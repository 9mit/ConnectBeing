import Link from "next/link";
import { ArrowLeft, Lock, Shield, Key, EyeOff, HardDriveDownload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PrivacyPanel } from "@/components/privacy-panel";
import { getAuthenticatedUserContext } from "@/lib/auth";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const metadata = {
  title: BRAND.formatTitle("Privacy & Data Protection"),
  description: "End-to-end encryption keys, couple isolation guarantees, and complete data ownership.",
};

export default async function PrivacyPage() {
  const ctx = await getAuthenticatedUserContext();

  if (ctx.activeCouple && ctx.user) {
    return (
      <AppShell coupleId={ctx.activeCouple.id} userId={ctx.user.id}>
        <PrivacyPanel />
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-[#07080b] text-[#f7f6f2] flex flex-col justify-between selection:bg-amber-200/20 selection:text-amber-100">
      <header className="border-b border-white/[0.06] bg-[#07080b]/85 backdrop-blur-xl px-6 py-4 sticky top-0 z-50">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-xs text-zinc-400 hover:text-[#f7f6f2] transition-colors">
            <ArrowLeft className="w-4 h-4" />
            <span>Return to {BRAND.name}</span>
          </Link>
          <div className="text-right">
            <span className="font-serif font-light tracking-[0.2em] text-[#f7f6f2] text-sm">{BRAND.mark}</span>
            <span className="block text-[9px] uppercase tracking-[0.2em] text-zinc-500">Sanctuary For Two</span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-14 space-y-12">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-white/[0.1] bg-[#0e1015] text-[10px] font-mono text-[#e6c594] uppercase tracking-[0.2em]">
            <Lock className="w-3 h-3" />
            <span>Cryptographic Privacy Commitment</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-light font-serif tracking-tight text-[#f7f6f2]">
            Privacy &amp; Data Sovereignty
          </h1>
          <p className="text-zinc-300 text-sm sm:text-base font-light leading-relaxed max-w-2xl">
            {BRAND.name} is engineered around a radical principle: an audience of exactly one. Your conversations, photos, time capsules, games, and watch sessions are strictly pair-isolated and never commodified.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-[#e6c594]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Strict Zero-Knowledge Routing</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Every message, doodle, game session, and media transmission is bound strictly to your two authenticated partner identities. No other couple or user can access your room or stream.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <EyeOff className="w-4 h-4 text-[#f4aab9]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Zero Telemetry &amp; Zero Ads</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              We do not run ad networks, data brokers, or behavioral tracking pixels. Your intimacy is not monetized, mined, or sold.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Key className="w-4 h-4 text-[#e6c594]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Pairwise ECDH P-256 E2EE</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Whisper chat messages utilize ECDH P-256 key exchange derived locally on user devices. Private keys never leave your device storage.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <HardDriveDownload className="w-4 h-4 text-[#f4aab9]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Complete Data Portability &amp; Deletion</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Both partners possess full sovereignty: export your complete shared archive at any time or trigger cryptographic dissolution with one click.
            </p>
          </div>
        </div>

        <div className="border-t border-white/[0.07] pt-8 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-zinc-500 font-mono">
            Last updated: December 2026 · {BRAND.name} Platform
          </p>
          <Link
            href="/login"
            className="px-6 py-2.5 rounded-full bg-[#f7f6f2] hover:bg-white text-[#07080b] font-semibold text-xs tracking-wider uppercase transition-all"
          >
            Sign In to Sanctuary
          </Link>
        </div>
      </main>

      <footer className="border-t border-white/[0.06] py-6 text-center text-xs text-zinc-600">
        {BRAND.name} · Two lights. One sky.
      </footer>
    </div>
  );
}

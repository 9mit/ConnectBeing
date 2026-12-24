import Link from "next/link";
import { ArrowLeft, ShieldCheck, Database, KeyRound, Cpu, Terminal } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { SecurityPanel } from "@/components/security-panel";
import { getAuthenticatedUserContext } from "@/lib/auth";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const metadata = {
  title: BRAND.formatTitle("Security Center"),
  description: "Account protection, cryptographic architecture, and session security.",
};

export default async function SecurityPage() {
  const ctx = await getAuthenticatedUserContext();

  if (ctx.activeCouple && ctx.user) {
    return (
      <AppShell coupleId={ctx.activeCouple.id} userId={ctx.user.id}>
        <SecurityPanel />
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
            <span className="block text-[9px] uppercase tracking-[0.2em] text-zinc-500">Security Architecture</span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-14 space-y-12">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-white/[0.1] bg-[#0e1015] text-[10px] font-mono text-[#e6c594] uppercase tracking-[0.2em]">
            <ShieldCheck className="w-3 h-3" />
            <span>Security Architecture &amp; Threat Model</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-light font-serif tracking-tight text-[#f7f6f2]">
            Security Overview
          </h1>
          <p className="text-zinc-300 text-sm sm:text-base font-light leading-relaxed max-w-2xl">
            {BRAND.name} implements defense-in-depth: strict server-side authorization, cryptographic session signing, PostgreSQL Row Level Security (RLS), zero-peek game projections, and isolated real-time channel topics.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Database className="w-4 h-4 text-[#e6c594]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Database Row-Level Security (RLS)</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Every database query enforces PostgreSQL tenant isolation. Functions verify active couple membership at the engine level, preventing cross-couple leakage across chats, quizzes, doodles, and games.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[#f4aab9]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">HMAC Signed Session Tokens</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Session state uses cryptographically signed, HTTP-only, SameSite=Lax cookies with server-checked revocation versions. Tokens cannot be forged or tampered with on the client.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-[#e6c594]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Deterministic Authorization</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Authorization derives strictly from authenticated server identity: Auth User → User Record → Couple Membership. Client-supplied IDs are never trusted as authority.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0e1015] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Terminal className="w-4 h-4 text-[#f4aab9]" />
              <h2 className="text-base font-medium text-[#f7f6f2]">Zero-Peek Game &amp; Realtime Integrity</h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Game moves run server-side with optimistic concurrency checks and CSPRNG dice. Uno hands are projected strictly per-user and never broadcast over WebSockets.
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

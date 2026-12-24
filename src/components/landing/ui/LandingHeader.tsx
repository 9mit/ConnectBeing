"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { SITE } from "@/content/site";

export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 8);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className="fixed top-0 inset-x-0 z-50 pointer-events-none transition-all duration-200">
      <div
        className={`w-full transition-all duration-200 ${
          scrolled
            ? "bg-[#050508]/95 backdrop-blur-xl border-b border-white/[0.08] py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)]"
            : "bg-gradient-to-b from-[#050508]/90 via-[#050508]/45 to-transparent py-4"
        }`}
      >
        <nav
          className="pointer-events-auto mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8"
          aria-label={SITE.brand}
        >
          {/* Brand Wordmark */}
          <Link
            href="/"
            className="group flex items-center gap-2 rounded-sm"
            aria-label={`${SITE.brand} home`}
          >
            <span className="font-serif text-2xl font-light tracking-[0.06em] text-[#f7f6f2] group-hover:text-white transition-colors">
              {SITE.brandMark}
            </span>
          </Link>

          {/* Editorial Navigation */}
          <div className="hidden md:flex items-center gap-8 font-sans text-[11px] uppercase tracking-[0.18em] text-zinc-400">
            <a href="#why-sanctuary" className="hover:text-[#f7f6f2] transition-colors">
              Why {SITE.brand}
            </a>
            <a href="#experience" className="hover:text-[#f7f6f2] transition-colors">
              Experience
            </a>
            <a href="#games" className="hover:text-[#f7f6f2] transition-colors">
              Play Lounge
            </a>
            <a href="#privacy" className="hover:text-[#f7f6f2] transition-colors">
              Privacy
            </a>
          </div>

          {/* Auth Actions */}
          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="text-xs font-sans font-medium text-zinc-300 hover:text-white tracking-wide transition-colors min-h-[40px] px-4 inline-flex items-center justify-center rounded-full border border-white/[0.12] hover:border-white/[0.25] bg-white/[0.03] hover:bg-white/[0.08]"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="hidden sm:inline-flex text-xs font-sans font-semibold text-[#07080b] bg-[#f7f6f2] hover:bg-white tracking-wide transition-all min-h-[40px] px-5 items-center justify-center rounded-full shadow-sm"
            >
              Begin
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}

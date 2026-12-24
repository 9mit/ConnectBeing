"use client";

import { useRef, useEffect, useState } from "react";
import { motion } from "framer-motion";
import Image from "next/image";
import { Lock, ArrowDown } from "lucide-react";

import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { BeginStoryButton } from "../ui/BeginStoryButton";
import { BRAND } from "@/lib/brand";

export function HeroCopy() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const prefersReduced = usePrefersReducedMotion();

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.setAttribute("webkit-playsinline", "true");
      videoRef.current.setAttribute("playsinline", "true");
      if (!prefersReduced) {
        videoRef.current.muted = true;
        const playPromise = videoRef.current.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            setVideoError(true);
          });
        }
      }
    }
  }, [prefersReduced]);

  return (
    <section
      className="landing-section landing-hero relative min-h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-center text-center px-5 pt-28 pb-12"
      aria-label={`${BRAND.name} sanctuary hero`}
    >
      {/* Full-Screen Video Background */}
      <div className="hero-fullscreen-video-container" aria-hidden="true">
        {prefersReduced || videoError ? (
          <Image
            src="/souls-poster.jpg"
            alt="Two luminous souls connecting across space"
            fill
            priority
            sizes="100vw"
            className="hero-fullscreen-video"
          />
        ) : (
          <video
            ref={videoRef}
            poster="/souls-poster.jpg"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onLoadedData={() => setVideoLoaded(true)}
            onError={() => setVideoError(true)}
            className={`hero-fullscreen-video transition-opacity duration-1000 ${
              videoLoaded ? "opacity-100" : "opacity-80"
            }`}
            aria-label="Two luminous souls connecting in cosmic warmth"
          >
            <source src="/souls.mp4" type="video/mp4" />
          </video>
        )}
        <div className="hero-fullscreen-scrim" />
      </div>

      {/* Balanced Centered Editorial Composition */}
      <div className="relative z-10 mx-auto max-w-4xl px-2 flex flex-col items-center gap-7 my-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#090a10]/60 backdrop-blur-md border border-white/[0.14] text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.22em] text-[#e6c594]"
        >
          <Lock className="w-3 h-3" aria-hidden="true" />
          <span>Strictly For Two · Zero-Knowledge Sanctuary</span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif text-[clamp(2.85rem,7.2vw,5.8rem)] font-light tracking-[-0.02em] leading-[1.04] text-[#f7f6f2] text-center drop-shadow-[0_6px_30px_rgba(0,0,0,0.75)]"
        >
          Where two souls inhabit <br className="hidden sm:inline" />
          <span className="font-serif italic font-normal text-[#efe7d8]">
            one quiet universe.
          </span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-xl text-sm sm:text-base md:text-lg text-zinc-200/90 font-sans font-light leading-relaxed text-balance drop-shadow-[0_2px_16px_rgba(0,0,0,0.85)]"
        >
          Encrypted whispers, synchronized cinema, real-time Chess, Ludo, Snakes &amp; Ladders &amp; Uno, shared doodles, and a living memory vault — exclusively for you two.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full sm:w-auto pt-1"
        >
          <BeginStoryButton className="btn-cta-primary w-full sm:w-auto" />
          <a
            href="#games"
            className="btn-cta-secondary w-full sm:w-auto"
          >
            <span>Explore Play Lounge</span>
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.85, delay: 0.4 }}
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 text-[11px] font-mono text-zinc-300/75 tracking-wide"
        >
          <span>ECDH P-256 E2EE</span>
          <span className="text-zinc-600" aria-hidden="true">·</span>
          <span>Real-Time Games</span>
          <span className="text-zinc-600" aria-hidden="true">·</span>
          <span>Zero Ads &amp; Trackers</span>
        </motion.div>
      </div>

      {/* Bottom Scroll Anchor */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.9, delay: 0.55 }}
        className="relative z-10 mt-10"
      >
        <a href="#why-sanctuary" className="hero-scroll-hint" aria-label="Explore the sanctuary">
          <span>Scroll</span>
          <div className="hero-scroll-line" />
        </a>
      </motion.div>
    </section>
  );
}

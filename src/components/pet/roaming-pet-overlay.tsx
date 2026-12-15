"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Cookie,
  EyeOff,
  Gamepad2,
  Heart,
  Moon,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import { Pet3DViewport } from "@/components/pet/pet-3d-viewport";
import { usePet } from "@/components/pet/pet-provider";
import type { PetEmotion } from "@/lib/pet/pet-engine";

// Persist roaming position across Next.js route changes
const roamingMemory: {
  initialized: boolean;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  yaw: number;
  pauseUntil: number;
} = {
  initialized: false,
  x: 40,
  y: 260,
  targetX: 240,
  targetY: 280,
  yaw: 0.25,
  pauseUntil: 0,
};

function getEmotionBadge(emotion: PetEmotion): { emoji: string; label: string } {
  switch (emotion) {
    case "ecstatic":
      return { emoji: "🥰", label: "Thriving" };
    case "happy":
      return { emoji: "😊", label: "Happy" };
    case "playful":
      return { emoji: "✨", label: "Playful" };
    case "calm":
      return { emoji: "🌿", label: "Calm" };
    case "sleepy":
      return { emoji: "💤", label: "Sleepy" };
    case "hungry":
      return { emoji: "🍖", label: "Hungry" };
    case "sad":
      return { emoji: "🥺", label: "Sad" };
    case "sulking":
      return { emoji: "😿", label: "Hurt" };
  }
}

export function RoamingPetOverlay({ isTheaterMode = false }: { isTheaterMode?: boolean }) {
  const pathname = usePathname();
  const { pet, busy, feedback, lastInteraction, performCare, updatePreferences } = usePet();

  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: roamingMemory.x, y: roamingMemory.y });
  const [yaw, setYaw] = useState(roamingMemory.yaw);
  const [isWalking, setIsWalking] = useState(false);
  const [walkSpeed, setWalkSpeed] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragVelX, setDragVelX] = useState(0);
  const [headLook, setHeadLook] = useState({ x: 0, y: 0 });

  const pointerPosRef = useRef({ x: -999, y: -999 });
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    offsetX: 0,
    offsetY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    speed: 0,
  });
  const menuOpenRef = useRef(menuOpen);
  menuOpenRef.current = menuOpen;

  const emotionRef = useRef<PetEmotion>(pet?.emotion ?? "calm");
  emotionRef.current = pet?.emotion ?? "calm";

  useEffect(() => {
    setMounted(true);
  }, []);

  // Show feedback or emotion whispers briefly as a cute speech bubble
  useEffect(() => {
    if (!feedback) return;
    setBubble(feedback);
    const t = setTimeout(() => setBubble(null), 3200);
    return () => clearTimeout(t);
  }, [feedback]);

  // Occasional autonomous mood whisper
  useEffect(() => {
    if (!pet?.enabledOnScreen || pathname === "/pet" || isTheaterMode) return;
    const id = setInterval(() => {
      if (menuOpenRef.current || dragRef.current.active) return;
      const e = emotionRef.current;
      if (e === "sad") setBubble("Misses cuddles… 🥺");
      else if (e === "hungry") setBubble("Tummy rumbling… 🍖");
      else if (e === "sulking") setBubble("Hmph… be gentle 😿");
      else if (e === "sleepy") setBubble("Zzz… 💤");
      else if (e === "ecstatic") setBubble("Love you both! ♥");
      else if (e === "playful") setBubble("Catch me! ✨");
      else return;
      setTimeout(() => setBubble(null), 2600);
    }, 18000);
    return () => clearInterval(id);
  }, [pet?.enabledOnScreen, pathname, isTheaterMode]);

  // Track cursor for head look & playful/flee behavior
  useEffect(() => {
    if (!mounted) return;
    const onPointerMove = (e: PointerEvent) => {
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [mounted]);

  // Autonomous all-screen walking loop
  useEffect(() => {
    if (!mounted || !pet?.enabledOnScreen || pathname === "/pet" || isTheaterMode) {
      return;
    }

    const getBounds = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const size = w < 640 ? 112 : 136;
      return {
        size,
        minX: 12,
        maxX: Math.max(24, w - size - 12),
        minY: 68,
        maxY: Math.max(120, h - size - (w < 768 ? 80 : 18)),
      };
    };

    if (!roamingMemory.initialized) {
      const b = getBounds();
      roamingMemory.x = Math.min(b.maxX, Math.max(b.minX, b.maxX * 0.78));
      roamingMemory.y = Math.min(b.maxY, Math.max(b.minY, b.maxY * 0.85));
      roamingMemory.targetX = b.minX + Math.random() * (b.maxX - b.minX);
      roamingMemory.targetY = b.minY + Math.random() * (b.maxY - b.minY);
      roamingMemory.pauseUntil = performance.now() + 900;
      roamingMemory.initialized = true;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let frameCounter = 0;

    const pickNextWaypoint = (emotion: PetEmotion) => {
      const b = getBounds();
      const pointer = pointerPosRef.current;

      // Sulking pet runs away to the farthest quadrant from cursor!
      if (emotion === "sulking" && pointer.x >= 0) {
        const awayX = pointer.x < window.innerWidth / 2 ? b.maxX - 24 : b.minX + 24;
        const awayY = pointer.y < window.innerHeight / 2 ? b.maxY - 24 : b.minY + 24;
        roamingMemory.targetX = THREE_CLAMP(awayX + (Math.random() - 0.5) * 90, b.minX, b.maxX);
        roamingMemory.targetY = THREE_CLAMP(awayY + (Math.random() - 0.5) * 90, b.minY, b.maxY);
        return;
      }

      // Sad pet lingers toward lower areas
      if (emotion === "sad") {
        roamingMemory.targetX = b.minX + Math.random() * (b.maxX - b.minX);
        roamingMemory.targetY = b.minY + (0.62 + Math.random() * 0.38) * (b.maxY - b.minY);
        return;
      }

      // Happy / Playful / Ecstatic pet occasionally trots near the user's cursor!
      if (
        (emotion === "ecstatic" || emotion === "playful") &&
        pointer.x > 0 &&
        Math.random() < 0.45
      ) {
        const offsetX = (Math.random() > 0.5 ? 1 : -1) * (80 + Math.random() * 50);
        const offsetY = (Math.random() - 0.5) * 90;
        roamingMemory.targetX = THREE_CLAMP(pointer.x - b.size / 2 + offsetX, b.minX, b.maxX);
        roamingMemory.targetY = THREE_CLAMP(pointer.y - b.size / 2 + offsetY, b.minY, b.maxY);
        return;
      }

      // Full-screen exploration across all quadrants
      roamingMemory.targetX = b.minX + Math.random() * (b.maxX - b.minX);
      roamingMemory.targetY = b.minY + Math.random() * (b.maxY - b.minY);
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (dragRef.current.active) return;

      const b = getBounds();
      const emotion = emotionRef.current;

      // Clamp current position inside viewport on resize
      roamingMemory.x = THREE_CLAMP(roamingMemory.x, b.minX, b.maxX);
      roamingMemory.y = THREE_CLAMP(roamingMemory.y, b.minY, b.maxY);

      const petCenterX = roamingMemory.x + b.size / 2;
      const petCenterY = roamingMemory.y + b.size / 2;
      const pointer = pointerPosRef.current;
      const distToPointer =
        pointer.x >= 0
          ? Math.hypot(pointer.x - petCenterX, pointer.y - petCenterY)
          : 9999;

      // Flee immediately if sulking and cursor approaches!
      if (emotion === "sulking" && distToPointer < 165) {
        roamingMemory.pauseUntil = 0;
        pickNextWaypoint("sulking");
      }

      // Update head tracking every 3rd frame to minimize React re-renders
      frameCounter++;
      if (frameCounter % 3 === 0 && pointer.x >= 0) {
        if (emotion === "sulking" || emotion === "sleepy") {
          setHeadLook({ x: 0, y: 0 });
        } else {
          const lx = THREE_CLAMP((pointer.x - petCenterX) / 260, -1, 1);
          const ly = THREE_CLAMP((pointer.y - petCenterY) / 260, -1, 1);
          setHeadLook({ x: lx, y: ly });
        }
      }

      // Sleeping or menu open -> stay still
      if (emotion === "sleepy" || menuOpenRef.current) {
        setIsWalking(false);
        setWalkSpeed(0);
        if (emotion === "sulking") setYaw(Math.PI * 0.78);
        else setYaw(0.22);
        return;
      }

      if (now < roamingMemory.pauseUntil) {
        setIsWalking(false);
        setWalkSpeed(0);
        if (emotion === "sulking") {
          setYaw(Math.PI * 0.78);
        } else {
          setYaw(0.18);
        }
        return;
      }

      const dx = roamingMemory.targetX - roamingMemory.x;
      const dy = roamingMemory.targetY - roamingMemory.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 8) {
        setIsWalking(false);
        setWalkSpeed(0);
        const pauseMs =
          emotion === "playful" || emotion === "ecstatic"
            ? 1400 + Math.random() * 1800
            : emotion === "sad"
              ? 3200 + Math.random() * 2800
              : 2200 + Math.random() * 2400;
        roamingMemory.pauseUntil = now + pauseMs;
        pickNextWaypoint(emotion);
        return;
      }

      // Speed determined by emotion & user treatment
      let speedPx = 52;
      if (emotion === "ecstatic") speedPx = 86;
      else if (emotion === "playful") speedPx = 98;
      else if (emotion === "happy") speedPx = 68;
      else if (emotion === "hungry") speedPx = 34;
      else if (emotion === "sad") speedPx = 26;
      else if (emotion === "sulking") speedPx = distToPointer < 200 ? 130 : 42;

      const step = Math.min(dist, speedPx * dt);
      const vx = dx / dist;
      const vy = dy / dist;

      roamingMemory.x += vx * step;
      roamingMemory.y += vy * step;
      const nextYaw = Math.atan2(vx, vy * 0.85);
      roamingMemory.yaw = nextYaw;

      setPos({ x: roamingMemory.x, y: roamingMemory.y });
      setYaw(nextYaw);
      setIsWalking(true);
      setWalkSpeed(THREE_CLAMP(speedPx / 85, 0.35, 1.25));
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mounted, pet?.enabledOnScreen, pathname, isTheaterMode]);

  if (!mounted || !pet || !pet.enabledOnScreen || pathname === "/pet") {
    return null;
  }

  // In theater mode, show only a tiny unobtrusive corner badge so movie video is never blocked
  if (isTheaterMode) {
    return (
      <div className="fixed bottom-4 right-4 z-30 pointer-events-auto">
        <button
          type="button"
          onClick={() => void updatePreferences({ enabledOnScreen: false })}
          className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0d0e14]/80 px-3 py-1.5 text-[11px] text-zinc-300 backdrop-blur-md hover:border-white/25 hover:text-white transition-all"
          title={`${pet.petName} is resting quietly during theater mode`}
        >
          <span>{getEmotionBadge(pet.emotion).emoji}</span>
          <span>{pet.petName} resting</span>
        </button>
      </div>
    );
  }

  const badge = getEmotionBadge(pet.emotion);

  return (
    <div
      className="fixed inset-0 pointer-events-none z-30 overflow-hidden"
      aria-live="polite"
    >
      <div
        style={{
          transform: `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`,
        }}
        className="pointer-events-auto fixed top-0 left-0 w-[112px] h-[112px] sm:w-[136px] sm:h-[136px] select-none touch-none"
      >
        {/* Speech / Mood Bubble */}
        <AnimatePresence>
          {bubble && !menuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.92 }}
              className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap max-w-[210px] truncate rounded-full border border-white/15 bg-[#0f1118]/90 px-3 py-1 text-[11px] font-medium text-[#f7f6f2] shadow-xl backdrop-blur-md pointer-events-none"
            >
              {bubble}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Care Radial Popover */}
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, y: pos.y < 240 ? -8 : 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: pos.y < 240 ? -6 : 6, scale: 0.94 }}
              className={`absolute w-[236px] rounded-2xl border border-white/15 bg-[#0e1017]/95 p-3 shadow-2xl backdrop-blur-xl space-y-2.5 z-40 ${
                pos.y < 240 ? "top-full mt-2" : "bottom-full mb-2"
              } ${
                pos.x < 100
                  ? "left-0"
                  : typeof window !== "undefined" && pos.x > window.innerWidth - 250
                    ? "right-0"
                    : "left-1/2 -translate-x-1/2"
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#f7f6f2] truncate">
                    {pet.petName}
                  </p>
                  <p className="text-[10px] text-zinc-400">
                    {badge.emoji} {badge.label} · Trust {pet.trust}%
                  </p>
                </div>
                <Link
                  href="/pet"
                  onClick={() => setMenuOpen(false)}
                  className="shrink-0 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10px] font-medium text-amber-200 transition-colors"
                >
                  3D Studio
                </Link>
              </div>

              {/* Mini Vitality Bars */}
              <div className="grid grid-cols-3 gap-1.5 text-[10px] text-zinc-400">
                <div>
                  <span className="block text-[9px]">Love {pet.affection}%</span>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-rose-300"
                      style={{ width: `${pet.affection}%` }}
                    />
                  </div>
                </div>
                <div>
                  <span className="block text-[9px]">Full {pet.fullness}%</span>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-amber-300"
                      style={{ width: `${pet.fullness}%` }}
                    />
                  </div>
                </div>
                <div>
                  <span className="block text-[9px]">Energy {pet.energy}%</span>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-sky-300"
                      style={{ width: `${pet.energy}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Quick Treatment Buttons */}
              <div className="grid grid-cols-5 gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void performCare("pet")}
                  className="flex flex-col items-center gap-0.5 rounded-xl bg-white/[0.04] hover:bg-rose-500/20 p-1.5 text-[9px] text-zinc-200 transition-colors disabled:opacity-50"
                  title="Gentle Pet"
                >
                  <Heart className="w-3.5 h-3.5 text-rose-300" />
                  <span>Pet</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void performCare("feed")}
                  className="flex flex-col items-center gap-0.5 rounded-xl bg-white/[0.04] hover:bg-amber-500/20 p-1.5 text-[9px] text-zinc-200 transition-colors disabled:opacity-50"
                  title="Feed Treat"
                >
                  <Cookie className="w-3.5 h-3.5 text-amber-300" />
                  <span>Feed</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void performCare("play")}
                  className="flex flex-col items-center gap-0.5 rounded-xl bg-white/[0.04] hover:bg-emerald-500/20 p-1.5 text-[9px] text-zinc-200 transition-colors disabled:opacity-50"
                  title="Play"
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void performCare("sleep")}
                  className="flex flex-col items-center gap-0.5 rounded-xl bg-white/[0.04] hover:bg-sky-500/20 p-1.5 text-[9px] text-zinc-200 transition-colors disabled:opacity-50"
                  title={pet.isSleeping ? "Wake up" : "Nap"}
                >
                  {pet.isSleeping ? (
                    <Sun className="w-3.5 h-3.5 text-amber-200" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-sky-300" />
                  )}
                  <span>{pet.isSleeping ? "Wake" : "Nap"}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void performCare("tease")}
                  className="flex flex-col items-center gap-0.5 rounded-xl bg-white/[0.04] hover:bg-orange-500/20 p-1.5 text-[9px] text-zinc-200 transition-colors disabled:opacity-50"
                  title="Tease / Shoo"
                >
                  <Zap className="w-3.5 h-3.5 text-orange-300" />
                  <span>Tease</span>
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMenuOpen(false);
                  void updatePreferences({ enabledOnScreen: false });
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] py-1.5 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <EyeOff className="w-3 h-3" />
                <span>Pause screen roaming</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Interactive Drag & Tap 3D Canvas */}
        <div
          role="button"
          tabIndex={0}
          aria-label={`${pet.petName} companion (${badge.label}). Tap for care menu or drag to move.`}
          className="w-full h-full cursor-grab active:cursor-grabbing relative group"
          onPointerDown={(e) => {
            e.preventDefault();
            dragRef.current = {
              active: true,
              moved: false,
              startX: e.clientX,
              startY: e.clientY,
              offsetX: e.clientX - roamingMemory.x,
              offsetY: e.clientY - roamingMemory.y,
              lastX: e.clientX,
              lastY: e.clientY,
              lastTime: performance.now(),
              speed: 0,
            };
            setIsDragging(true);
            setIsWalking(false);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dFromStart = Math.hypot(
              e.clientX - dragRef.current.startX,
              e.clientY - dragRef.current.startY,
            );
            if (dFromStart > 6) {
              dragRef.current.moved = true;
            }
            const now = performance.now();
            const dt = Math.max(0.008, (now - dragRef.current.lastTime) / 1000);
            const dx = e.clientX - dragRef.current.lastX;
            const dy = e.clientY - dragRef.current.lastY;
            dragRef.current.speed = Math.hypot(dx, dy) / dt;
            dragRef.current.lastX = e.clientX;
            dragRef.current.lastY = e.clientY;
            dragRef.current.lastTime = now;
            setDragVelX(THREE_CLAMP(dx / dt / 60, -12, 12));

            const w = window.innerWidth;
            const h = window.innerHeight;
            const size = w < 640 ? 112 : 136;
            roamingMemory.x = THREE_CLAMP(e.clientX - dragRef.current.offsetX, 8, w - size - 8);
            roamingMemory.y = THREE_CLAMP(e.clientY - dragRef.current.offsetY, 56, h - size - 12);
            setPos({ x: roamingMemory.x, y: roamingMemory.y });
          }}
          onPointerUp={(e) => {
            if (!dragRef.current.active) return;
            const wasMoved = dragRef.current.moved;
            const releaseSpeed = dragRef.current.speed;
            dragRef.current.active = false;
            setIsDragging(false);
            setDragVelX(0);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }

            if (!wasMoved) {
              setMenuOpen((v) => !v);
            } else {
              roamingMemory.pauseUntil = performance.now() + 1400;
              if (releaseSpeed > 950) {
                void performCare("rough_toss");
              } else {
                void performCare("gentle_drop");
              }
            }
          }}
          onPointerCancel={() => {
            dragRef.current.active = false;
            setIsDragging(false);
            setDragVelX(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setMenuOpen((v) => !v);
            }
          }}
        >
          <Pet3DViewport
            species={pet.species}
            emotion={pet.emotion}
            mode="roaming"
            targetYaw={yaw}
            isWalking={isWalking}
            walkSpeed={walkSpeed}
            isDragging={isDragging}
            dragVelocityX={dragVelX}
            interaction={lastInteraction}
            headLookX={headLook.x}
            headLookY={headLook.y}
            className="w-full h-full"
          />

          {/* Tiny Hover Name & Emotion Tag */}
          <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/70 border border-white/10 px-2 py-0.5 text-[10px] text-zinc-200 whitespace-nowrap backdrop-blur-sm">
              <span>{badge.emoji}</span>
              <span>{pet.petName}</span>
              {lastInteraction === "pet" && (
                <Sparkles className="w-2.5 h-2.5 text-rose-300" />
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function THREE_CLAMP(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

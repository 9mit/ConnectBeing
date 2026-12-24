"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  Cookie,
  Download,
  Edit2,
  Eye,
  EyeOff,
  Gamepad2,
  Heart,
  Moon,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";

import { Pet3DViewport } from "@/components/pet/pet-3d-viewport";
import { usePet } from "@/components/pet/pet-provider";
import { exportPetRigToGLB } from "@/lib/pet/pet-3d-models";
import {
  PET_SPECIES,
  PET_SPECIES_META,
  type PetDTO,
  type PetEmotion,
  type PetSpecies,
} from "@/lib/pet/pet-engine";

function getVitalityLabel(score: number): string {
  if (score >= 80) return "Flourishing Harmony";
  if (score >= 50) return "Warm Connection";
  if (score >= 25) return "Quiet Rhythm";
  return "Needs Shared Time";
}

function getEmotionDisplay(emotion: PetEmotion): {
  emoji: string;
  label: string;
  pillClass: string;
} {
  switch (emotion) {
    case "ecstatic":
      return {
        emoji: "🥰",
        label: "Ecstatic & Thriving",
        pillClass: "border-rose-400/35 bg-rose-500/15 text-rose-200",
      };
    case "happy":
      return {
        emoji: "😊",
        label: "Happy & Playful",
        pillClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
      };
    case "playful":
      return {
        emoji: "🎉",
        label: "Playful & Bouncy",
        pillClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
      };
    case "calm":
      return {
        emoji: "🌿",
        label: "Calm & Content",
        pillClass: "border-white/15 bg-white/[0.05] text-zinc-200",
      };
    case "sleepy":
      return {
        emoji: "💤",
        label: "Sleepy & Resting",
        pillClass: "border-sky-400/35 bg-sky-500/15 text-sky-200",
      };
    case "hungry":
      return {
        emoji: "🍖",
        label: "Hungry",
        pillClass: "border-orange-400/35 bg-orange-500/15 text-orange-200",
      };
    case "sad":
      return {
        emoji: "🥺",
        label: "Sad & Lonely",
        pillClass: "border-indigo-400/35 bg-indigo-500/15 text-indigo-200",
      };
    case "sulking":
      return {
        emoji: "😿",
        label: "Hurt & Sulking",
        pillClass: "border-red-400/40 bg-red-500/15 text-red-200",
      };
  }
}

export function DigitalPet({ initialPet }: { initialPet?: PetDTO }) {
  const {
    pet: ctxPet,
    busy,
    feedback,
    lastInteraction,
    performCare,
    updatePreferences,
    renamePet,
    hydratePet,
  } = usePet();

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [autoRotate, setAutoRotate] = useState(true);
  const [exportingGlb, setExportingGlb] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const hydratedInitialRef = useRef<PetDTO | undefined>(undefined);

  useEffect(() => {
    if (initialPet && hydratedInitialRef.current !== initialPet) {
      hydratedInitialRef.current = initialPet;
      hydratePet(initialPet);
    }
  }, [initialPet, hydratePet]);

  const pet: PetDTO = ctxPet ??
    initialPet ?? {
      petName: "Buddy",
      petState: "neutral",
      score: 50,
      moodNote: "Resting gently in your private sanctuary.",
      species: "panda",
      enabledOnScreen: true,
      emotion: "calm",
      behaviorHint: "Wanders gently along your screen and pauses to blink.",
      affection: 78,
      fullness: 80,
      energy: 85,
      trust: 84,
      isSleeping: false,
      negativeStreak: 0,
      lastCareAt: new Date().toISOString(),
      lastInteractionNote: "Ready to wander your shared sanctuary.",
    };

  const activeSpeciesMeta = PET_SPECIES_META[pet.species];
  const emotionMeta = getEmotionDisplay(pet.emotion);

  async function handleExportGlb() {
    if (exportingGlb) return;
    setExportingGlb(true);
    setExportNote(null);
    try {
      const blob = await exportPetRigToGLB(pet.species);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${pet.species}-3d-model.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportNote(`Exported ${activeSpeciesMeta.shortName} 3D model (.glb)`);
    } catch {
      setExportNote("Could not export 3D model right now.");
    } finally {
      setExportingGlb(false);
    }
  }

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div className="space-y-1">
          <span className="text-[11px] font-medium tracking-[0.2em] uppercase text-zinc-400">
            Interactive 3D Companion Studio
          </span>
          <h1 className="text-3xl font-serif font-light text-[#f7f6f2] tracking-tight">
            Our Little World
          </h1>
          <p className="text-xs text-zinc-400">
            Converted 3D models that live, walk across every screen, and react to how you treat them.
          </p>
        </div>

        {/* All-Screen Roaming Enable/Disable Switch */}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void updatePreferences({ enabledOnScreen: !pet.enabledOnScreen })
          }
          className={`inline-flex items-center gap-2.5 px-4 py-2.5 min-h-[44px] rounded-full border text-xs font-medium transition-all touch-manipulation active:scale-95 disabled:opacity-60 ${
            pet.enabledOnScreen
              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100 shadow-[0_0_20px_rgba(52,211,153,0.15)]"
              : "border-white/[0.1] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]"
          }`}
        >
          {pet.enabledOnScreen ? (
            <Eye className="w-4 h-4 text-emerald-300" />
          ) : (
            <EyeOff className="w-4 h-4 text-zinc-400" />
          )}
          <span>
            {pet.enabledOnScreen
              ? "Screen Walking: Enabled"
              : "Screen Walking: Paused"}
          </span>
        </button>
      </div>

      {/* Main 3D Habitat + Care Console */}
      <div className="grid gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: 3D Interactive Stage */}
        <div className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#0c0d12] p-5 sm:p-6 relative overflow-hidden shadow-2xl flex flex-col justify-between">
          <div
            className="absolute -top-20 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full blur-3xl opacity-20 bg-amber-200/15 pointer-events-none"
            aria-hidden
          />

          {/* Top Bar inside Stage */}
          <div className="flex items-center justify-between gap-2 relative z-10">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-medium ${emotionMeta.pillClass}`}
            >
              <span>{emotionMeta.emoji}</span>
              <span>{emotionMeta.label}</span>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  autoRotate
                    ? "border-amber-300/30 bg-amber-300/10 text-amber-200"
                    : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                }`}
                title="Toggle 360° turntable spin"
              >
                <RotateCw className={`w-3 h-3 ${autoRotate ? "animate-spin" : ""}`} style={{ animationDuration: "8s" }} />
                <span>Turntable</span>
              </button>

              <button
                type="button"
                disabled={exportingGlb}
                onClick={() => void handleExportGlb()}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] px-2.5 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors disabled:opacity-50"
                title="Download 3D .glb asset"
              >
                <Download className="w-3 h-3" />
                <span>{exportingGlb ? "Exporting…" : ".GLB"}</span>
              </button>
            </div>
          </div>

          {/* Interactive 3D Canvas */}
          <div className="relative my-2 h-[290px] sm:h-[330px] w-full">
            <Pet3DViewport
              species={pet.species}
              emotion={pet.emotion}
              mode="studio"
              interaction={lastInteraction}
              autoRotate={autoRotate}
              className="w-full h-full"
            />
            <p className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] text-zinc-500 pointer-events-none whitespace-nowrap">
              Drag horizontally or vertically to inspect 360° 3D model
            </p>
          </div>

          {/* Name & Live Reaction Footer */}
          <div className="space-y-3 relative z-10 text-center pt-2 border-t border-white/[0.06]">
            {isEditingName ? (
              <form
                className="flex items-center justify-center gap-2 max-w-xs mx-auto"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!nameInput.trim()) return;
                  const ok = await renamePet(nameInput);
                  if (ok) {
                    setIsEditingName(false);
                    setNameInput("");
                  }
                }}
              >
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="New name…"
                  className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-base sm:text-xs text-[#f7f6f2] outline-none focus:border-white/30 text-center"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="p-2.5 min-h-[38px] min-w-[38px] rounded-full bg-[#f7f6f2] text-[#07080b] hover:bg-white flex items-center justify-center touch-manipulation disabled:opacity-50"
                  aria-label="Confirm rename"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-center gap-2">
                <h2 className="text-2xl font-serif font-light text-[#f7f6f2]">
                  {pet.petName}
                </h2>
                <span className="text-xs text-zinc-400">· {activeSpeciesMeta.label}</span>
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(pet.petName);
                    setIsEditingName(true);
                  }}
                  className="text-zinc-500 hover:text-zinc-300 p-1.5 touch-manipulation min-h-[32px] min-w-[32px] flex items-center justify-center"
                  aria-label="Rename companion"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-white/[0.02] border border-white/[0.06] px-4 py-3 text-xs text-zinc-300 leading-relaxed">
              <p className="italic">
                &ldquo;{feedback || exportNote || pet.lastInteractionNote || pet.moodNote}&rdquo;
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {pet.behaviorHint}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Treatment Actions & Emotional Telemetry */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-5">
          {/* Treatment / Interaction Pad */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#0c0d12] p-5 sm:p-6 space-y-4 shadow-xl">
            <div>
              <h3 className="text-sm font-medium text-[#f7f6f2]">
                How You Treat {pet.petName}
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Kindness builds trust and happy roaming; teasing or neglect makes them sad or run away.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void performCare("pet")}
                className="flex items-center gap-2.5 rounded-2xl border border-rose-400/20 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-3 text-left transition-all active:scale-95 disabled:opacity-50"
              >
                <Heart className="w-4 h-4 text-rose-300 shrink-0" />
                <div>
                  <span className="block text-xs font-medium text-rose-100">Pet & Cuddle</span>
                  <span className="block text-[10px] text-rose-200/70">+Love & Trust</span>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void performCare("feed")}
                className="flex items-center gap-2.5 rounded-2xl border border-amber-400/20 bg-amber-500/10 hover:bg-amber-500/20 px-3.5 py-3 text-left transition-all active:scale-95 disabled:opacity-50"
              >
                <Cookie className="w-4 h-4 text-amber-300 shrink-0" />
                <div>
                  <span className="block text-xs font-medium text-amber-100">Feed Treat</span>
                  <span className="block text-[10px] text-amber-200/70 truncate max-w-[100px]">
                    {activeSpeciesMeta.treatName}
                  </span>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void performCare("play")}
                className="flex items-center gap-2.5 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-3 text-left transition-all active:scale-95 disabled:opacity-50"
              >
                <Gamepad2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <div>
                  <span className="block text-xs font-medium text-emerald-100">Play & Spin</span>
                  <span className="block text-[10px] text-emerald-200/70">+Joy & Pep</span>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void performCare("sleep")}
                className="flex items-center gap-2.5 rounded-2xl border border-sky-400/20 bg-sky-500/10 hover:bg-sky-500/20 px-3.5 py-3 text-left transition-all active:scale-95 disabled:opacity-50"
              >
                {pet.isSleeping ? (
                  <Sun className="w-4 h-4 text-amber-200 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-sky-300 shrink-0" />
                )}
                <div>
                  <span className="block text-xs font-medium text-sky-100">
                    {pet.isSleeping ? "Wake Up" : "Cozy Nap"}
                  </span>
                  <span className="block text-[10px] text-sky-200/70">
                    {pet.isSleeping ? "Resume walk" : "+Energy rest"}
                  </span>
                </div>
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void performCare("tease")}
              className="w-full flex items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.02] hover:border-orange-400/30 hover:bg-orange-500/10 px-4 py-2.5 text-xs text-zinc-300 hover:text-orange-100 transition-all active:scale-[0.99] disabled:opacity-50"
            >
              <span className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-orange-300" />
                <span>Tease / Poke Harshly</span>
              </span>
              <span className="text-[10px] text-zinc-500">Lowers trust & triggers sulking</span>
            </button>
          </div>

          {/* Emotional & Couple Vitality Meters */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#0c0d12] p-5 sm:p-6 space-y-3.5 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Emotional & Vitality State</span>
              </span>
              <span className="text-[11px] text-zinc-400 capitalize">
                {pet.petState} · {getVitalityLabel(pet.score)}
              </span>
            </div>

            {[
              { label: "Affection", value: pet.affection, color: "from-rose-300 to-pink-400" },
              { label: "Fullness", value: pet.fullness, color: "from-amber-200 to-orange-300" },
              { label: "Energy", value: pet.energy, color: "from-sky-300 to-cyan-300" },
              { label: "Trust", value: pet.trust, color: "from-emerald-300 to-teal-300" },
              { label: "Couple Vitality", value: pet.score, color: "from-amber-200 to-rose-200" },
            ].map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>{bar.label}</span>
                  <span className="font-mono text-zinc-200">{bar.value}%</span>
                </div>
                <div className="h-1.5 w-full bg-white/[0.04] rounded-full overflow-hidden border border-white/[0.06]">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${bar.value}%` }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                    className={`h-full rounded-full bg-gradient-to-r ${bar.color}`}
                  />
                </div>
              </div>
            ))}

            {pet.emotion === "sulking" && (
              <div className="flex items-center gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {pet.petName} is hurt and avoids your cursor on screen. Comfort them gently to rebuild trust!
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4 Uploaded Character 3D Model Selector */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between border-b border-white/[0.06] pb-2">
          <h2 className="text-xs font-medium tracking-[0.2em] uppercase text-zinc-400">
            Select 3D Companion Model
          </h2>
          <span className="text-[11px] text-zinc-500">
            All 4 uploaded character designs converted to interactive 3D
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PET_SPECIES.map((id: PetSpecies) => {
            const meta = PET_SPECIES_META[id];
            const selected = pet.species === id;
            return (
              <button
                key={id}
                type="button"
                disabled={busy}
                onClick={() => void updatePreferences({ species: id })}
                className={`group rounded-2xl border p-3.5 text-left transition-all flex flex-col gap-3 disabled:opacity-60 ${
                  selected
                    ? "border-amber-300/60 bg-amber-400/[0.08] shadow-[0_0_25px_rgba(251,191,36,0.12)]"
                    : "border-white/[0.08] bg-[#0e1015] hover:border-white/[0.2] hover:bg-[#13151d]"
                }`}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-white/[0.06] bg-[#161822]">
                  <Image
                    src={meta.referenceImage}
                    alt={`${meta.label} 3D character turnaround`}
                    fill
                    sizes="(max-width: 640px) 100vw, 25vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {selected && (
                    <span className="absolute top-2 right-2 rounded-full bg-amber-300 text-[#07080b] px-2 py-0.5 text-[10px] font-semibold">
                      Active 3D
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-[#f7f6f2]">{meta.label}</h3>
                    <span className="text-[10px] text-zinc-400">{meta.badge}</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
                    {meta.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

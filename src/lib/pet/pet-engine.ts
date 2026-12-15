export const PET_SPECIES = ["panda", "kitten", "penguin", "puppy"] as const;
export type PetSpecies = (typeof PET_SPECIES)[number];

export const PET_EMOTIONS = [
  "ecstatic",
  "happy",
  "playful",
  "calm",
  "sleepy",
  "hungry",
  "sad",
  "sulking",
] as const;
export type PetEmotion = (typeof PET_EMOTIONS)[number];

export const PET_CARE_ACTIONS = [
  "pet",
  "feed",
  "play",
  "sleep",
  "tease",
  "rough_toss",
  "gentle_drop",
] as const;
export type PetCareAction = (typeof PET_CARE_ACTIONS)[number];

export type PetSpeciesMeta = {
  id: PetSpecies;
  label: string;
  shortName: string;
  badge: string;
  description: string;
  treatName: string;
  referenceImage: string;
  accentColor: string;
};

export const PET_SPECIES_META: Record<PetSpecies, PetSpeciesMeta> = {
  panda: {
    id: "panda",
    label: "Bamboo Panda",
    shortName: "Panda",
    badge: "Gentle & Cuddly",
    description:
      "Round black-and-white panda cub with expressive eyes, cozy paws, and a soft waddle.",
    treatName: "Sweet Bamboo Shoot",
    referenceImage: "/images/pets/panda.png",
    accentColor: "#e4e4e7",
  },
  kitten: {
    id: "kitten",
    label: "Ginger Kitten",
    shortName: "Kitten",
    badge: "Curious & Nimble",
    description:
      "Golden tabby kitten with warm stripes, big amber eyes, and a gracefully curved tail.",
    treatName: "Warm Milk & Salmon",
    referenceImage: "/images/pets/kitten.png",
    accentColor: "#fb923c",
  },
  penguin: {
    id: "penguin",
    label: "Frost Penguin",
    shortName: "Penguin",
    badge: "Cheerful Waddler",
    description:
      "Fluffy slate-and-snow baby penguin with flapping flippers and a cheerful orange beak.",
    treatName: "Frosty Berry Fish",
    referenceImage: "/images/pets/penguin.png",
    accentColor: "#38bdf8",
  },
  puppy: {
    id: "puppy",
    label: "Sunny Puppy",
    shortName: "Puppy",
    badge: "Loyal & Bouncy",
    description:
      "Golden retriever pup with floppy ears, joyful smile, and nonstop tail wags.",
    treatName: "Honey Biscuit",
    referenceImage: "/images/pets/puppy.png",
    accentColor: "#fbbf24",
  },
};

export type StoredPetProfile = {
  species: PetSpecies;
  enabledOnScreen: boolean;
  affection: number; // 0..100
  fullness: number; // 0..100
  energy: number; // 0..100
  trust: number; // 0..100
  isSleeping: boolean;
  negativeStreak: number;
  lastCareAt: string; // ISO
  lastInteractionNote: string;
};

export type PetDTO = {
  petName: string;
  petState: string; // couple vitality state: thriving | happy | neutral | sad | neglected
  score: number; // couple engagement score 0..100
  moodNote: string;
  species: PetSpecies;
  enabledOnScreen: boolean;
  emotion: PetEmotion;
  behaviorHint: string;
  affection: number;
  fullness: number;
  energy: number;
  trust: number;
  isSleeping: boolean;
  negativeStreak: number;
  lastCareAt: string;
  lastInteractionNote: string;
};

export function clampStat(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function isValidPetSpecies(value: unknown): value is PetSpecies {
  return typeof value === "string" && (PET_SPECIES as readonly string[]).includes(value);
}

export function defaultStoredPetProfile(): StoredPetProfile {
  return {
    species: "panda",
    enabledOnScreen: true,
    affection: 78,
    fullness: 80,
    energy: 85,
    trust: 84,
    isSleeping: false,
    negativeStreak: 0,
    lastCareAt: new Date().toISOString(),
    lastInteractionNote: "Ready to wander your shared sanctuary.",
  };
}

export function parseStoredPetProfile(raw: unknown): StoredPetProfile {
  const base = defaultStoredPetProfile();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;

  const parsedDate =
    typeof obj.lastCareAt === "string" && !isNaN(new Date(obj.lastCareAt).getTime())
      ? new Date(obj.lastCareAt).toISOString()
      : base.lastCareAt;

  return {
    species: isValidPetSpecies(obj.species) ? obj.species : base.species,
    enabledOnScreen:
      typeof obj.enabledOnScreen === "boolean" ? obj.enabledOnScreen : base.enabledOnScreen,
    affection: typeof obj.affection === "number" ? clampStat(obj.affection) : base.affection,
    fullness: typeof obj.fullness === "number" ? clampStat(obj.fullness) : base.fullness,
    energy: typeof obj.energy === "number" ? clampStat(obj.energy) : base.energy,
    trust: typeof obj.trust === "number" ? clampStat(obj.trust) : base.trust,
    isSleeping: typeof obj.isSleeping === "boolean" ? obj.isSleeping : base.isSleeping,
    negativeStreak:
      typeof obj.negativeStreak === "number"
        ? Math.max(0, Math.min(10, Math.round(obj.negativeStreak)))
        : base.negativeStreak,
    lastCareAt: parsedDate,
    lastInteractionNote:
      typeof obj.lastInteractionNote === "string" && obj.lastInteractionNote.trim()
        ? obj.lastInteractionNote.slice(0, 180)
        : base.lastInteractionNote,
  };
}

/**
 * Applies gentle time-based stat drift since lastCareAt without mutating DB unless saved.
 */
export function applyTimeDecay(profile: StoredPetProfile, now = Date.now()): StoredPetProfile {
  const lastMs = new Date(profile.lastCareAt).getTime();
  if (isNaN(lastMs) || now <= lastMs) return profile;

  const elapsedHours = Math.min(72, (now - lastMs) / (1000 * 60 * 60));
  if (elapsedHours < 0.1) return profile;

  const fullness = clampStat(profile.fullness - elapsedHours * 3.5);
  const affection = clampStat(profile.affection - elapsedHours * 2.2);
  const energy = profile.isSleeping
    ? clampStat(profile.energy + elapsedHours * 18)
    : clampStat(profile.energy - elapsedHours * 1.6);
  const trust =
    profile.negativeStreak > 0 && elapsedHours >= 2
      ? clampStat(profile.trust + elapsedHours * 1.5)
      : profile.trust;
  const isSleeping = profile.isSleeping && energy < 98;

  return {
    ...profile,
    fullness,
    affection,
    energy,
    trust,
    isSleeping,
    negativeStreak: elapsedHours >= 6 ? 0 : profile.negativeStreak,
  };
}

export function derivePetEmotion(
  profile: StoredPetProfile,
  coupleState: string,
): PetEmotion {
  if (profile.isSleeping) return "sleepy";
  if (profile.trust <= 32 || profile.negativeStreak >= 3) return "sulking";
  if (profile.fullness <= 28) return "hungry";
  if (
    profile.affection <= 28 ||
    profile.trust <= 45 ||
    (coupleState === "neglected" && profile.affection < 72) ||
    (coupleState === "sad" && profile.affection < 60)
  ) {
    return "sad";
  }
  if (profile.energy <= 20) return "sleepy";
  if (
    profile.affection >= 85 &&
    profile.fullness >= 68 &&
    profile.trust >= 80 &&
    (coupleState === "thriving" || coupleState === "happy" || profile.affection >= 92)
  ) {
    return "ecstatic";
  }
  if (profile.affection >= 65 && profile.energy >= 50 && profile.trust >= 60) {
    return profile.energy >= 78 && profile.affection >= 72 ? "playful" : "happy";
  }
  return "calm";
}

export function describePetBehavior(
  emotion: PetEmotion,
  petName: string,
  species: PetSpecies,
): { moodNote: string; behaviorHint: string } {
  const meta = PET_SPECIES_META[species];
  switch (emotion) {
    case "ecstatic":
      return {
        moodNote: `${petName} is glowing with joy and bounding around your screen!`,
        behaviorHint: `Follows your cursor affectionately, hops happily, and sends warm sparkles.`,
      };
    case "happy":
      return {
        moodNote: `${petName} feels deeply loved and trots cheerfully across your sanctuary.`,
        behaviorHint: `Trots brightly around the viewport and perks up whenever you come near.`,
      };
    case "playful":
      return {
        moodNote: `${petName} is full of pep and ready to race around the screen!`,
        behaviorHint: `Dashes playfully between corners, spins, and invites you to play.`,
      };
    case "calm":
      return {
        moodNote: `${petName} is strolling peacefully in your quiet corner of the world.`,
        behaviorHint: `Wanders gently along your screen and pauses to blink and rest.`,
      };
    case "sleepy":
      return {
        moodNote: `${petName} is curled up recharging little ${meta.shortName.toLowerCase()} paws.`,
        behaviorHint: `Napping softly in place. Wake or feed a treat when you are ready.`,
      };
    case "hungry":
      return {
        moodNote: `${petName} is sniffing around for a ${meta.treatName.toLowerCase()}…`,
        behaviorHint: `Walks slowly with drooped posture, hoping you will feed a treat.`,
      };
    case "sad":
      return {
        moodNote: `${petName} feels lonely and keeps glancing back for a gentle cuddle.`,
        behaviorHint: `Lingers near the bottom edge with drooped ears. Gentle pets cheer them up.`,
      };
    case "sulking":
      return {
        moodNote: `${petName} felt hurt by rough treatment and is keeping some distance.`,
        behaviorHint: `Darts away from the cursor until comforted gently with pets or treats.`,
      };
  }
}

export function applyPetCareAction(
  current: StoredPetProfile,
  action: PetCareAction,
  petName: string,
): { next: StoredPetProfile; feedback: string } {
  const meta = PET_SPECIES_META[current.species];
  const nowIso = new Date().toISOString();

  switch (action) {
    case "pet": {
      const wasHurt = current.trust < 45 || current.negativeStreak > 0;
      const next: StoredPetProfile = {
        ...current,
        isSleeping: false,
        affection: clampStat(current.affection + 14),
        trust: clampStat(current.trust + (wasHurt ? 16 : 8)),
        energy: clampStat(current.energy + 4),
        negativeStreak: Math.max(0, current.negativeStreak - 2),
        lastCareAt: nowIso,
        lastInteractionNote: wasHurt
          ? `${petName} slowly leaned into your gentle hand and forgave you.`
          : `${petName} melted into happy cuddles!`,
      };
      return { next, feedback: next.lastInteractionNote };
    }

    case "feed": {
      const next: StoredPetProfile = {
        ...current,
        isSleeping: false,
        fullness: clampStat(current.fullness + 30),
        affection: clampStat(current.affection + 8),
        energy: clampStat(current.energy + 10),
        trust: clampStat(current.trust + 7),
        negativeStreak: Math.max(0, current.negativeStreak - 1),
        lastCareAt: nowIso,
        lastInteractionNote: `${petName} munched happily on ${meta.treatName}!`,
      };
      return { next, feedback: next.lastInteractionNote };
    }

    case "play": {
      if (current.energy < 15) {
        const next: StoredPetProfile = {
          ...current,
          lastCareAt: nowIso,
          lastInteractionNote: `${petName} yawned — too sleepy to play right now. Try a nap or treat!`,
        };
        return { next, feedback: next.lastInteractionNote };
      }
      const next: StoredPetProfile = {
        ...current,
        isSleeping: false,
        affection: clampStat(current.affection + 15),
        trust: clampStat(current.trust + 10),
        energy: clampStat(current.energy - 14),
        fullness: clampStat(current.fullness - 8),
        negativeStreak: 0,
        lastCareAt: nowIso,
        lastInteractionNote: `${petName} did a joyful spin and leaped with excitement!`,
      };
      return { next, feedback: next.lastInteractionNote };
    }

    case "sleep": {
      const willSleep = !current.isSleeping;
      const next: StoredPetProfile = {
        ...current,
        isSleeping: willSleep,
        energy: willSleep ? clampStat(current.energy + 12) : current.energy,
        lastCareAt: nowIso,
        lastInteractionNote: willSleep
          ? `${petName} curled up for a cozy nap.`
          : `${petName} stretched awake and blinked brightly!`,
      };
      return { next, feedback: next.lastInteractionNote };
    }

    case "tease": {
      const nextStreak = Math.min(10, current.negativeStreak + 1);
      const next: StoredPetProfile = {
        ...current,
        isSleeping: false,
        affection: clampStat(current.affection - 14),
        trust: clampStat(current.trust - 18),
        energy: clampStat(current.energy - 6),
        negativeStreak: nextStreak,
        lastCareAt: nowIso,
        lastInteractionNote:
          nextStreak >= 2
            ? `${petName} flinched and scurried away — give gentle pets or a treat to rebuild trust.`
            : `${petName} looks startled and confused by the poke.`,
      };
      return { next, feedback: next.lastInteractionNote };
    }

    case "rough_toss": {
      const nextStreak = Math.min(10, current.negativeStreak + 1);
      const next: StoredPetProfile = {
        ...current,
        isSleeping: false,
        affection: clampStat(current.affection - 10),
        trust: clampStat(current.trust - 15),
        energy: clampStat(current.energy - 8),
        negativeStreak: nextStreak,
        lastCareAt: nowIso,
        lastInteractionNote: `${petName} tumbled and got dizzy! Be gentle when carrying them.`,
      };
      return { next, feedback: next.lastInteractionNote };
    }

    case "gentle_drop": {
      const next: StoredPetProfile = {
        ...current,
        affection: clampStat(current.affection + 3),
        trust: clampStat(current.trust + 2),
        lastCareAt: nowIso,
        lastInteractionNote: `${petName} landed softly and wiggled happily.`,
      };
      return { next, feedback: next.lastInteractionNote };
    }
  }
}

export function buildPetDTO(params: {
  petName: string;
  coupleState: string;
  score: number;
  stored: StoredPetProfile;
}): PetDTO {
  const decayed = applyTimeDecay(params.stored);
  const emotion = derivePetEmotion(decayed, params.coupleState);
  const { moodNote, behaviorHint } = describePetBehavior(
    emotion,
    params.petName,
    decayed.species,
  );

  return {
    petName: params.petName,
    petState: params.coupleState,
    score: params.score,
    moodNote,
    species: decayed.species,
    enabledOnScreen: decayed.enabledOnScreen,
    emotion,
    behaviorHint,
    affection: decayed.affection,
    fullness: decayed.fullness,
    energy: decayed.energy,
    trust: decayed.trust,
    isSleeping: decayed.isSleeping,
    negativeStreak: decayed.negativeStreak,
    lastCareAt: decayed.lastCareAt,
    lastInteractionNote: decayed.lastInteractionNote,
  };
}

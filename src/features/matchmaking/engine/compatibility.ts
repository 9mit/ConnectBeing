import { MatchmakingProfile } from "@/db/schema";
import {
  CompatibilityResult,
  CompatibilityVector,
  CompatibilityLevel,
} from "./types";

/**
 * Weights across all 8 dimensions — strictly sum to 1.00.
 */
export const MATCH_WEIGHTS = {
  interests: 0.25,
  goals: 0.20,
  communication: 0.15,
  personality: 0.15,
  age: 0.10,
  lifestyle: 0.05,
  geography: 0.05,
  behavior: 0.05,
} as const;

/** Minimum honest overall score (0–100) required before a match may be proposed. */
export const MIN_COMPATIBILITY_SCORE = 60;

/** Minimum acceptable relationship-goals compatibility (0–1) to prevent intent mismatch. */
export const MIN_GOALS_SCORE = 0.5;

/** Default profile values auto-assigned during quick matchmaking opt-in. */
export const DEFAULT_COMMUNICATION_STYLE = "thoughtful";
export const DEFAULT_RELATIONSHIP_GOAL = "meaningful_connection";

/** Minimum unique shared interests/hobbies required when both users still have default style/goals and no shared traits. */
export const MIN_SHARED_INTERESTS_FOR_DEFAULT_PAIR = 2;

/** Normalize a list of freeform labels into unique trimmed lowercase tokens. */
function normalizeList(items: string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const normalized = raw.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/** Calculate set overlap (Jaccard similarity) between normalized string arrays. */
function jaccardSimilarity(a: string[] = [], b: string[] = []): number {
  const setA = new Set(normalizeList(a));
  const setB = new Set(normalizeList(b));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  setA.forEach((item) => {
    if (setB.has(item)) intersection++;
  });
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Normalize age bounds safely; rejects inverted ranges or minors. */
export function isReciprocalAgeCompatible(
  a: Pick<MatchmakingProfile, "age" | "ageRangeMin" | "ageRangeMax">,
  b: Pick<MatchmakingProfile, "age" | "ageRangeMin" | "ageRangeMax">,
): boolean {
  if (
    !Number.isFinite(a.age) ||
    !Number.isFinite(b.age) ||
    a.age < 18 ||
    b.age < 18
  ) {
    return false;
  }

  const aMin = typeof a.ageRangeMin === "number" && Number.isFinite(a.ageRangeMin) ? a.ageRangeMin : 18;
  const aMax = typeof a.ageRangeMax === "number" && Number.isFinite(a.ageRangeMax) ? a.ageRangeMax : 99;
  const bMin = typeof b.ageRangeMin === "number" && Number.isFinite(b.ageRangeMin) ? b.ageRangeMin : 18;
  const bMax = typeof b.ageRangeMax === "number" && Number.isFinite(b.ageRangeMax) ? b.ageRangeMax : 99;

  if (aMin > aMax || bMin > bMax || aMin < 18 || bMin < 18) {
    return false;
  }

  const aFitsB = a.age >= bMin && a.age <= bMax;
  const bFitsA = b.age >= aMin && b.age <= aMax;
  return aFitsB && bFitsA;
}

/** Check reciprocal age compatibility score (0.0 – 1.0). */
function calculateAgeScore(
  a: Pick<MatchmakingProfile, "age" | "ageRangeMin" | "ageRangeMax">,
  b: Pick<MatchmakingProfile, "age" | "ageRangeMin" | "ageRangeMax">,
): number {
  if (!isReciprocalAgeCompatible(a, b)) {
    return 0;
  }
  const diff = Math.abs(a.age - b.age);
  if (diff <= 4) return 1.0;
  if (diff <= 8) return 0.85;
  if (diff <= 14) return 0.7;
  return 0.55;
}

/** Check communication style compatibility. */
function calculateCommunicationScore(styleA?: string, styleB?: string): number {
  if (!styleA || !styleB) return 0.4;
  const a = styleA.toLowerCase().trim();
  const b = styleB.toLowerCase().trim();
  if (!a || !b) return 0.4;
  if (a === b) return 1.0;

  const complementaryPairs: Record<string, string[]> = {
    thoughtful: ["deep", "calm", "gentle", "direct"],
    playful: ["witty", "energetic", "fun", "warm"],
    direct: ["honest", "clear", "thoughtful"],
    deep: ["thoughtful", "intellectual", "listener", "calm"],
    calm: ["thoughtful", "deep", "gentle", "warm"],
    warm: ["gentle", "playful", "calm", "thoughtful"],
  };

  if (complementaryPairs[a]?.includes(b) || complementaryPairs[b]?.includes(a)) {
    return 0.85;
  }

  const clashingPairs: Record<string, string[]> = {
    direct: ["avoidant", "passive"],
    honest: ["avoidant", "passive"],
    clear: ["avoidant", "passive"],
    playful: ["reserved", "strict"],
    deep: ["surface", "minimal"],
  };

  if (clashingPairs[a]?.includes(b) || clashingPairs[b]?.includes(a)) {
    return 0.3;
  }

  return 0.55;
}

function classifyGoal(goal: string): "serious" | "meaningful" | "casual" | "friendship" | "unsure" {
  const g = goal.toLowerCase().trim().replace(/['’]/g, "").replace(/[\s-]+/g, "_");
  // Check explicit negations BEFORE positive keywords so "not_serious", "nothing_serious",
  // "not_looking_for_marriage", "dont_want_long_term", etc. never misclassify as serious/meaningful.
  const hasNegatedCasual =
    /(^|_)(not|no|non|never|dont|do_not|without|anti)(_[a-z]+){0,2}_casual($|_)/.test(g);
  const hasNegatedSerious =
    /(^|_)(not|no|non|never|nothing|without|dont|do_not|avoid|anti)(_(?!casual(?:_|$))[a-z]+){0,2}_(serious|marriage|married|committed|commitment|long_term|forever|meaningful|relationship|exclusive)($|_)/.test(
      g,
    );
  if (hasNegatedSerious) {
    return "casual";
  }
  if (!hasNegatedCasual && /(casual|short_term|fling|no_strings|hookup|just_fun)/.test(g)) {
    return "casual";
  }
  if (/(marriage|life_partner|long_term|serious|committed|forever)/.test(g)) return "serious";
  if (/(meaningful|genuine|slow|intentional|connection)/.test(g)) return "meaningful";
  if (/(friend|platonic)/.test(g)) return "friendship";
  return "unsure";
}

/** Check relationship goals compatibility with explicit conflict penalties. */
function calculateGoalsScore(goalA?: string, goalB?: string): number {
  if (!goalA || !goalB) return 0.4;
  const a = goalA.toLowerCase().trim();
  const b = goalB.toLowerCase().trim();
  if (!a || !b) return 0.4;
  if (a === b) return 1.0;

  const catA = classifyGoal(a);
  const catB = classifyGoal(b);

  if (catA === catB && catA !== "unsure") return 0.95;

  const pair = new Set([catA, catB]);
  if (pair.has("serious") && pair.has("meaningful")) return 0.9;
  if (pair.has("serious") && pair.has("casual")) return 0.1;
  if (pair.has("serious") && pair.has("friendship")) return 0.2;
  if (pair.has("meaningful") && pair.has("casual")) return 0.25;
  if (pair.has("casual") && pair.has("friendship")) return 0.3;
  if (pair.has("meaningful") && pair.has("unsure")) return 0.55;

  return 0.5;
}

/** Safely serialize primitive lifestyle values; returns null for empty or complex non-comparable objects. */
function normalizeLifestyleValue(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : null;
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(val)) {
    const normalized = val
      .map(normalizeLifestyleValue)
      .filter((v): v is string => v !== null)
      .sort();
    return normalized.length > 0 ? JSON.stringify(normalized) : null;
  }
  return null;
}

/** Compare optional structured lifestyle preference maps. */
function calculateLifestyleScore(
  prefsA?: Record<string, unknown> | null,
  prefsB?: Record<string, unknown> | null,
): number {
  if (!prefsA || !prefsB) return 0.5;
  const keysA = Object.keys(prefsA);
  const keysB = Object.keys(prefsB);
  if (keysA.length === 0 || keysB.length === 0) return 0.5;

  const sharedKeys = keysA.filter((k) => Object.prototype.hasOwnProperty.call(prefsB, k));
  if (sharedKeys.length === 0) return 0.5;

  let compared = 0;
  let matches = 0;
  for (const key of sharedKeys) {
    const normA = normalizeLifestyleValue(prefsA[key]);
    const normB = normalizeLifestyleValue(prefsB[key]);
    if (normA === null || normB === null) continue;
    compared++;
    if (normA === normB) {
      matches++;
    }
  }
  return compared === 0 ? 0.5 : matches / compared;
}

/** Cosine similarity for behavioral signal vectors, clamped to [0, 1]. */
function calculateBehavioralScore(
  vecA?: Record<string, number> | null,
  vecB?: Record<string, number> | null,
): number {
  if (!vecA || !vecB || !Object.keys(vecA).length || !Object.keys(vecB).length) {
    return 0.5; // Neutral baseline for cold-start
  }

  const keys = Array.from(new Set([...Object.keys(vecA), ...Object.keys(vecB)]));
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const k of keys) {
    const rawA = vecA[k];
    const rawB = vecB[k];
    const valA = typeof rawA === "number" && Number.isFinite(rawA) ? rawA : 0;
    const valB = typeof rawB === "number" && Number.isFinite(rawB) ? rawB : 0;
    dotProduct += valA * valB;
    normA += valA * valA;
    normB += valB * valB;
  }

  if (normA === 0 || normB === 0) return 0.5;
  return Math.min(1.0, Math.max(0.0, dotProduct / (Math.sqrt(normA) * Math.sqrt(normB))));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calculateCompatibility(
  profileA: MatchmakingProfile,
  profileB: MatchmakingProfile,
): CompatibilityResult {
  const ineligibilityReasons: string[] = [];

  // 1. Hard eligibility guards (adult-only & reciprocal age preferences)
  if (
    !Number.isFinite(profileA.age) ||
    !Number.isFinite(profileB.age) ||
    profileA.age < 18 ||
    profileB.age < 18
  ) {
    ineligibilityReasons.push("Both users must be adults (18+).");
  }
  if (!isReciprocalAgeCompatible(profileA, profileB)) {
    ineligibilityReasons.push("Age preferences do not reciprocally match.");
  }

  // 2. Dimensional scores (honest 0.0 – 1.0)
  const combinedInterestsA = [...(profileA.interests || []), ...(profileA.hobbies || [])];
  const combinedInterestsB = [...(profileB.interests || []), ...(profileB.hobbies || [])];
  const normInterestsA = normalizeList(combinedInterestsA);
  const normInterestsB = normalizeList(combinedInterestsB);
  if (normInterestsA.length === 0 || normInterestsB.length === 0) {
    ineligibilityReasons.push("Both profiles need at least one interest or hobby before matching.");
  }
  const interestsScore = jaccardSimilarity(combinedInterestsA, combinedInterestsB);

  const personalityScore = jaccardSimilarity(
    profileA.personalityTraits || [],
    profileB.personalityTraits || [],
  );

  const communicationScore = calculateCommunicationScore(
    profileA.communicationStyle,
    profileB.communicationStyle,
  );

  const goalsScore = calculateGoalsScore(
    profileA.relationshipGoals,
    profileB.relationshipGoals,
  );
  if (goalsScore < MIN_GOALS_SCORE) {
    ineligibilityReasons.push("Relationship goals conflict.");
  }

  const ageScore = calculateAgeScore(profileA, profileB);

  const codeA = (profileA.countryCode || "").trim().toUpperCase();
  const codeB = (profileB.countryCode || "").trim().toUpperCase();
  const geographyScore = !codeA || !codeB ? 0.4 : codeA === codeB ? 1.0 : 0.5;

  const lifestyleScore = calculateLifestyleScore(
    profileA.lifestylePreferences,
    profileB.lifestylePreferences,
  );

  const behaviorScore = calculateBehavioralScore(
    profileA.behavioralVector,
    profileB.behavioralVector,
  );

  const vector: CompatibilityVector = {
    interests: round2(interestsScore),
    personality: round2(personalityScore),
    communication: round2(communicationScore),
    lifestyle: round2(lifestyleScore),
    goals: round2(goalsScore),
    age: round2(ageScore),
    geography: round2(geographyScore),
    behavior: round2(behaviorScore),
  };

  // 3. Weighted overall score — true 0 to 100 scale (NO artificial floor!)
  const rawScore =
    interestsScore * MATCH_WEIGHTS.interests +
    goalsScore * MATCH_WEIGHTS.goals +
    communicationScore * MATCH_WEIGHTS.communication +
    personalityScore * MATCH_WEIGHTS.personality +
    ageScore * MATCH_WEIGHTS.age +
    lifestyleScore * MATCH_WEIGHTS.lifestyle +
    geographyScore * MATCH_WEIGHTS.geography +
    behaviorScore * MATCH_WEIGHTS.behavior;

  const overallScore = Math.min(100, Math.max(0, Math.round(rawScore * 100)));

  const normInterestsBSet = new Set(normInterestsB);
  const sharedInterestSet = new Set<string>();
  const sharedInterestLabels: string[] = [];
  for (const label of combinedInterestsA) {
    const norm = label.trim().toLowerCase();
    if (norm && normInterestsBSet.has(norm) && !sharedInterestSet.has(norm)) {
      sharedInterestSet.add(norm);
      sharedInterestLabels.push(label.trim());
    }
  }

  const normTraitsA = normalizeList(profileA.personalityTraits || []);
  const normTraitsBSet = new Set(normalizeList(profileB.personalityTraits || []));
  let sharedTraitCount = 0;
  for (const trait of normTraitsA) {
    if (normTraitsBSet.has(trait)) sharedTraitCount++;
  }

  const normCommA = (profileA.communicationStyle || "").trim().toLowerCase();
  const normCommB = (profileB.communicationStyle || "").trim().toLowerCase();
  const normGoalA = (profileA.relationshipGoals || "").trim().toLowerCase();
  const normGoalB = (profileB.relationshipGoals || "").trim().toLowerCase();
  const bothUsedDefaults =
    normCommA === DEFAULT_COMMUNICATION_STYLE &&
    normCommB === DEFAULT_COMMUNICATION_STYLE &&
    normGoalA === DEFAULT_RELATIONSHIP_GOAL &&
    normGoalB === DEFAULT_RELATIONSHIP_GOAL;

  if (
    bothUsedDefaults &&
    sharedInterestLabels.length < MIN_SHARED_INTERESTS_FOR_DEFAULT_PAIR &&
    sharedTraitCount === 0
  ) {
    ineligibilityReasons.push(
      "Insufficient shared interests or personality traits to confirm a reliable match.",
    );
  }

  if (overallScore < MIN_COMPATIBILITY_SCORE) {
    ineligibilityReasons.push(
      `Compatibility score (${overallScore}%) is below the minimum threshold (${MIN_COMPATIBILITY_SCORE}%).`,
    );
  }

  // 4. Honest compatibility tier
  let compatibilityLevel: CompatibilityLevel = "Low";
  if (overallScore >= 85) compatibilityLevel = "Very High";
  else if (overallScore >= 75) compatibilityLevel = "High";
  else if (overallScore >= 65) compatibilityLevel = "Strong";
  else if (overallScore >= MIN_COMPATIBILITY_SCORE) compatibilityLevel = "Moderate";

  // 5. Explainable match reasons
  const reasons: string[] = [];
  if (sharedInterestLabels.length > 0) {
    reasons.push(
      `Shared affinity for ${sharedInterestLabels.slice(0, 3).join(", ")}${sharedInterestLabels.length > 3 ? " and more" : ""}`,
    );
  }

  if (goalsScore >= 0.85) {
    reasons.push("Aligned expectations for a genuine, supportive connection");
  }

  if (communicationScore >= 0.8) {
    reasons.push("Compatible communication style and conversation pace");
  }

  if (personalityScore >= 0.3) {
    reasons.push("Harmonious personality traits and shared perspective");
  }

  if (geographyScore === 1.0 && codeA) {
    reasons.push(`Both based in ${codeA} with shared cultural context`);
  }

  if (ageScore >= 0.85) {
    reasons.push("Mutual age preference alignment");
  }

  if (reasons.length === 0) {
    reasons.push("Balanced baseline compatibility");
  }

  // 6. Honest data-density confidence score (0.30 – 1.00)
  const interestsDensity = Math.min(1, normalizeList(combinedInterestsA).length / 4) *
    Math.min(1, normalizeList(combinedInterestsB).length / 4);
  const traitsDensity = Math.min(1, normalizeList(profileA.personalityTraits).length / 2) *
    Math.min(1, normalizeList(profileB.personalityTraits).length / 2);
  const lifestyleDensity =
    Object.keys(profileA.lifestylePreferences || {}).length > 0 &&
    Object.keys(profileB.lifestylePreferences || {}).length > 0
      ? 1
      : 0;
  const behaviorDensity =
    Object.keys(profileA.behavioralVector || {}).length > 0 &&
    Object.keys(profileB.behavioralVector || {}).length > 0
      ? 1
      : 0;

  const confidenceScore = round2(
    Math.min(
      1.0,
      0.3 +
        interestsDensity * 0.25 +
        traitsDensity * 0.15 +
        lifestyleDensity * 0.15 +
        behaviorDensity * 0.15,
    ),
  );

  return {
    overallScore,
    confidenceScore,
    compatibilityLevel,
    eligible: ineligibilityReasons.length === 0,
    ineligibilityReasons,
    vector,
    reasons: reasons.slice(0, 4),
  };
}

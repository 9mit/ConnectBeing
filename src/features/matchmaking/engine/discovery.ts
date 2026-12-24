import { and, eq, gte, inArray, isNotNull, lte, ne, notInArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  coupleMembers,
  couples,
  matchmakingConnections,
  matchmakingInteractions,
  matchmakingProfiles,
  matchmakingReports,
  onboardingProfiles,
  users,
  MatchmakingProfile,
} from "@/db/schema";
import { calculateCompatibility } from "./compatibility";
import { generateCandidateToken } from "./tokens";
import { MatchmakingDiscoveryState, PrivacySafeMatchCard } from "./types";

/** Distinct reporter count at which an account is auto-quarantined from matchmaking. */
export const QUARANTINE_REPORT_THRESHOLD = 2;

/**
 * Authoritative anti-cheater check: returns true if the user belongs to any active couple
 * across `couples` and `couple_members` (intentionally avoids trusting potentially stale `users.coupleId`).
 */
export async function isUserInActiveCouple(userId: string): Promise<boolean> {
  const directActiveCouple = await db.query.couples.findFirst({
    where: and(
      eq(couples.status, "active"),
      isNotNull(couples.userBId),
      or(eq(couples.userAId, userId), eq(couples.userBId, userId)),
    ),
    columns: { id: true },
  });
  if (directActiveCouple) return true;

  const activeMembership = await db.query.coupleMembers.findFirst({
    where: and(
      eq(coupleMembers.userId, userId),
      eq(coupleMembers.status, "active"),
    ),
    with: { couple: { columns: { id: true, status: true, userBId: true } } },
  });

  return Boolean(
    activeMembership?.couple &&
      activeMembership.couple.status === "active" &&
      activeMembership.couple.userBId,
  );
}

/**
 * Returns the set of user IDs currently in an active couple across both
 * `couples` and `couple_members` so they can never appear in discovery or receive matches.
 */
export async function getAllActiveCoupledUserIds(): Promise<Set<string>> {
  const [activeCouples, activeMemberships] = await Promise.all([
    db.query.couples.findMany({
      where: and(eq(couples.status, "active"), isNotNull(couples.userBId)),
      columns: { userAId: true, userBId: true },
    }),
    db.query.coupleMembers.findMany({
      where: eq(coupleMembers.status, "active"),
      with: { couple: { columns: { status: true, userAId: true, userBId: true } } },
    }),
  ]);
  const ids = new Set<string>();
  for (const c of activeCouples) {
    ids.add(c.userAId);
    if (c.userBId) ids.add(c.userBId);
  }
  for (const m of activeMemberships) {
    if (m.couple && m.couple.status === "active" && m.couple.userBId) {
      ids.add(m.userId);
      ids.add(m.couple.userAId);
      ids.add(m.couple.userBId);
    }
  }
  return ids;
}

/**
 * Checks whether a single user is quarantined due to distinct safety reports.
 */
export async function isUserQuarantined(userId: string): Promise<boolean> {
  const rows = await db
    .select({
      reporters: sql<number>`count(distinct ${matchmakingReports.reporterId})::int`,
    })
    .from(matchmakingReports)
    .where(eq(matchmakingReports.reportedUserId, userId));

  return (rows[0]?.reporters ?? 0) >= QUARANTINE_REPORT_THRESHOLD;
}

/**
 * Returns all user IDs meeting or exceeding the distinct-reporter quarantine threshold.
 */
export async function getQuarantinedUserIds(): Promise<Set<string>> {
  const rows = await db
    .select({
      reportedUserId: matchmakingReports.reportedUserId,
      reporters: sql<number>`count(distinct ${matchmakingReports.reporterId})::int`,
    })
    .from(matchmakingReports)
    .groupBy(matchmakingReports.reportedUserId)
    .having(
      sql`count(distinct ${matchmakingReports.reporterId}) >= ${QUARANTINE_REPORT_THRESHOLD}`,
    );

  return new Set(rows.map((r) => r.reportedUserId));
}

/**
 * Checks whether a user has either a block or safety report connecting them
 * to another user (in either direction).
 */
export async function hasBlockOrReportBetween(
  userAId: string,
  userBId: string,
): Promise<boolean> {
  const [blockRow, reportRow] = await Promise.all([
    db.query.matchmakingInteractions.findFirst({
      where: and(
        or(
          and(
            eq(matchmakingInteractions.userId, userAId),
            eq(matchmakingInteractions.candidateId, userBId),
          ),
          and(
            eq(matchmakingInteractions.userId, userBId),
            eq(matchmakingInteractions.candidateId, userAId),
          ),
        ),
        inArray(matchmakingInteractions.action, ["blocked", "reported"]),
      ),
      columns: { id: true },
    }),
    db.query.matchmakingReports.findFirst({
      where: or(
        and(
          eq(matchmakingReports.reporterId, userAId),
          eq(matchmakingReports.reportedUserId, userBId),
        ),
        and(
          eq(matchmakingReports.reporterId, userBId),
          eq(matchmakingReports.reportedUserId, userAId),
        ),
      ),
      columns: { id: true },
    }),
  ]);

  return Boolean(blockRow || reportRow);
}

/**
 * Returns the set of user IDs connected to `userId` via a block or safety report in either direction.
 */
export async function getBlockedOrReportedPartnerIds(userId: string): Promise<Set<string>> {
  const [blockRows, reportRows] = await Promise.all([
    db.query.matchmakingInteractions.findMany({
      where: and(
        inArray(matchmakingInteractions.action, ["blocked", "reported"]),
        or(
          eq(matchmakingInteractions.userId, userId),
          eq(matchmakingInteractions.candidateId, userId),
        ),
      ),
      columns: { userId: true, candidateId: true },
    }),
    db.query.matchmakingReports.findMany({
      where: or(
        eq(matchmakingReports.reporterId, userId),
        eq(matchmakingReports.reportedUserId, userId),
      ),
      columns: { reporterId: true, reportedUserId: true },
    }),
  ]);

  const ids = new Set<string>();
  for (const row of blockRows) {
    ids.add(row.userId === userId ? row.candidateId : row.userId);
  }
  for (const row of reportRows) {
    ids.add(row.reporterId === userId ? row.reportedUserId : row.reporterId);
  }
  ids.delete(userId);
  return ids;
}

/**
 * Computes waiting stats for a user (used both on `/matchmaking` and `/onboarding/decision`).
 */
export async function getUserMatchmakingCounts(userId: string): Promise<{
  connectionCount: number;
  interestsSentCount: number;
  savedLaterCount: number;
}> {
  const [conns, interactions] = await Promise.all([
    db.query.matchmakingConnections.findMany({
      where: and(
        or(
          eq(matchmakingConnections.userAId, userId),
          eq(matchmakingConnections.userBId, userId),
        ),
        eq(matchmakingConnections.status, "connected"),
      ),
      columns: { id: true, userAId: true, userBId: true },
    }),
    db.query.matchmakingInteractions.findMany({
      where: eq(matchmakingInteractions.userId, userId),
      columns: { candidateId: true, action: true },
    }),
  ]);

  // Only count connections, pending interests, and saved profiles whose partner/candidate
  // still exists, is single, is not quarantined, and has no block/report with this user.
  const referencedIds = new Set<string>();
  for (const c of conns) {
    referencedIds.add(c.userAId === userId ? c.userBId : c.userAId);
  }
  for (const row of interactions) {
    if (row.action === "interested" || row.action === "saved_later") {
      referencedIds.add(row.candidateId);
    }
  }

  let activeConnCount = 0;
  let interestsSentCount = 0;
  let savedLaterCount = 0;

  if (referencedIds.size > 0) {
    const idList = Array.from(referencedIds);
    const [coupledIds, quarantinedIds, blockedIds, partnerRows] = await Promise.all([
      getAllActiveCoupledUserIds(),
      getQuarantinedUserIds(),
      getBlockedOrReportedPartnerIds(userId),
      db.query.users.findMany({
        where: inArray(users.id, idList),
        columns: { id: true },
      }),
    ]);
    const existingSet = new Set(partnerRows.map((p) => p.id));
    const isEligiblePartner = (partnerId: string) =>
      existingSet.has(partnerId) &&
      !coupledIds.has(partnerId) &&
      !quarantinedIds.has(partnerId) &&
      !blockedIds.has(partnerId);

    activeConnCount = conns.filter((c) => {
      const partnerId = c.userAId === userId ? c.userBId : c.userAId;
      return isEligiblePartner(partnerId);
    }).length;

    for (const row of interactions) {
      if (!isEligiblePartner(row.candidateId)) continue;
      if (row.action === "interested") interestsSentCount++;
      else if (row.action === "saved_later") savedLaterCount++;
    }
  }

  return {
    connectionCount: activeConnCount,
    interestsSentCount,
    savedLaterCount,
  };
}

/**
 * Authoritative pair eligibility check before recording interest or creating a mutual match.
 */
export async function evaluatePairEligibility(
  userAId: string,
  userBId: string,
): Promise<
  | {
      eligible: true;
      score: number;
      reasons: string[];
    }
  | {
      eligible: false;
      reason: string;
    }
> {
  if (!userAId || !userBId || userAId === userBId) {
    return { eligible: false, reason: "Invalid match pair." };
  }

  const [
    coupledA,
    coupledB,
    quarantinedA,
    quarantinedB,
    blocked,
    userRows,
    obRows,
    profiles,
  ] = await Promise.all([
    isUserInActiveCouple(userAId),
    isUserInActiveCouple(userBId),
    isUserQuarantined(userAId),
    isUserQuarantined(userBId),
    hasBlockOrReportBetween(userAId, userBId),
    db.query.users.findMany({
      where: inArray(users.id, [userAId, userBId]),
      columns: { id: true },
    }),
    db.query.onboardingProfiles.findMany({
      where: inArray(onboardingProfiles.userId, [userAId, userBId]),
      columns: { userId: true, age: true },
    }),
    db.query.matchmakingProfiles.findMany({
      where: inArray(matchmakingProfiles.userId, [userAId, userBId]),
    }),
  ]);

  if (coupledA || coupledB) {
    return {
      eligible: false,
      reason: "This profile is no longer available for matching.",
    };
  }
  if (quarantinedA || quarantinedB || blocked) {
    return {
      eligible: false,
      reason: "This profile is no longer available for matching.",
    };
  }

  const userA = userRows.find((u) => u.id === userAId);
  const userB = userRows.find((u) => u.id === userBId);
  if (!userA || !userB) {
    return {
      eligible: false,
      reason: "This profile is no longer available for matching.",
    };
  }

  const profileA = profiles.find((p) => p.userId === userAId);
  const profileB = profiles.find((p) => p.userId === userBId);
  if (
    !profileA ||
    !profileB ||
    !profileA.matchmakingEnabled ||
    profileA.matchmakingPaused ||
    !profileB.matchmakingEnabled ||
    profileB.matchmakingPaused
  ) {
    return {
      eligible: false,
      reason: "This profile is no longer available for matching.",
    };
  }

  const obA = obRows.find((o) => o.userId === userAId);
  const obB = obRows.find((o) => o.userId === userBId);
  if (
    profileA.age < 18 ||
    profileB.age < 18 ||
    (obA && obA.age < 18) ||
    (obB && obB.age < 18)
  ) {
    return {
      eligible: false,
      reason: "Matchmaking is strictly restricted to verified adults (18+).",
    };
  }

  const comp = calculateCompatibility(profileA, profileB);
  if (!comp.eligible) {
    return {
      eligible: false,
      reason: "This pair does not meet our compatibility criteria.",
    };
  }

  return {
    eligible: true,
    score: comp.overallScore,
    reasons: comp.reasons,
  };
}

/**
 * Full discovery result including explicit waiting status for returning single users.
 */
export async function getDiscoveryStateForUser(
  userId: string,
): Promise<MatchmakingDiscoveryState> {
  const waitingCounts = await getUserMatchmakingCounts(userId);
  const emptySummary = {
    ...waitingCounts,
    evaluatedPoolSize: 0,
  };

  if (await isUserInActiveCouple(userId)) {
    return {
      candidate: null,
      status: "paired",
      message:
        "You are already linked with a partner. Matchmaking is exclusively for single members.",
      waitingSummary: emptySummary,
    };
  }

  const userProfile = await db.query.matchmakingProfiles.findFirst({
    where: eq(matchmakingProfiles.userId, userId),
  });

  if (!userProfile || !userProfile.matchmakingEnabled) {
    return {
      candidate: null,
      status: "disabled",
      message: "Opt in to start discovering compatible matches.",
      waitingSummary: emptySummary,
    };
  }

  if (userProfile.matchmakingPaused) {
    return {
      candidate: null,
      status: "paused",
      message:
        "Discovery is paused. Resume anytime to check for compatible matches.",
      waitingSummary: emptySummary,
    };
  }

  if (await isUserQuarantined(userId)) {
    return {
      candidate: null,
      status: "quarantined",
      message:
        "Your matchmaking profile is temporarily unavailable pending a safety review.",
      waitingSummary: emptySummary,
    };
  }

  const viewerOb = await db.query.onboardingProfiles.findFirst({
    where: eq(onboardingProfiles.userId, userId),
    columns: { age: true },
  });
  if (userProfile.age < 18 || (viewerOb && viewerOb.age < 18)) {
    return {
      candidate: null,
      status: "disabled",
      message: "Matchmaking is strictly restricted to adults (18+).",
      waitingSummary: emptySummary,
    };
  }

  // Gather all hard exclusions BEFORE querying the candidate pool so SQL limit never starves results.
  // Note: `saved_later` interactions are only deferred for 24h so "Show Me Later" actually resurfaces profiles later.
  const SAVED_LATER_COOLDOWN_MS = 24 * 60 * 60 * 1000;
  const savedLaterCutoff = Date.now() - SAVED_LATER_COOLDOWN_MS;

  const [
    existingInteractions,
    reverseBlocks,
    reportsInvolvingUser,
    coupledIds,
    quarantinedIds,
    underageObs,
  ] = await Promise.all([
    db.query.matchmakingInteractions.findMany({
      where: eq(matchmakingInteractions.userId, userId),
      columns: { candidateId: true, action: true, createdAt: true },
    }),
    db.query.matchmakingInteractions.findMany({
      where: and(
        eq(matchmakingInteractions.candidateId, userId),
        inArray(matchmakingInteractions.action, ["blocked", "reported"]),
      ),
      columns: { userId: true },
    }),
    db.query.matchmakingReports.findMany({
      where: or(
        eq(matchmakingReports.reportedUserId, userId),
        eq(matchmakingReports.reporterId, userId),
      ),
      columns: { reporterId: true, reportedUserId: true },
    }),
    getAllActiveCoupledUserIds(),
    getQuarantinedUserIds(),
    db.query.onboardingProfiles.findMany({
      where: sql`${onboardingProfiles.age} < 18`,
      columns: { userId: true },
    }),
  ]);

  const excludedIds = new Set<string>([userId]);
  const deferredSavedLaterIds = new Set<string>();
  for (const i of existingInteractions) {
    if (i.action === "saved_later" && i.createdAt.getTime() <= savedLaterCutoff) {
      deferredSavedLaterIds.add(i.candidateId);
      continue;
    }
    excludedIds.add(i.candidateId);
  }
  for (const b of reverseBlocks) excludedIds.add(b.userId);
  for (const r of reportsInvolvingUser) {
    excludedIds.add(r.reporterId);
    excludedIds.add(r.reportedUserId);
  }
  coupledIds.forEach((id) => excludedIds.add(id));
  quarantinedIds.forEach((id) => excludedIds.add(id));
  for (const o of underageObs) excludedIds.add(o.userId);

  const minAllowedAge = Math.max(18, userProfile.ageRangeMin);
  const maxAllowedAge = Math.max(minAllowedAge, userProfile.ageRangeMax);

  const candidates = await db.query.matchmakingProfiles.findMany({
    where: and(
      eq(matchmakingProfiles.matchmakingEnabled, true),
      eq(matchmakingProfiles.matchmakingPaused, false),
      ne(matchmakingProfiles.userId, userId),
      notInArray(matchmakingProfiles.userId, Array.from(excludedIds)),
      gte(matchmakingProfiles.age, minAllowedAge),
      lte(matchmakingProfiles.age, maxAllowedAge),
      lte(matchmakingProfiles.ageRangeMin, userProfile.age),
      gte(matchmakingProfiles.ageRangeMax, userProfile.age),
    ),
    limit: 100,
  });

  // Extra safety filter verifying user rows still exist
  const candidateIds = candidates.map((c) => c.userId);
  let validCandidateIds = new Set<string>();
  if (candidateIds.length > 0) {
    const validUsers = await db.query.users.findMany({
      where: inArray(users.id, candidateIds),
      columns: { id: true },
    });
    validCandidateIds = new Set(validUsers.map((u) => u.id));
  }

  const eligiblePool = candidates.filter((c) => validCandidateIds.has(c.userId));

  const scored = eligiblePool
    .map((candidate) => ({
      candidate,
      isSavedLater: deferredSavedLaterIds.has(candidate.userId),
      result: calculateCompatibility(userProfile, candidate),
    }))
    .filter((entry) => entry.result.eligible);

  // Rank fresh candidates ahead of resurfaced `saved_later` ones, then by score & confidence.
  scored.sort(
    (a, b) =>
      Number(a.isSavedLater) - Number(b.isSavedLater) ||
      b.result.overallScore - a.result.overallScore ||
      b.result.confidenceScore - a.result.confidenceScore,
  );

  const best = scored[0];
  if (best) {
    return {
      candidate: toPrivacySafeMatchCard(
        best.candidate,
        best.result.reasons,
        best.result.compatibilityLevel,
        best.result.overallScore,
        userId,
      ),
      status: "candidate_found",
      message: "Compatible profile found.",
      waitingSummary: {
        ...waitingCounts,
        evaluatedPoolSize: eligiblePool.length,
      },
    };
  }

  if (eligiblePool.length > 0) {
    return {
      candidate: null,
      status: "no_compatible_candidates",
      message:
        "No match has been made yet. We checked available profiles, and none currently meet our compatibility standards for you. We won't force a poor match — check back anytime.",
      waitingSummary: {
        ...waitingCounts,
        evaluatedPoolSize: eligiblePool.length,
      },
    };
  }

  if (waitingCounts.interestsSentCount > 0 && waitingCounts.connectionCount === 0) {
    return {
      candidate: null,
      status: "awaiting_mutual",
      message:
        "No mutual match has been made yet. Your profile is active and we're waiting for someone you expressed interest in — or a new compatible member — to connect.",
      waitingSummary: {
        ...waitingCounts,
        evaluatedPoolSize: 0,
      },
    };
  }

  return {
    candidate: null,
    status: "no_candidates",
    message:
      "You're registered and active, but no match has been made yet. We're keeping watch for compatible single adults and will show them here as soon as someone joins.",
    waitingSummary: {
      ...waitingCounts,
      evaluatedPoolSize: 0,
    },
  };
}

/**
 * Discovers the next eligible candidate for a user and formats
 * into an opaque, privacy-safe match card.
 */
export async function getNextCandidateForUser(
  userId: string,
): Promise<PrivacySafeMatchCard | null> {
  const state = await getDiscoveryStateForUser(userId);
  return state.candidate;
}

/**
 * Strict Privacy Filter:
 * Strips all personal identifiers, email, real names, exact locations,
 * and returns only high-level compatibility themes with an opaque token.
 */
export function toPrivacySafeMatchCard(
  candidate: MatchmakingProfile,
  matchReasons: string[],
  compatibilityLevel: PrivacySafeMatchCard["compatibilityLevel"],
  compatibilityScore: number,
  viewerUserId?: string,
): PrivacySafeMatchCard {
  const candidateToken = viewerUserId
    ? generateCandidateToken(candidate.userId, viewerUserId)
    : candidate.userId;

  return {
    candidateId: candidateToken,
    countryCode: candidate.countryCode.toUpperCase(),
    age: candidate.age,
    interests: candidate.interests || [],
    hobbies: candidate.hobbies || [],
    personalityTraits: candidate.personalityTraits || [],
    communicationStyle: candidate.communicationStyle,
    relationshipGoals: candidate.relationshipGoals,
    compatibilityScore,
    compatibilityLevel,
    matchReasons,
  };
}

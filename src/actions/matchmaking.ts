"use server";

import { and, eq, or, desc, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  coupleMembers,
  couples,
  matchmakingProfiles,
  matchmakingInteractions,
  matchmakingConnections,
  matchmakingMessages,
  matchmakingReports,
  onboardingProfiles,
  users,
} from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireAppUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { rateLimitOrThrow } from "@/lib/security";
import {
  evaluatePairEligibility,
  getAllActiveCoupledUserIds,
  getBlockedOrReportedPartnerIds,
  getDiscoveryStateForUser,
  getNextCandidateForUser,
  getQuarantinedUserIds,
  getUserMatchmakingCounts,
  hasBlockOrReportBetween,
  isUserInActiveCouple,
  isUserQuarantined,
  MatchmakingDiscoveryState,
  MatchmakingStatusSummary,
  PrivacySafeMatchCard,
  QUARANTINE_REPORT_THRESHOLD,
  resolveCandidateId,
} from "@/features/matchmaking";

const profileSchema = z
  .object({
    countryCode: z.string().trim().length(2).toUpperCase(),
    age: z.number().int().min(18, "Matchmaking is strictly for adults (18+)").max(100),
    ageRangeMin: z.number().int().min(18).max(100).optional(),
    ageRangeMax: z.number().int().min(18).max(100).optional(),
    interests: z.array(z.string().trim().min(1).max(40)).max(15),
    hobbies: z.array(z.string().trim().min(1).max(40)).max(15),
    personalityTraits: z.array(z.string().trim().min(1).max(40)).max(10),
    communicationStyle: z.string().trim().min(1).max(50),
    relationshipGoals: z.string().trim().min(1).max(50),
  })
  .refine(
    (data) =>
      data.ageRangeMin === undefined ||
      data.ageRangeMax === undefined ||
      data.ageRangeMin <= data.ageRangeMax,
    {
      message: "Minimum preferred age cannot exceed maximum preferred age.",
      path: ["ageRangeMin"],
    },
  );

const interactionSchema = z.object({
  candidateId: z.string().min(1),
  action: z.enum(["interested", "passed", "saved_later"]),
});

const messageSchema = z.object({
  connectionId: z.string().min(1),
  content: z.string().trim().min(1).max(1000),
});

const reportSchema = z.object({
  candidateId: z.string().min(1),
  category: z.string().trim().min(1).max(50),
  details: z.string().trim().max(500).optional(),
});

const reportConnectionSchema = z.object({
  connectionId: z.string().min(1),
  category: z.string().trim().min(1).max(50),
  details: z.string().trim().max(500).optional(),
});

async function assertSingleEligibleAdult(userId: string) {
  const [alreadyPaired, quarantined, ob] = await Promise.all([
    isUserInActiveCouple(userId),
    isUserQuarantined(userId),
    db.query.onboardingProfiles.findFirst({
      where: eq(onboardingProfiles.userId, userId),
      columns: { age: true, countryCode: true, hobbies: true },
    }),
  ]);

  if (alreadyPaired) {
    throw new AppError(
      "FORBIDDEN",
      "Matchmaking is exclusively for single members. You are already linked with a partner.",
      403,
    );
  }
  if (quarantined) {
    throw new AppError(
      "FORBIDDEN",
      "Your matchmaking profile is temporarily restricted pending a safety review.",
      403,
    );
  }
  if (ob && ob.age < 18) {
    throw new AppError("FORBIDDEN", "Matchmaking is strictly for adults (18+).", 403);
  }

  return ob;
}

/**
 * Fetch current user's matchmaking status, eligibility, and waiting summary.
 */
export async function getMatchmakingStatusAction(): Promise<
  ActionResult<MatchmakingStatusSummary>
> {
  try {
    const user = await requireAppUser();
    const [profile, ob, isAlreadyPaired, isQuarantined, counts] = await Promise.all([
      db.query.matchmakingProfiles.findFirst({
        where: eq(matchmakingProfiles.userId, user.id),
      }),
      db.query.onboardingProfiles.findFirst({
        where: eq(onboardingProfiles.userId, user.id),
      }),
      isUserInActiveCouple(user.id),
      isUserQuarantined(user.id),
      getUserMatchmakingCounts(user.id),
    ]);

    if (!profile) {
      return ok({
        hasProfile: false,
        enabled: false,
        paused: false,
        isAlreadyPaired,
        isQuarantined,
        age: ob?.age,
        countryCode: ob?.countryCode,
        connectionCount: counts.connectionCount,
        interestsSentCount: counts.interestsSentCount,
        savedLaterCount: counts.savedLaterCount,
        profileComplete: false,
      });
    }

    const profileComplete =
      (profile.interests?.length ?? 0) + (profile.hobbies?.length ?? 0) > 0 &&
      (profile.personalityTraits?.length ?? 0) > 0;

    return ok({
      hasProfile: true,
      enabled: profile.matchmakingEnabled && !isAlreadyPaired,
      paused: profile.matchmakingPaused,
      isAlreadyPaired,
      isQuarantined,
      age: profile.age,
      countryCode: profile.countryCode,
      connectionCount: counts.connectionCount,
      interestsSentCount: counts.interestsSentCount,
      savedLaterCount: counts.savedLaterCount,
      profileComplete,
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Update Matchmaking Opt-In Consent
 */
export async function setMatchmakingConsentAction(
  enabled: boolean,
): Promise<ActionResult<{ enabled: boolean }>> {
  try {
    const user = await requireAppUser();

    let ob: { age: number; countryCode: string; hobbies: string[] } | undefined;
    if (enabled) {
      ob = await assertSingleEligibleAdult(user.id);
    }

    const profile = await db.query.matchmakingProfiles.findFirst({
      where: eq(matchmakingProfiles.userId, user.id),
    });

    const now = new Date();

    if (!profile) {
      if (!enabled) {
        return ok({ enabled: false });
      }
      if (!ob || !Number.isFinite(ob.age)) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Please complete your onboarding profile with your age before joining matchmaking.",
          400,
        );
      }
      if (ob.age < 18) {
        throw new AppError("FORBIDDEN", "Matchmaking is strictly for adults (18+).", 403);
      }

      const ageMin = Math.max(18, ob.age - 6);
      const ageMax = Math.min(99, ob.age + 6);
      const hobbies = ob.hobbies?.length ? ob.hobbies : [];

      await db.insert(matchmakingProfiles).values({
        id: createId(),
        userId: user.id,
        countryCode: (ob.countryCode || "IN").toUpperCase(),
        age: ob.age,
        ageRangeMin: ageMin,
        ageRangeMax: ageMax,
        interests: hobbies,
        hobbies,
        personalityTraits: [],
        communicationStyle: "thoughtful",
        relationshipGoals: "meaningful_connection",
        matchmakingEnabled: true,
        matchmakingPaused: false,
        enabledAt: now,
      });
    } else {
      if (enabled && profile.age < 18) {
        throw new AppError("FORBIDDEN", "Matchmaking is strictly for adults (18+).", 403);
      }

      await db
        .update(matchmakingProfiles)
        .set({
          matchmakingEnabled: enabled,
          matchmakingPaused: enabled ? false : profile.matchmakingPaused,
          enabledAt: enabled ? now : profile.enabledAt,
          pausedAt: enabled ? null : profile.pausedAt,
          updatedAt: now,
        })
        .where(eq(matchmakingProfiles.id, profile.id));

      // When opting out completely, disconnect any open introductory connections.
      if (!enabled) {
        await db
          .update(matchmakingConnections)
          .set({ status: "disconnected", updatedAt: now })
          .where(
            and(
              or(
                eq(matchmakingConnections.userAId, user.id),
                eq(matchmakingConnections.userBId, user.id),
              ),
              eq(matchmakingConnections.status, "connected"),
            ),
          );
      }
    }

    return ok({ enabled });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Toggle Matchmaking Paused State
 */
export async function setMatchmakingPausedAction(
  paused: boolean,
): Promise<ActionResult<{ paused: boolean }>> {
  try {
    const user = await requireAppUser();

    if (!paused) {
      await assertSingleEligibleAdult(user.id);
    }

    const now = new Date();
    const updated = await db
      .update(matchmakingProfiles)
      .set({
        matchmakingPaused: paused,
        pausedAt: paused ? now : null,
        updatedAt: now,
      })
      .where(eq(matchmakingProfiles.userId, user.id))
      .returning({ id: matchmakingProfiles.id });

    if (updated.length === 0) {
      throw new AppError(
        "NOT_FOUND",
        "Matchmaking profile not found. Set up your profile first.",
        404,
      );
    }

    return ok({ paused });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Fetch current user's editable matchmaking preferences.
 */
export async function getMatchmakingProfileAction(): Promise<
  ActionResult<{
    countryCode: string;
    age: number;
    ageRangeMin: number;
    ageRangeMax: number;
    interests: string[];
    hobbies: string[];
    personalityTraits: string[];
    communicationStyle: string;
    relationshipGoals: string;
  } | null>
> {
  try {
    const user = await requireAppUser();
    const profile = await db.query.matchmakingProfiles.findFirst({
      where: eq(matchmakingProfiles.userId, user.id),
    });
    if (!profile) return ok(null);

    return ok({
      countryCode: profile.countryCode.toUpperCase(),
      age: profile.age,
      ageRangeMin: profile.ageRangeMin,
      ageRangeMax: profile.ageRangeMax,
      interests: profile.interests ?? [],
      hobbies: profile.hobbies ?? [],
      personalityTraits: profile.personalityTraits ?? [],
      communicationStyle: profile.communicationStyle,
      relationshipGoals: profile.relationshipGoals,
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Save or update full matchmaking profile
 */
export async function saveMatchmakingProfileAction(
  input: unknown,
): Promise<ActionResult<{ saved: true }>> {
  try {
    const user = await requireAppUser();
    const parsed = profileSchema.parse(input);

    await assertSingleEligibleAdult(user.id);

    if (parsed.age < 18) {
      throw new AppError("FORBIDDEN", "Matchmaking is strictly for adults (18+).", 403);
    }

    const existing = await db.query.matchmakingProfiles.findFirst({
      where: eq(matchmakingProfiles.userId, user.id),
    });

    const nextMin = parsed.ageRangeMin ?? existing?.ageRangeMin ?? Math.max(18, parsed.age - 6);
    const nextMax = parsed.ageRangeMax ?? existing?.ageRangeMax ?? Math.min(99, parsed.age + 6);
    if (nextMin > nextMax) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Minimum preferred age cannot exceed maximum preferred age.",
        400,
      );
    }

    const now = new Date();

    if (existing) {
      await db
        .update(matchmakingProfiles)
        .set({
          countryCode: parsed.countryCode,
          age: parsed.age,
          ageRangeMin: nextMin,
          ageRangeMax: nextMax,
          interests: parsed.interests,
          hobbies: parsed.hobbies,
          personalityTraits: parsed.personalityTraits,
          communicationStyle: parsed.communicationStyle,
          relationshipGoals: parsed.relationshipGoals,
          updatedAt: now,
        })
        .where(eq(matchmakingProfiles.id, existing.id));
    } else {
      await db.insert(matchmakingProfiles).values({
        id: createId(),
        userId: user.id,
        countryCode: parsed.countryCode,
        age: parsed.age,
        ageRangeMin: nextMin,
        ageRangeMax: nextMax,
        interests: parsed.interests,
        hobbies: parsed.hobbies,
        personalityTraits: parsed.personalityTraits,
        communicationStyle: parsed.communicationStyle,
        relationshipGoals: parsed.relationshipGoals,
        matchmakingEnabled: true,
        matchmakingPaused: false,
        enabledAt: now,
      });
    }

    return ok({ saved: true });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Discover the next eligible candidate plus explicit waiting status messaging.
 */
export async function getDiscoveryStateAction(): Promise<
  ActionResult<MatchmakingDiscoveryState>
> {
  try {
    const user = await requireAppUser();
    const state = await getDiscoveryStateForUser(user.id);
    return ok(state);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Discover the next eligible candidate for current user
 */
export async function getNextCandidateAction(): Promise<
  ActionResult<PrivacySafeMatchCard | null>
> {
  try {
    const user = await requireAppUser();
    const card = await getNextCandidateForUser(user.id);
    return ok(card);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Record user response ("interested", "passed", "saved_later")
 * Strictly re-verifies single status, non-quarantine, non-blocked, reciprocal age,
 * and minimum compatibility score before allowing interest or creating a mutual match.
 */
export async function respondToCandidateAction(
  input: unknown,
): Promise<ActionResult<{ actionRecorded: true; mutualMatch: boolean; connectionId?: string }>> {
  try {
    const user = await requireAppUser();
    const parsed = interactionSchema.parse(input);
    await rateLimitOrThrow({
      key: `rl:match:respond:${user.id}`,
      limit: 30,
      windowSeconds: 60,
      message: "Please slow down — taking a moment between profiles is encouraged.",
    });

    await assertSingleEligibleAdult(user.id);

    const candidateUserId = resolveCandidateId(parsed.candidateId, user.id);

    if (candidateUserId === user.id) {
      throw new AppError("VALIDATION_ERROR", "Cannot interact with yourself.", 400);
    }

    // Non-"interested" actions still must validate target existence and never overwrite a block/report.
    if (parsed.action !== "interested") {
      const [candidateExists, blocked] = await Promise.all([
        db.query.users.findFirst({
          where: eq(users.id, candidateUserId),
          columns: { id: true },
        }),
        hasBlockOrReportBetween(user.id, candidateUserId),
      ]);

      if (!candidateExists) {
        throw new AppError("NOT_FOUND", "This profile is no longer available.", 404);
      }
      if (blocked) {
        throw new AppError(
          "FORBIDDEN",
          "This profile is no longer available for matching.",
          403,
        );
      }

      const recorded = await db
        .insert(matchmakingInteractions)
        .values({
          id: createId(),
          userId: user.id,
          candidateId: candidateUserId,
          action: parsed.action,
        })
        .onConflictDoUpdate({
          target: [matchmakingInteractions.userId, matchmakingInteractions.candidateId],
          set: { action: parsed.action, createdAt: new Date() },
          setWhere: notInArray(matchmakingInteractions.action, ["blocked", "reported"]),
        })
        .returning({ id: matchmakingInteractions.id });

      if (recorded.length === 0) {
        throw new AppError(
          "FORBIDDEN",
          "This profile is no longer available for matching.",
          403,
        );
      }

      return ok({ actionRecorded: true, mutualMatch: false });
    }

    // For "interested", verify full anti-cheater, safety, and compatibility math before saving.
    const pairCheck = await evaluatePairEligibility(user.id, candidateUserId);
    if (!pairCheck.eligible) {
      throw new AppError("FORBIDDEN", pairCheck.reason, 403);
    }
    const eligibilityScore = pairCheck.score;
    const eligibilityReasons = pairCheck.reasons;

    // Atomically re-check anti-cheater/safety state, persist interest, and create mutual connection if reciprocated.
    const [uA, uB] =
      user.id < candidateUserId ? [user.id, candidateUserId] : [candidateUserId, user.id];

    const connectionId = await db.transaction(async (tx) => {
      // Double-check neither user joined an active couple concurrently (across couples & couple_members),
      // neither is quarantined/blocked/reported, both profiles remain active, and check mutual interest.
      const [
        activeCouple,
        activeMembership,
        quarantineRows,
        blockRow,
        reportRow,
        liveProfiles,
        liveCandidateInterest,
      ] = await Promise.all([
          tx.query.couples.findFirst({
            where: and(
              eq(couples.status, "active"),
              isNotNull(couples.userBId),
              or(
                eq(couples.userAId, user.id),
                eq(couples.userBId, user.id),
                eq(couples.userAId, candidateUserId),
                eq(couples.userBId, candidateUserId),
              ),
            ),
            columns: { id: true },
          }),
          tx.query.coupleMembers.findFirst({
            where: and(
              eq(coupleMembers.status, "active"),
              inArray(coupleMembers.userId, [user.id, candidateUserId]),
            ),
            with: { couple: { columns: { status: true, userBId: true } } },
          }),
          tx
            .select({
              reportedUserId: matchmakingReports.reportedUserId,
              reporters: sql<number>`count(distinct ${matchmakingReports.reporterId})::int`,
            })
            .from(matchmakingReports)
            .where(inArray(matchmakingReports.reportedUserId, [user.id, candidateUserId]))
            .groupBy(matchmakingReports.reportedUserId)
            .having(
              sql`count(distinct ${matchmakingReports.reporterId}) >= ${QUARANTINE_REPORT_THRESHOLD}`,
            ),
          tx.query.matchmakingInteractions.findFirst({
            where: and(
              or(
                and(
                  eq(matchmakingInteractions.userId, user.id),
                  eq(matchmakingInteractions.candidateId, candidateUserId),
                ),
                and(
                  eq(matchmakingInteractions.userId, candidateUserId),
                  eq(matchmakingInteractions.candidateId, user.id),
                ),
              ),
              inArray(matchmakingInteractions.action, ["blocked", "reported"]),
            ),
            columns: { id: true },
          }),
          tx.query.matchmakingReports.findFirst({
            where: or(
              and(
                eq(matchmakingReports.reporterId, user.id),
                eq(matchmakingReports.reportedUserId, candidateUserId),
              ),
              and(
                eq(matchmakingReports.reporterId, candidateUserId),
                eq(matchmakingReports.reportedUserId, user.id),
              ),
            ),
            columns: { id: true },
          }),
          tx.query.matchmakingProfiles.findMany({
            where: inArray(matchmakingProfiles.userId, [user.id, candidateUserId]),
            columns: { userId: true, matchmakingEnabled: true, matchmakingPaused: true },
          }),
          tx.query.matchmakingInteractions.findFirst({
            where: and(
              eq(matchmakingInteractions.userId, candidateUserId),
              eq(matchmakingInteractions.candidateId, user.id),
              eq(matchmakingInteractions.action, "interested"),
            ),
            columns: { id: true },
          }),
        ]);

      const membershipIsActive = Boolean(
        activeMembership?.couple &&
          activeMembership.couple.status === "active" &&
          activeMembership.couple.userBId,
      );
      const bothProfilesActive =
        liveProfiles.length === 2 &&
        liveProfiles.every((p) => p.matchmakingEnabled && !p.matchmakingPaused);

      if (
        activeCouple ||
        membershipIsActive ||
        quarantineRows.length > 0 ||
        blockRow ||
        reportRow ||
        !bothProfilesActive
      ) {
        throw new AppError(
          "FORBIDDEN",
          "This profile is no longer available for matching.",
          403,
        );
      }

      const recorded = await tx
        .insert(matchmakingInteractions)
        .values({
          id: createId(),
          userId: user.id,
          candidateId: candidateUserId,
          action: "interested",
        })
        .onConflictDoUpdate({
          target: [matchmakingInteractions.userId, matchmakingInteractions.candidateId],
          set: { action: "interested", createdAt: new Date() },
          setWhere: notInArray(matchmakingInteractions.action, ["blocked", "reported"]),
        })
        .returning({ id: matchmakingInteractions.id });

      if (recorded.length === 0) {
        throw new AppError(
          "FORBIDDEN",
          "This profile is no longer available for matching.",
          403,
        );
      }

      if (!liveCandidateInterest) {
        return null;
      }

      const existing = await tx.query.matchmakingConnections.findFirst({
        where: or(
          and(
            eq(matchmakingConnections.userAId, uA),
            eq(matchmakingConnections.userBId, uB),
          ),
          and(
            eq(matchmakingConnections.userAId, uB),
            eq(matchmakingConnections.userBId, uA),
          ),
        ),
      });

      if (existing) {
        if (existing.status === "blocked") {
          throw new AppError(
            "FORBIDDEN",
            "This profile is no longer available for matching.",
            403,
          );
        }
        if (existing.status === "disconnected") {
          await tx
            .update(matchmakingConnections)
            .set({
              status: "connected",
              compatibilityScore: eligibilityScore,
              compatibilityReasons: eligibilityReasons,
              updatedAt: new Date(),
            })
            .where(eq(matchmakingConnections.id, existing.id));
        }
        return existing.id;
      }

      const newId = createId();
      await tx
        .insert(matchmakingConnections)
        .values({
          id: newId,
          userAId: uA,
          userBId: uB,
          status: "connected",
          compatibilityScore: eligibilityScore,
          compatibilityReasons: eligibilityReasons,
        })
        .onConflictDoNothing();

      const refetch = await tx.query.matchmakingConnections.findFirst({
        where: and(
          eq(matchmakingConnections.userAId, uA),
          eq(matchmakingConnections.userBId, uB),
        ),
        columns: { id: true },
      });

      return refetch?.id ?? newId;
    });

    if (!connectionId) {
      return ok({ actionRecorded: true, mutualMatch: false });
    }

    return ok({
      actionRecorded: true,
      mutualMatch: true,
      connectionId,
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * List active mutual matchmaking connections for current user,
 * excluding any partner who has since paired, been quarantined, blocked, or requested deletion.
 */
export async function getConnectionsAction(): Promise<
  ActionResult<
    Array<{
      id: string;
      partnerAge: number;
      partnerCountry: string;
      compatibilityScore: number;
      reasons: string[];
      createdAt: string;
    }>
  >
> {
  try {
    const user = await requireAppUser();

    if (await isUserInActiveCouple(user.id)) {
      return ok([]);
    }

    const conns = await db.query.matchmakingConnections.findMany({
      where: and(
        or(
          eq(matchmakingConnections.userAId, user.id),
          eq(matchmakingConnections.userBId, user.id),
        ),
        eq(matchmakingConnections.status, "connected"),
      ),
      orderBy: [desc(matchmakingConnections.createdAt)],
    });

    if (conns.length === 0) {
      return ok([]);
    }

    const partnerIds = conns.map((c) => (c.userAId === user.id ? c.userBId : c.userAId));
    const [partnerProfiles, partnerUsers, coupledIds, quarantinedIds, blockedIds] =
      await Promise.all([
        db.query.matchmakingProfiles.findMany({
          where: inArray(matchmakingProfiles.userId, partnerIds),
        }),
        db.query.users.findMany({
          where: inArray(users.id, partnerIds),
          columns: { id: true },
        }),
        getAllActiveCoupledUserIds(),
        getQuarantinedUserIds(),
        getBlockedOrReportedPartnerIds(user.id),
      ]);

    const profileMap = new Map(partnerProfiles.map((p) => [p.userId, p]));
    const userMap = new Map(partnerUsers.map((u) => [u.id, u]));

    const eligibleResults: Array<{
      id: string;
      partnerAge: number;
      partnerCountry: string;
      compatibilityScore: number;
      reasons: string[];
      createdAt: string;
    }> = [];

    for (const c of conns) {
      const partnerId = c.userAId === user.id ? c.userBId : c.userAId;
      if (!userMap.has(partnerId)) continue;
      if (coupledIds.has(partnerId) || quarantinedIds.has(partnerId) || blockedIds.has(partnerId)) {
        continue;
      }

      const partnerProfile = profileMap.get(partnerId);
      eligibleResults.push({
        id: c.id,
        partnerAge: partnerProfile?.age ?? 18,
        partnerCountry: (partnerProfile?.countryCode || "IN").toUpperCase(),
        compatibilityScore: c.compatibilityScore,
        reasons: c.compatibilityReasons ?? [],
        createdAt: c.createdAt.toISOString(),
      });
    }

    return ok(eligibleResults);
  } catch (e) {
    return fail(e);
  }
}

async function assertActiveConnectionMember(connectionId: string, userId: string) {
  const conn = await db.query.matchmakingConnections.findFirst({
    where: and(
      eq(matchmakingConnections.id, connectionId),
      or(
        eq(matchmakingConnections.userAId, userId),
        eq(matchmakingConnections.userBId, userId),
      ),
      eq(matchmakingConnections.status, "connected"),
    ),
  });

  if (!conn) {
    throw new AppError("FORBIDDEN", "Not a member of this connection.", 403);
  }

  const partnerId = conn.userAId === userId ? conn.userBId : conn.userAId;
  const [selfPaired, partnerPaired, blocked, partnerQuarantined] = await Promise.all([
    isUserInActiveCouple(userId),
    isUserInActiveCouple(partnerId),
    hasBlockOrReportBetween(userId, partnerId),
    isUserQuarantined(partnerId),
  ]);

  if (selfPaired || partnerPaired || blocked || partnerQuarantined) {
    throw new AppError(
      "FORBIDDEN",
      "This introductory connection is no longer active.",
      403,
    );
  }

  return { conn, partnerId };
}

/**
 * Get messages in an introductory matchmaking connection
 */
export async function getConnectionMessagesAction(
  connectionId: string,
): Promise<
  ActionResult<
    Array<{
      id: string;
      senderId: string;
      content: string;
      createdAt: string;
      isMine: boolean;
    }>
  >
> {
  try {
    const user = await requireAppUser();
    await assertActiveConnectionMember(connectionId, user.id);

    const msgs = await db.query.matchmakingMessages.findMany({
      where: eq(matchmakingMessages.connectionId, connectionId),
      orderBy: [desc(matchmakingMessages.createdAt)],
      limit: 50,
    });

    return ok(
      msgs.reverse().map((m) => ({
        id: m.id,
        senderId: m.senderId,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        isMine: m.senderId === user.id,
      })),
    );
  } catch (e) {
    return fail(e);
  }
}

/**
 * Send an introductory message in a mutual connection
 */
export async function sendConnectionMessageAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requireAppUser();
    const parsed = messageSchema.parse(input);
    await rateLimitOrThrow({
      key: `rl:match:msg:${user.id}`,
      limit: 30,
      windowSeconds: 60,
      message: "Too many messages sent. Please slow down.",
    });

    await assertActiveConnectionMember(parsed.connectionId, user.id);

    const messageId = createId();
    await db.insert(matchmakingMessages).values({
      id: messageId,
      connectionId: parsed.connectionId,
      senderId: user.id,
      content: parsed.content,
    });

    return ok({ id: messageId });
  } catch (e) {
    return fail(e);
  }
}

async function applyReportAndBlock(
  reporterId: string,
  targetUserId: string,
  category: string,
  details?: string,
) {
  if (reporterId === targetUserId) {
    throw new AppError("VALIDATION_ERROR", "Cannot report yourself.", 400);
  }

  await db.transaction(async (tx) => {
    await tx.insert(matchmakingReports).values({
      id: createId(),
      reporterId,
      reportedUserId: targetUserId,
      category,
      details,
    });

    await tx
      .insert(matchmakingInteractions)
      .values({
        id: createId(),
        userId: reporterId,
        candidateId: targetUserId,
        action: "blocked",
        reason: category,
      })
      .onConflictDoUpdate({
        target: [matchmakingInteractions.userId, matchmakingInteractions.candidateId],
        set: { action: "blocked", reason: category },
      });

    await tx
      .update(matchmakingConnections)
      .set({ status: "blocked", updatedAt: new Date() })
      .where(
        or(
          and(
            eq(matchmakingConnections.userAId, reporterId),
            eq(matchmakingConnections.userBId, targetUserId),
          ),
          and(
            eq(matchmakingConnections.userAId, targetUserId),
            eq(matchmakingConnections.userBId, reporterId),
          ),
        ),
      );
  });
}

/**
 * Report and immediately block a candidate from Discovery using an opaque candidate token.
 */
export async function reportAndBlockCandidateAction(
  input: unknown,
): Promise<ActionResult<{ blocked: true }>> {
  try {
    const user = await requireAppUser();
    await rateLimitOrThrow({
      key: `rl:match:report:${user.id}`,
      limit: 10,
      windowSeconds: 60 * 60,
      message: "Too many reports submitted recently. Please try again later.",
    });

    const parsed = reportSchema.parse(input);
    const candidateUserId = resolveCandidateId(parsed.candidateId, user.id);

    await applyReportAndBlock(user.id, candidateUserId, parsed.category, parsed.details);
    return ok({ blocked: true });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Report and immediately block the partner of an existing mutual connection.
 * Resolves the partner ID strictly server-side from `matchmaking_connections`.
 */
export async function reportAndBlockConnectionAction(
  input: unknown,
): Promise<ActionResult<{ blocked: true }>> {
  try {
    const user = await requireAppUser();
    await rateLimitOrThrow({
      key: `rl:match:report:${user.id}`,
      limit: 10,
      windowSeconds: 60 * 60,
      message: "Too many reports submitted recently. Please try again later.",
    });

    const parsed = reportConnectionSchema.parse(input);
    const conn = await db.query.matchmakingConnections.findFirst({
      where: and(
        eq(matchmakingConnections.id, parsed.connectionId),
        or(
          eq(matchmakingConnections.userAId, user.id),
          eq(matchmakingConnections.userBId, user.id),
        ),
      ),
    });

    if (!conn) {
      throw new AppError("FORBIDDEN", "Not a member of this connection.", 403);
    }

    const partnerUserId = conn.userAId === user.id ? conn.userBId : conn.userAId;
    await applyReportAndBlock(user.id, partnerUserId, parsed.category, parsed.details);
    return ok({ blocked: true });
  } catch (e) {
    return fail(e);
  }
}

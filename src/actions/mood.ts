"use server";

import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { moods, onboardingProfiles } from "@/db/schema";
import { createPartnerNotification } from "@/lib/notifications";
import { tryUnlockAchievement } from "@/lib/achievements";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireActiveCouple, requireVerifiedCouple } from "@/lib/auth";
import { bumpChallengeProgress } from "@/lib/challenges";
import { incrementEngagement } from "@/lib/engagement";
import { appendRelationshipEvent } from "@/lib/events";
import { createId } from "@/lib/ids";
import { moodSchema } from "@/lib/validations";

export async function setMoodAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = moodSchema.parse(input);
    const { user, couple } = await requireVerifiedCouple();

    const { rateLimitOrThrow } = await import("@/lib/security");
    await rateLimitOrThrow({
      key: `rl:mood:${user.id}`,
      limit: 20,
      windowSeconds: 60 * 10,
      message: "Too many mood updates. Please slow down.",
    });

    const id = createId();
    await db.insert(moods).values({
      id,
      coupleId: couple.id,
      userId: user.id,
      mood: parsed.mood,
      note: parsed.note,
    });

    await incrementEngagement(couple.id, "mood");
    await appendRelationshipEvent({
      coupleId: couple.id,
      actorUserId: user.id,
      eventType: "mood_logged",
      payload: { mood: parsed.mood },
    });
    await bumpChallengeProgress({
      coupleId: couple.id,
      actorUserId: user.id,
      code: "daily_checkin",
    });
    await tryUnlockAchievement(couple.id, user.id, "mood_logger");

    const partnerId =
      couple.userAId === user.id ? couple.userBId : couple.userAId;

    const profile = await db.query.onboardingProfiles.findFirst({
      where: eq(onboardingProfiles.userId, user.id),
    });
    const senderName = profile?.name?.trim() || "Your partner";

    if (partnerId) {
      await createPartnerNotification({
        coupleId: couple.id,
        senderUserId: user.id,
        partnerUserId: partnerId,
        title: "Partner Vibe Shared",
        body: `${senderName} shared their vibe: ${parsed.mood.toUpperCase()}`,
        kind: "general",
        link: "/mood",
      }).catch(() => {});
    }

    return ok({ id });
  } catch (e) {
    return fail(e);
  }
}

export async function getCurrentMoodsAction(): Promise<
  ActionResult<{
    mine: { mood: string; note: string | null; createdAt: string } | null;
    partner: { mood: string; note: string | null; createdAt: string } | null;
  }>
> {
  try {
    const { user, couple } = await requireActiveCouple();
    const partnerId =
      couple.userAId === user.id ? couple.userBId : couple.userAId;

    const [mine, partner] = await Promise.all([
      db.query.moods.findFirst({
        where: and(eq(moods.coupleId, couple.id), eq(moods.userId, user.id)),
        orderBy: [desc(moods.createdAt)],
      }),
      db.query.moods.findFirst({
        where: and(eq(moods.coupleId, couple.id), eq(moods.userId, partnerId)),
        orderBy: [desc(moods.createdAt)],
      }),
    ]);

    return ok({
      mine: mine
        ? {
            mood: mine.mood,
            note: mine.note,
            createdAt: mine.createdAt.toISOString(),
          }
        : null,
      partner: partner
        ? {
            mood: partner.mood,
            note: partner.note,
            createdAt: partner.createdAt.toISOString(),
          }
        : null,
    });
  } catch (e) {
    return fail(e);
  }
}

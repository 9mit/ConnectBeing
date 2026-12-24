"use server";

import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireActiveCouple } from "@/lib/auth";
import { redis } from "@/lib/redis";

const statusSchema = z.enum(["online", "offline", "away"]);

export type PartnerPresenceDTO = {
  partnerOnline: boolean;
  partnerStatus: "online" | "away" | "offline";
  lastSeenAt: number | null;
  myStatus: "online" | "offline";
};

function parsePresenceEntry(
  raw: unknown,
): { status?: string; at?: number } | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as { status?: string; at?: number })
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") {
    return raw as { status?: string; at?: number };
  }
  return null;
}

/**
 * Record user presence heartbeat in Redis with a 120-second TTL so
 * background-throttled tabs (60s+ timer cadence) do not flap to "away".
 */
export async function recordHeartbeatAction(
  status: "online" | "offline" = "online",
): Promise<ActionResult<{ recorded: true }>> {
  try {
    const { user, couple } = await requireActiveCouple();
    const parsed = statusSchema.parse(status);

    const { rateLimitOrThrow } = await import("@/lib/security");
    await rateLimitOrThrow({
      key: `rl:heartbeat:${user.id}`,
      limit: 60,
      windowSeconds: 60,
      message: "Too many heartbeats.",
    });

    const key = `presence:user:${user.id}`;
    const coupleKey = `presence:couple:${couple.id}:${user.id}`;

    if (parsed === "offline") {
      await Promise.all([
        redis.del(key),
        redis.set(coupleKey, JSON.stringify({ status: "offline", at: Date.now() }), {
          ex: 600,
        }),
      ]);
    } else {
      const data = JSON.stringify({ status: parsed, at: Date.now() });
      await Promise.all([
        redis.set(key, data, { ex: 120 }),
        redis.set(coupleKey, data, { ex: 600 }),
      ]);
    }

    return ok({ recorded: true });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Query partner's live presence state (Redis fallback for rock-solid accuracy).
 */
export async function getPartnerPresenceAction(): Promise<
  ActionResult<PartnerPresenceDTO>
> {
  try {
    const { user, couple } = await requireActiveCouple();

    const partnerId =
      couple.userAId === user.id ? couple.userBId : couple.userAId;

    const [myRaw, partnerLive, partnerCouple] = await Promise.all([
      redis.get<unknown>(`presence:couple:${couple.id}:${user.id}`),
      redis.get<unknown>(`presence:user:${partnerId}`),
      redis.get<unknown>(`presence:couple:${couple.id}:${partnerId}`),
    ]);

    let myStatus: "online" | "offline" = "online";
    const parsedMy = parsePresenceEntry(myRaw);
    if (parsedMy?.status === "offline") myStatus = "offline";

    let partnerOnline = false;
    let partnerStatus: "online" | "away" | "offline" = "offline";
    let lastSeenAt: number | null = null;

    if (partnerLive) {
      const parsedLive = parsePresenceEntry(partnerLive);
      if (parsedLive) {
        if (parsedLive.status === "online") {
          partnerOnline = true;
          partnerStatus = "online";
          lastSeenAt = parsedLive.at ?? Date.now();
        } else if (parsedLive.status === "away") {
          partnerStatus = "away";
          lastSeenAt = parsedLive.at ?? null;
        }
      } else {
        partnerOnline = true;
        partnerStatus = "online";
        lastSeenAt = Date.now();
      }
    } else if (partnerCouple) {
      const parsedCouple = parsePresenceEntry(partnerCouple);
      partnerStatus = parsedCouple?.status === "online" ? "away" : "offline";
      lastSeenAt = parsedCouple?.at ?? null;
    }

    return ok({
      partnerOnline,
      partnerStatus,
      lastSeenAt,
      myStatus,
    });
  } catch (e) {
    return fail(e);
  }
}

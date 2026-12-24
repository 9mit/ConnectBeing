import { eq } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { createId } from "@/lib/ids";
import { redis } from "@/lib/redis";
import { safeInternalPath } from "@/lib/security";

export type AppUserRow = typeof users.$inferSelect;

/**
 * Ensure a MadLove users row exists for a Supabase auth user.
 * Returns null if DB is unreachable or insert fails to materialize.
 */
export async function syncAppUserFromSupabase(input: {
  supabaseAuthId: string;
  email: string;
}): Promise<AppUserRow | null> {
  const normalizedEmail = (input.email || "").trim().toLowerCase();
  if (!normalizedEmail || !input.supabaseAuthId) return null;

  // 1. Try to find by supabaseAuthId first
  let appUser = await db.query.users.findFirst({
    where: eq(users.supabaseAuthId, input.supabaseAuthId),
  });

  if (appUser) {
    if (normalizedEmail && appUser.email !== normalizedEmail) {
      try {
        await db
          .update(users)
          .set({ email: normalizedEmail, updatedAt: new Date() })
          .where(eq(users.id, appUser.id));
        appUser.email = normalizedEmail;
      } catch (err) {
        console.warn("[syncAppUserFromSupabase] email update failed");
      }
    }
    return appUser;
  }

  // Provider IDs are immutable account identities. Email reuse must never relink private data.
  await db.insert(users).values({
    id: createId(),
    supabaseAuthId: input.supabaseAuthId,
    email: normalizedEmail,
  }).onConflictDoNothing();

  appUser = await db.query.users.findFirst({
    where: eq(users.supabaseAuthId, input.supabaseAuthId),
  });
  return appUser ?? null;
}

/** Preserve pending invite context for authenticated user without auto-redeeming. */
export async function redeemPendingInvites(
  appUser: AppUserRow,
  email: string,
): Promise<AppUserRow> {
  const pendingByEmail = await redis.get<string>(
    `pending-invite-email:${email}`,
  );

  if (pendingByEmail && !appUser.coupleId) {
    await redis.set(`pending-invite:${appUser.id}`, pendingByEmail, {
      ex: 60 * 60 * 24 * 3,
    });
  }

  return appUser;
}

/** Post-login destination: onboarding → decision/invite → dashboard (honors safe next). */
export function resolvePostLoginDestination(
  appUser: Pick<AppUserRow, "isOnboarded" | "coupleId">,
  next?: string | null,
  hasActiveCouple?: boolean,
): string {
  const safeNext = next ? safeInternalPath(next, "") || null : null;

  if (!appUser.isOnboarded) {
    if (safeNext && safeNext.startsWith("/onboarding")) return safeNext;
    return "/onboarding";
  }

  if (safeNext && safeNext.startsWith("/invite/")) {
    return safeNext;
  }

  const isPaired = hasActiveCouple ?? Boolean(appUser.coupleId);
  if (!isPaired) {
    if (safeNext === "/matchmaking" || safeNext === "/invite") return safeNext;
    return "/onboarding/decision";
  }

  return safeNext || "/dashboard";
}

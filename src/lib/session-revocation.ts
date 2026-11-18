import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { AUTH_COOKIE_NAME, createAuthToken } from "@/lib/session";

/** Invalidate existing app JWTs after a password change and renew this browser. */
export async function rotateUserSessions(supabaseAuthId: string): Promise<void> {
  const [user] = await db.update(users).set({
    sessionVersion: sql`${users.sessionVersion} + 1`,
    updatedAt: new Date(),
  }).where(eq(users.supabaseAuthId, supabaseAuthId)).returning();
  if (!user) throw new Error("App profile unavailable");
  const token = await createAuthToken({
    userId: user.id,
    supabaseAuthId: user.supabaseAuthId,
    email: user.email,
    sessionVersion: user.sessionVersion,
  });
  (await cookies()).set(AUTH_COOKIE_NAME, token, {
    path: "/", httpOnly: true, sameSite: "lax",
    secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 7,
  });
}

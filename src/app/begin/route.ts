import { NextResponse, type NextRequest } from "next/server";
import { getAuthenticatedUserContext } from "@/lib/auth";
import { INVITE_COOKIE_NAME } from "@/lib/invite-cookie";
import { AUTH_COOKIE_NAME } from "@/lib/session";
import { getRequestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/** Route through the same revocation-aware identity resolver used by server actions. */
export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedUserContext();
  let destination = "/register";
  if (ctx.onboardingStatus === "needs_profile") destination = "/onboarding";
  if (ctx.onboardingStatus === "paired") destination = "/dashboard";
  if (ctx.onboardingStatus === "unpaired") {
    const token = request.cookies.get(INVITE_COOKIE_NAME)?.value;
    destination = token && /^[a-f0-9]{64}$/i.test(token)
      ? `/invite/${token}` : "/onboarding/decision";
  }
  const response = NextResponse.redirect(new URL(destination, getRequestOrigin(request)), 307);
  response.headers.set("Cache-Control", "no-store");
  if (!ctx.user && request.cookies.has(AUTH_COOKIE_NAME)) {
    response.cookies.set(AUTH_COOKIE_NAME, "", {
      path: "/", httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production", maxAge: 0,
    });
  }
  return response;
}

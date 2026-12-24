import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { redis } from "@/lib/redis";
import { applyCookies } from "@/lib/response-cookies";
import { registerSchema } from "@/lib/validations";
import { AppError } from "@/lib/errors";
import { isSameOriginRequest } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, error: { message: "Invalid request origin." } }, { status: 403 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.json(
      { ok: false, error: { message: "Authentication is not configured." } },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { message: "Invalid request payload." } },
      { status: 400 },
    );
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    const issue =
      parsed.error.issues[0]?.message || "Invalid registration fields.";
    return NextResponse.json(
      { ok: false, error: { message: issue } },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();

  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "anon";

    const { rateLimitOrThrow } = await import("@/lib/security");
    if (clientIp !== "anon") {
      await rateLimitOrThrow({
        key: `auth:register:ip:${clientIp}`,
        limit: 15,
        windowSeconds: 60 * 15,
        message: "Too many registrations from this network. Try again later.",
      });
    }
    await rateLimitOrThrow({
      key: `rl:register:${email}`,
      limit: 5,
      windowSeconds: 60 * 15,
      message: "Too many registration attempts. Try again later.",
    });

    const { getAppUrl } = await import("@/lib/app-url");
    const appUrl = getAppUrl();

    const pendingCookies: Parameters<typeof applyCookies>[1] = [];
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          pendingCookies.push(...cookiesToSet);
        },
      },
    });

      const { error } = await supabase.auth.signUp({
        email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${appUrl}/auth/callback?next=/onboarding`,
          data: parsed.data.inviteToken
            ? { pending_invite: parsed.data.inviteToken }
            : undefined,
        },
      });

      if (error) {
        const rawMsg = error.message || "Unable to create account. Please try again.";
        const message = /fetch failed|econnreset|enotfound|etimedout/i.test(rawMsg)
          ? "Cannot reach authentication server. Your Supabase project may be paused or unreachable."
          : rawMsg;
        return NextResponse.json(
          {
            ok: false,
            error: {
              message,
            },
          },
          { status: 400 },
        );
      }

    if (parsed.data.inviteToken) {
      await redis.set(`pending-invite-email:${email}`, parsed.data.inviteToken, {
        ex: 60 * 60 * 24 * 3,
      });
    }

    const response = NextResponse.json(
      { ok: true, redirectTo: "/login?registered=1" },
      { status: 200 },
    );
    applyCookies(response, pendingCookies);
    return response;
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json({ ok: false, error: { code: err.code, message: err.message } }, { status: err.status });
    }
    console.error("[register API] unexpected error:", err instanceof Error ? err.name : "unknown");
    return NextResponse.json(
      { ok: false, error: { message: "Internal server error. Please try again." } },
      { status: 500 },
    );
  }
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/session";
import { getRequestOrigin } from "@/lib/request-origin";

const PUBLIC_PATHS = new Set([
  "/",
  "/begin",
  "/login",
  "/register",
  "/forgot-password",
  "/update-password",
  "/privacy",
  "/security",
  "/robots.txt",
  "/sitemap.xml",
  "/sw.js",
  "/manifest.webmanifest",
]);

function isPublic(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/invite/")) return true;
  if (pathname.startsWith("/auth/callback")) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  if (pathname.startsWith("/api/webhooks/")) return true;
  if (pathname.startsWith("/api/cron/")) return true;
  if (pathname.startsWith("/api/health")) return true;
  if (pathname.startsWith("/icons/")) return true;
  if (/\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest|mp4|webm|ogg|mp3|wav)$/i.test(pathname)) return true;
  return false;
}

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  let response = NextResponse.next({ request });

  // 1. Validate custom HMAC JWT session token FIRST (zero network round-trip, ~0.1ms)
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = token ? await verifyAuthToken(token) : null;

  // Stale or invalid session token detected: purge cookie
  if (token && !session) {
    response.cookies.set(AUTH_COOKIE_NAME, "", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0,
    });
  }

  // 2. Supabase SSR session refresh — ONLY when no valid HMAC app session exists.
  //    Never block already-authenticated page loads on a remote Supabase Auth HTTPS call,
  //    and cap any refresh attempt tightly so slow/unreachable Auth never stalls rendering.
  const isRscRequest = request.headers.get("RSC") === "1" || searchParams.has("_rsc");
  const isPrefetch =
    request.headers.get("purpose") === "prefetch" ||
    request.headers.get("x-purpose") === "prefetch" ||
    request.headers.get("next-router-prefetch") === "1";
  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!session && url && anonKey && hasSupabaseCookie && !isRscRequest && !isPrefetch && isPublic(pathname)) {
    try {
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) => {
              const safeOptions = { ...options };
              if (!safeOptions.domain) delete safeOptions.domain;
              response.cookies.set(name, value, safeOptions);
            });
          },
        },
      });

      await Promise.race([
        supabase.auth.getUser(),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      // Ignore network/timeout errors during background refresh
    }
  }

  // Auth pages resolve the DB-backed session themselves, including revocation.

  // 4. Unauthenticated user accessing protected route
  if (!session && !isPublic(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const redirect = new URL("/login", getRequestOrigin(request));
    redirect.searchParams.set("next", pathname + request.nextUrl.search);
    const redirectResponse = NextResponse.redirect(redirect);
    for (const cookie of response.cookies.getAll()) redirectResponse.cookies.set(cookie);
    if (token && !session) {
      redirectResponse.cookies.set(AUTH_COOKIE_NAME, "", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 0,
      });
    }
    return redirectResponse;
  }

  // 5. Cache invite token in HTTP-only cookie during visit to survive registration/login
  if (pathname.startsWith("/invite/")) {
    const inviteToken = pathname.replace("/invite/", "").trim();
    if (/^[a-f0-9]{64}$/i.test(inviteToken)) {
      response.cookies.set("madlove_pending_invite", inviteToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 72,
      });
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots\\.txt|sitemap\\.xml|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest|mp4|webm|ogg|mp3|wav)$).*)",
  ],
};

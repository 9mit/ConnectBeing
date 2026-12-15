import { NextResponse } from "next/server";

import { db } from "@/db";
import { users } from "@/db/schema";
import { isUsingMockRedis, redis } from "@/lib/redis";
import { isProductionRuntime } from "@/lib/runtime";
import { hasSessionSecretConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const isProd = isProductionRuntime();

  const checks: Record<string, "ok" | "error"> = {
    db: "error",
    redis: "error",
    supabaseAuth: "error",
    sessionSecret: hasSessionSecretConfigured() ? "ok" : "error",
  };

  try {
    await db.select({ id: users.id }).from(users).limit(1);
    checks.db = "ok";
  } catch {
    checks.db = "error";
  }

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (supabaseUrl && anonKey) {
      const res = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/auth/v1/health`, {
        headers: { apikey: anonKey },
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      checks.supabaseAuth = res.ok ? "ok" : "error";
    }
  } catch {
    checks.supabaseAuth = "error";
  }

  try {
    if (isProd && isUsingMockRedis()) {
      checks.redis = "error";
    } else {
      const key = `health:${Date.now()}`;
      await redis.set(key, "1", { ex: 5 });
      await redis.del(key);
      checks.redis = "ok";
    }
  } catch {
    checks.redis = "error";
  }

  const healthy =
    checks.db === "ok" &&
    checks.redis === "ok" &&
    checks.supabaseAuth === "ok" &&
    (!isProd || checks.sessionSecret === "ok");

  return NextResponse.json(
    { ok: healthy, checks, ts: new Date().toISOString() },
    { status: healthy ? 200 : 503 },
  );
}

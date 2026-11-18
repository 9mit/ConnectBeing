// Import only the JWT sign/verify subpaths — the full "jose" index pulls in
// JWE decryption (CompressionStream), which is unsupported in the Edge
// runtime and emits build warnings even though only HS256 JWS is used.
import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";

import { isProductionRuntime } from "@/lib/runtime";

export const AUTH_COOKIE_NAME = "madlove_auth_session";

export class SessionSecretError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionSecretError";
  }
}

/** Presence-only check for health — never returns the secret. */
export function hasSessionSecretConfigured(): boolean {
  const secret = process.env.SESSION_SECRET?.trim() ?? "";
  return secret.length >= 32;
}

/**
 * Single HMAC key for Edge middleware + Node login API.
 * Never falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY (public) or mismatched hardcodes.
 */
function getSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET?.trim() ?? "";

  if (secret.length >= 32) {
    return new TextEncoder().encode(secret);
  }

  if (isProductionRuntime()) {
    throw new SessionSecretError(
      "SESSION_SECRET is missing or too short (need ≥32 characters). Set it in Vercel Environment Variables for Production/Preview so Edge middleware and the login API share the same key.",
    );
  }

  // Local/dev only — keep stable so middleware + API agree without .env.
  return new TextEncoder().encode(
    "madlove-dev-only-jwt-secret-key-32b!",
  );
}

export type AuthPayload = {
  userId: string;
  supabaseAuthId: string;
  email: string;
  sessionVersion?: number;
  exp?: number;
};

export async function createAuthToken(
  payload: Omit<AuthPayload, "exp">,
): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    supabaseAuthId: payload.supabaseAuthId,
    email: payload.email,
    sessionVersion: payload.sessionVersion ?? 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifyAuthToken(
  token: string,
): Promise<AuthPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
      requiredClaims: ["exp", "iat"],
    });
    const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";
    const supabaseAuthId = typeof payload.supabaseAuthId === "string" ? payload.supabaseAuthId.trim() : "";
    const email = typeof payload.email === "string" ? payload.email.trim() : "";

    const sessionVersion = payload.sessionVersion ?? 0;
    if (!userId || !supabaseAuthId || !email ||
      typeof sessionVersion !== "number" || !Number.isSafeInteger(sessionVersion) || sessionVersion < 0) {
      return null;
    }

    return {
      userId,
      supabaseAuthId,
      email,
      sessionVersion,
      exp: typeof payload.exp === "number" ? payload.exp : undefined,
    };
  } catch (error) {
    if (error instanceof SessionSecretError) {
      console.error("[session]", error.message);
    }
    return null;
  }
}

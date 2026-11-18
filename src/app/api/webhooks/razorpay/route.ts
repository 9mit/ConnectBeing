import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { subscriptions, users } from "@/db/schema";
import { razorpayWebhookSchema, subscriptionTierForStatus, verifyWebhookSignature } from "@/lib/webhook";

export const runtime = "nodejs";

const EVENTS = new Set([
  "subscription.activated", "subscription.charged", "subscription.pending",
  "subscription.halted", "subscription.cancelled", "subscription.completed",
  "subscription.paused", "subscription.resumed",
]);

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Webhook service unavailable" }, { status: 503 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = razorpayWebhookSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  const sub = parsed.data.payload.subscription?.entity;
  if (!EVENTS.has(parsed.data.event) || !sub) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Resolve ownership from our subscription record, never provider notes.
      const [existing] = await tx.select().from(subscriptions)
        .where(eq(subscriptions.razorpaySubscriptionId, sub.id)).for("update");
      if (!existing) return "unknown";

      const eventAt = new Date(parsed.data.created_at * 1000);
      if (existing.lastWebhookAt && existing.lastWebhookAt > eventAt) return "stale";
      // Provider timestamps have second precision. Terminal subscriptions cannot
      // be reactivated by a delayed activation callback from the same second.
      if (["cancelled", "completed", "expired"].includes(existing.status) &&
          sub.status !== existing.status) return "stale";
      // Replayed events assign the same state, making retries idempotent.
      const tier = subscriptionTierForStatus(sub.status);
      await tx.update(subscriptions).set({
        tier,
        status: sub.status,
        ...(sub.current_start != null ? { currentPeriodStart: new Date(sub.current_start * 1000) } : {}),
        ...(sub.current_end != null ? { currentPeriodEnd: new Date(sub.current_end * 1000) } : {}),
        lastWebhookAt: eventAt,
        updatedAt: new Date(),
      }).where(eq(subscriptions.id, existing.id));
      await tx.update(users).set({ subscriptionTier: tier, updatedAt: new Date() })
        .where(eq(users.id, existing.userId));
      return "updated";
    });
    // A callback can precede the subscription insert; ask the provider to retry.
    if (result === "unknown") {
      return NextResponse.json({ error: "Subscription not available" }, { status: 503 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    console.error("[razorpay-webhook] subscription update failed");
    return NextResponse.json({ error: "Unable to process webhook" }, { status: 503 });
  }
}

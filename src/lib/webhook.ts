import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export function verifyWebhookSignature(body: string, signature: string, secret: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

const timestamp = z.number().int().nonnegative().max(8_640_000_000_000);

export const razorpayWebhookSchema = z.object({
  event: z.string().min(1).max(128),
  created_at: timestamp,
  payload: z.object({
    subscription: z.object({
      entity: z.object({
        id: z.string().min(1).max(128),
        plan_id: z.string().min(1).max(128),
        status: z.string().min(1).max(64),
        current_start: timestamp.nullish(),
        current_end: timestamp.nullish(),
      }),
    }).optional(),
  }),
});

export function subscriptionTierForStatus(status: string): "premium" | "free" {
  return status === "active" ? "premium" : "free";
}

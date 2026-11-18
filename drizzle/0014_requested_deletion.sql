-- Only new, explicit deletion requests are eligible. Historical dissolved couples remain untouched.
ALTER TABLE "couples" ADD COLUMN IF NOT EXISTS "deletion_requested_at" timestamp with time zone;

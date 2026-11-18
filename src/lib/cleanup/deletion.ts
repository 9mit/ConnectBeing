import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { couples, ephemeralMedia, memories } from "@/db/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidCoupleStorageKey } from "@/lib/security";

export async function purgeRequestedCoupleData(): Promise<{ deleted: number; failed: number }> {
  const pending = await db.query.couples.findMany({
    where: and(eq(couples.status, "dissolved"), isNotNull(couples.deletionRequestedAt)),
    limit: 10,
  });
  let deleted = 0, failed = 0;
  for (const couple of pending) {
    try {
      const [photos, ephemeral] = await Promise.all([
        db.query.memories.findMany({ where: eq(memories.coupleId, couple.id), columns: { storageKey: true } }),
        db.query.ephemeralMedia.findMany({ where: eq(ephemeralMedia.coupleId, couple.id), columns: { storageKey: true } }),
      ]);
      const keys = [...new Set([...photos, ...ephemeral].flatMap(row => row.storageKey ? [row.storageKey] : []))];
      if (keys.some(key => !isValidCoupleStorageKey(key, "memories", couple.id) && !isValidCoupleStorageKey(key, "ephemeral", couple.id))) {
        throw new Error("Invalid storage partition");
      }
      if (keys.length) {
        const storage = createAdminClient().storage.from("couple-media");
        for (let offset = 0; offset < keys.length; offset += 100) {
          const { error } = await storage.remove(keys.slice(offset, offset + 100));
          if (error) throw new Error("Storage deletion failed");
        }
      }
      // Keep DB records and their storage keys until every object deletion succeeds.
      // Existing foreign keys cascade to shared records; personal accounts are retained.
      const rows = await db.delete(couples).where(and(
        eq(couples.id, couple.id), eq(couples.status, "dissolved"), isNotNull(couples.deletionRequestedAt),
      )).returning({ id: couples.id });
      deleted += rows.length;
    } catch {
      failed++;
      console.error("[couple-deletion] cleanup failed; request retained for retry");
    }
  }
  return { deleted, failed };
}

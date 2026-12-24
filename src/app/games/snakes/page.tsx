import { eq } from "drizzle-orm";
import { getOrCreateGameSessionAction } from "@/actions/games";
import { AppShell } from "@/components/app-shell";
import { SnakesGame } from "@/components/games/SnakesGame";
import { db } from "@/db";
import { onboardingProfiles } from "@/db/schema";
import { requireVerifiedCoupleOrRedirect } from "@/lib/auth";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const metadata = {
  title: BRAND.formatTitle("Snakes & Ladders"),
  description: "Play real-time Snakes & Ladders with your partner.",
};

export default async function SnakesPage() {
  const { user, couple } = await requireVerifiedCoupleOrRedirect();
  const partnerId = couple.userAId === user.id ? couple.userBId : couple.userAId;
  const [res, partnerProfile] = await Promise.all([
    getOrCreateGameSessionAction({ gameType: "snakes" }),
    db.query.onboardingProfiles.findFirst({
      where: eq(onboardingProfiles.userId, partnerId),
    }),
  ]);

  if (!res.ok) {
    return (
      <AppShell coupleId={couple.id} userId={user.id}>
        <div className="max-w-lg mx-auto py-16 text-center space-y-2">
          <h1 className="text-2xl font-serif text-[#f7f6f2]">Unable to load Snakes & Ladders</h1>
          <p className="text-sm text-zinc-400">{res.error.message}</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell coupleId={couple.id} userId={user.id}>
      <SnakesGame
        coupleId={couple.id}
        userId={user.id}
        partnerName={partnerProfile?.name?.trim() || "Partner"}
        initialSession={res.data.session}
      />
    </AppShell>
  );
}

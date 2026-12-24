import { redirect } from "next/navigation";

import { getInsightsAction, getRecentEventsAction } from "@/actions/insights";
import { getCurrentMoodsAction } from "@/actions/mood";
import { getPetStateAction } from "@/actions/pet";
import { AppShell } from "@/components/app-shell";
import { VerificationBanner } from "@/components/verification-banner";
import { getAuthenticatedUserContext } from "@/lib/auth";
import { daysBetween, formatDaysTogether } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { DashboardClient } from "./DashboardClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: BRAND.formatTitle("Home Sanctuary"),
  description: "Your shared relationship dashboard, partner presence, and daily connection rituals.",
};

export default async function DashboardPage() {
  const ctx = await getAuthenticatedUserContext();
  if (ctx.onboardingStatus === "unauthenticated" || !ctx.user) redirect("/login");
  if (ctx.onboardingStatus === "needs_profile") redirect("/onboarding");
  if (ctx.onboardingStatus === "unpaired" || !ctx.activeCouple) redirect("/invite");

  const { user, activeCouple, partner } = ctx;

  const [moods, pet, insights, recentUs] = await Promise.all([
    getCurrentMoodsAction(),
    getPetStateAction(),
    getInsightsAction(),
    getRecentEventsAction(),
  ]);

  // Note: Do NOT trigger fire-and-forget DB writes here in serverless SSR —
  // /insights allows explicit refresh without competing for the request DB pool.
  const insightResult = insights;

  const togetherSince = activeCouple.anniversaryDate ?? activeCouple.createdAt;
  const daysTogether = daysBetween(togetherSince);

  const data = {
    moods,
    pet,
    insightResult,
    recentUs,
    partnerName: partner?.profile?.name ?? null,
    daysTogetherLabel: formatDaysTogether(daysTogether),
    daysTogether,
  };

  return (
    <AppShell coupleId={activeCouple.id} userId={user.id}>
      <VerificationBanner couple={activeCouple} />
      <DashboardClient data={data} />
    </AppShell>
  );
}

import { getGamesScoreboardAction } from "@/actions/games";
import { AppShell } from "@/components/app-shell";
import { GamesArcadeClient } from "@/components/games/GamesArcadeClient";
import { requireVerifiedCoupleOrRedirect } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import type { GameScoreboard } from "@/lib/games/types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: BRAND.formatTitle("Games"),
  description: "Real-time private games for couples: Chess, Ludo, Snakes & Ladders, and Uno.",
};

const EMPTY_SCOREBOARD: GameScoreboard = {
  totals: {
    chess: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
    ludo: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
    snakes: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
    uno: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
  },
  overallMyWins: 0,
  overallPartnerWins: 0,
  overallDraws: 0,
  totalPlayed: 0,
  activeSessions: [],
};

export default async function GamesPage() {
  const { user, couple } = await requireVerifiedCoupleOrRedirect();
  const res = await getGamesScoreboardAction();

  return (
    <AppShell coupleId={couple.id} userId={user.id}>
      <GamesArcadeClient
        userId={user.id}
        partnerName={res.ok ? res.data.partnerName : "Partner"}
        scoreboard={res.ok ? res.data.scoreboard : EMPTY_SCOREBOARD}
      />
    </AppShell>
  );
}

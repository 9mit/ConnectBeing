export type GameType = "chess" | "ludo" | "snakes" | "uno";
export type GameStatus = "active" | "completed" | "abandoned";

export interface GameMeta {
  type: GameType;
  title: string;
  subtitle: string;
  description: string;
  duration: string;
  vibe: string;
  accent: string;
  accentSoft: string;
  href: string;
}

export const GAME_CATALOG: GameMeta[] = [
  {
    type: "chess",
    title: "Chess",
    subtitle: "Grandmaster Sanctuary",
    description:
      "Full tournament-legal 5-minute Blitz chess with dual clocks, castling, en passant, promotion, move hints, and instant sync.",
    duration: "5–10 min",
    vibe: "Strategy & Focus",
    accent: "#e6c594",
    accentSoft: "rgba(230, 197, 148, 0.14)",
    href: "/games/chess",
  },
  {
    type: "ludo",
    title: "Ludo",
    subtitle: "Rose vs Champagne",
    description:
      "Classic 4-token duel on a symmetrical cross board with star safe zones, captures, bonus rolls, and animated dice.",
    duration: "8–15 min",
    vibe: "Playful Rivalry",
    accent: "#f4aab9",
    accentSoft: "rgba(244, 170, 185, 0.14)",
    href: "/games/ludo",
  },
  {
    type: "snakes",
    title: "Snakes & Ladders",
    subtitle: "Ascent to 100",
    description:
      "Serpentine board with golden brass ladders, emerald serpents, exact-to-100 finish, and silky hop animations.",
    duration: "5–10 min",
    vibe: "Pure Joy & Luck",
    accent: "#6ee7b7",
    accentSoft: "rgba(110, 231, 183, 0.14)",
    href: "/games/snakes",
  },
  {
    type: "uno",
    title: "Uno",
    subtitle: "Secret Hand Showdown",
    description:
      "Authentic 108-card deck with zero-peek encryption, Skip/Reverse extra turns, Wild Draw 4, UNO calls, and Catch penalties.",
    duration: "5–12 min",
    vibe: "Fast & Thrilling",
    accent: "#7dd3fc",
    accentSoft: "rgba(125, 211, 252, 0.14)",
    href: "/games/uno",
  },
];

export interface GameSessionDTO<TState = Record<string, unknown>> {
  id: string;
  coupleId: string;
  gameType: GameType;
  status: GameStatus;
  playerAId: string;
  playerBId: string;
  currentTurnUserId: string | null;
  winnerUserId: string | null;
  state: TState;
  version: number;
  moveCount: number;
  lastMoveAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GameScoreboard {
  totals: Record<
    GameType,
    {
      myWins: number;
      partnerWins: number;
      draws: number;
      played: number;
    }
  >;
  overallMyWins: number;
  overallPartnerWins: number;
  overallDraws: number;
  totalPlayed: number;
  activeSessions: Array<{
    id: string;
    gameType: GameType;
    currentTurnUserId: string | null;
    moveCount: number;
    updatedAt: string;
  }>;
}

export const GAME_REACTIONS = ["❤️", "🔥", "😂", "👏", "😮", "🫶"] as const;
export type GameReaction = (typeof GAME_REACTIONS)[number];

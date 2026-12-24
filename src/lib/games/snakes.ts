/**
 * Snakes & Ladders Engine (10×10 serpentine 1–100 board).
 * Exact-to-100 finish rule, 6 bonus roll (3 sixes forfeit), curated balanced snakes & ladders.
 */

export interface SnakesState {
  playerAId: string; // rose
  playerBId: string; // champagne
  positions: { a: number; b: number }; // 0 = off board, 1..100
  turn: "a" | "b";
  winner: "a" | "b" | null;
  sixStreak: number;
  lastDice: number | null;
  lastEvent: {
    id: number;
    actor: "a" | "b";
    dice: number;
    from: number;
    intermediate: number;
    to: number;
    special: "ladder" | "snake" | "bounce" | "three_sixes" | "win" | null;
    bonusTurn: boolean;
    message: string;
  } | null;
  eventSeq: number;
}

export const LADDERS: Record<number, number> = {
  4: 14,
  9: 31,
  20: 38,
  28: 84,
  40: 59,
  51: 67,
  63: 81,
  71: 91,
};

export const SNAKES: Record<number, number> = {
  17: 7,
  54: 34,
  62: 19,
  64: 60,
  87: 24,
  93: 73,
  95: 75,
  99: 78,
};

/**
 * Convert square 1..100 to serpentine board grid coordinates (row 0 = top, row 9 = bottom).
 */
export function squareToGrid(sq: number): { row: number; col: number } {
  const clamped = Math.max(1, Math.min(100, sq));
  const zero = clamped - 1;
  const rowFromBottom = Math.floor(zero / 10);
  const posInRow = zero % 10;
  const col = rowFromBottom % 2 === 0 ? posInRow : 9 - posInRow;
  const row = 9 - rowFromBottom;
  return { row, col };
}

export function createInitialSnakesState(
  playerAId: string,
  playerBId: string,
): SnakesState {
  return {
    playerAId,
    playerBId,
    positions: { a: 0, b: 0 },
    turn: "a",
    winner: null,
    sixStreak: 0,
    lastDice: null,
    lastEvent: null,
    eventSeq: 0,
  };
}

export function getSnakesTurnUserId(state: SnakesState): string | null {
  if (state.winner) return null;
  return state.turn === "a" ? state.playerAId : state.playerBId;
}

export function getSnakesWinnerUserId(state: SnakesState): string | null {
  if (!state.winner) return null;
  return state.winner === "a" ? state.playerAId : state.playerBId;
}

export function applySnakesRoll(
  state: SnakesState,
  userId: string,
  dice: number,
): { ok: true; state: SnakesState } | { ok: false; error: string } {
  if (state.winner) return { ok: false, error: "Game is already over." };
  if (userId !== getSnakesTurnUserId(state)) {
    return { ok: false, error: "It is not your turn." };
  }
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) {
    return { ok: false, error: "Invalid dice value." };
  }

  const actor = state.turn;
  const opp: "a" | "b" = actor === "a" ? "b" : "a";
  const seq = state.eventSeq + 1;
  const from = state.positions[actor];
  const nextSix = dice === 6 ? state.sixStreak + 1 : 0;

  if (nextSix >= 3) {
    return {
      ok: true,
      state: {
        ...state,
        turn: opp,
        sixStreak: 0,
        lastDice: dice,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor,
          dice,
          from,
          intermediate: from,
          to: from,
          special: "three_sixes",
          bonusTurn: false,
          message: "Three 6s in a row — turn passes!",
        },
      },
    };
  }

  let intermediate = from + dice;
  let to = intermediate;
  let special: NonNullable<SnakesState["lastEvent"]>["special"] = null;
  let message = `Rolled ${dice} → moved to ${to}.`;

  if (intermediate > 100) {
    intermediate = from;
    to = from;
    special = "bounce";
    message = `Rolled ${dice} — need exact ${100 - from} to reach 100!`;
  } else if (to === 100) {
    special = "win";
    message = `Rolled ${dice} and landed right on 100! Victory!`;
    return {
      ok: true,
      state: {
        ...state,
        positions: { ...state.positions, [actor]: 100 },
        winner: actor,
        sixStreak: 0,
        lastDice: dice,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor,
          dice,
          from,
          intermediate: 100,
          to: 100,
          special: "win",
          bonusTurn: false,
          message,
        },
      },
    };
  } else if (LADDERS[to]) {
    to = LADDERS[to];
    special = "ladder";
    message = `Climbed a golden ladder! ${intermediate} → ${to}`;
  } else if (SNAKES[to]) {
    to = SNAKES[to];
    special = "snake";
    message = `Oh no, slipped down a snake! ${intermediate} → ${to}`;
  }

  const bonusTurn = dice === 6;
  if (bonusTurn && special !== "ladder" && special !== "snake") {
    message += " Bonus roll!";
  }

  return {
    ok: true,
    state: {
      ...state,
      positions: { ...state.positions, [actor]: to },
      turn: bonusTurn ? actor : opp,
      sixStreak: bonusTurn ? nextSix : 0,
      lastDice: dice,
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor,
        dice,
        from,
        intermediate,
        to,
        special,
        bonusTurn,
        message,
      },
    },
  };
}

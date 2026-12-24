/**
 * 2-Player Classic Ludo Engine (Rose vs Champagne Gold).
 * Symmetrical 15×15 cross board, 52 outer track squares, 5 home lane squares + center crown.
 * Player A (rose): starts at outer index 0, enters home lane after index 50.
 * Player B (gold): starts at outer index 26, enters home lane after index 24.
 * Token step encoding:
 *   -1       = in base (yard)
 *   0..50    = on outer track (global index = (startIndex + step) % 52)
 *   51..55   = in private home lane (5 squares leading to crown)
 *   56       = FINISHED (crowned at center!)
 */

export type LudoColor = "rose" | "gold";

export interface LudoState {
  playerAId: string; // rose
  playerBId: string; // gold
  turn: LudoColor;
  tokens: Record<LudoColor, [number, number, number, number]>;
  dice: number | null;
  phase: "roll" | "move" | "over";
  sixStreak: number;
  winner: LudoColor | null;
  lastEvent: {
    id: number;
    actor: LudoColor;
    kind: "roll" | "enter" | "move" | "capture" | "home" | "three_sixes" | "no_move" | "win";
    dice?: number;
    tokenIdx?: number;
    fromStep?: number;
    toStep?: number;
    message: string;
    bonusTurn?: boolean;
  } | null;
  eventSeq: number;
}

// 52-square clockwise outer ring coordinates (row, col) on a 15×15 grid
export const LUDO_OUTER_PATH: readonly [number, number][] = [
  // Rose start arm (bottom-left going up left side of top? Standard Ludo: start at (6,1) going right)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];

// Private 5-square home stretch coordinates for each color (leading toward center [7,7])
export const LUDO_HOME_LANES: Record<LudoColor, readonly [number, number][]> = {
  rose: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  gold: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
};

// Base yard token positions (row, col)
export const LUDO_BASES: Record<LudoColor, readonly [number, number][]> = {
  rose: [[1.7, 1.7], [1.7, 3.8], [3.8, 1.7], [3.8, 3.8]],
  gold: [[10.7, 10.7], [10.7, 12.8], [12.8, 10.7], [12.8, 12.8]],
};

export const LUDO_START_INDEX: Record<LudoColor, number> = {
  rose: 0,
  gold: 26,
};

// Classic 8 star safe squares (global indices on LUDO_OUTER_PATH)
export const LUDO_SAFE_INDICES = new Set<number>([
  0, 8, 13, 21, 26, 34, 39, 47,
]);

export function createInitialLudoState(
  playerAId: string,
  playerBId: string,
): LudoState {
  return {
    playerAId,
    playerBId,
    turn: "rose",
    tokens: {
      rose: [-1, -1, -1, -1],
      gold: [-1, -1, -1, -1],
    },
    dice: null,
    phase: "roll",
    sixStreak: 0,
    winner: null,
    lastEvent: null,
    eventSeq: 0,
  };
}

export function getLudoTurnUserId(state: LudoState): string | null {
  if (state.phase === "over" || state.winner) return null;
  return state.turn === "rose" ? state.playerAId : state.playerBId;
}

export function getLudoWinnerUserId(state: LudoState): string | null {
  if (!state.winner) return null;
  return state.winner === "rose" ? state.playerAId : state.playerBId;
}

export function getTokenGlobalIndex(color: LudoColor, step: number): number | null {
  if (step < 0 || step > 50) return null;
  return (LUDO_START_INDEX[color] + step) % 52;
}

export function getTokenCoord(
  color: LudoColor,
  tokenIdx: number,
  step: number,
): [number, number] {
  if (step === -1) return LUDO_BASES[color][tokenIdx];
  if (step <= 50) {
    return LUDO_OUTER_PATH[(LUDO_START_INDEX[color] + step) % 52];
  }
  if (step <= 55) {
    return LUDO_HOME_LANES[color][step - 51];
  }
  // Crowned inside center (slight offset per token so all 4 are visible)
  const offsets: [number, number][] =
    color === "rose"
      ? [[6.7, 6.4], [7.3, 6.4], [6.7, 6.85], [7.3, 6.85]]
      : [[6.7, 7.6], [7.3, 7.6], [6.7, 7.15], [7.3, 7.15]];
  return offsets[tokenIdx];
}

export function getMovableTokenIndices(
  state: LudoState,
  color: LudoColor,
  dice: number,
): number[] {
  const result: number[] = [];
  const arr = state.tokens[color];
  for (let i = 0; i < 4; i++) {
    const step = arr[i];
    if (step === 56) continue; // already finished
    if (step === -1) {
      if (dice === 6) result.push(i);
    } else if (step + dice <= 56) {
      result.push(i);
    }
  }
  return result;
}

function colorLabel(c: LudoColor): string {
  return c === "rose" ? "Rose" : "Champagne";
}

function oppColor(c: LudoColor): LudoColor {
  return c === "rose" ? "gold" : "rose";
}

export function applyLudoRoll(
  state: LudoState,
  userId: string,
  diceValue: number,
): { ok: true; state: LudoState } | { ok: false; error: string } {
  if (state.phase === "over") return { ok: false, error: "Game is already over." };
  if (state.phase !== "roll") return { ok: false, error: "Move a token first." };
  if (userId !== getLudoTurnUserId(state)) return { ok: false, error: "It is not your turn." };
  if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
    return { ok: false, error: "Invalid dice value." };
  }

  const color = state.turn;
  const seq = state.eventSeq + 1;
  const nextSix = diceValue === 6 ? state.sixStreak + 1 : 0;

  // Classic 3 consecutive 6s forfeit
  if (nextSix >= 3) {
    return {
      ok: true,
      state: {
        ...state,
        dice: diceValue,
        turn: oppColor(color),
        phase: "roll",
        sixStreak: 0,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor: color,
          kind: "three_sixes",
          dice: diceValue,
          message: `${colorLabel(color)} rolled three 6s — turn forfeited!`,
        },
      },
    };
  }

  const movable = getMovableTokenIndices(state, color, diceValue);
  if (movable.length === 0) {
    const bonus = diceValue === 6;
    return {
      ok: true,
      state: {
        ...state,
        dice: diceValue,
        turn: bonus ? color : oppColor(color),
        phase: "roll",
        sixStreak: bonus ? nextSix : 0,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor: color,
          kind: "no_move",
          dice: diceValue,
          bonusTurn: bonus,
          message: bonus
            ? `Rolled ${diceValue} — no moves, roll again!`
            : `Rolled ${diceValue} — no legal moves.`,
        },
      },
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      dice: diceValue,
      phase: "move",
      sixStreak: nextSix,
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: color,
        kind: "roll",
        dice: diceValue,
        message: `${colorLabel(color)} rolled a ${diceValue}. Choose a token!`,
      },
    },
  };
}

export function applyLudoMove(
  state: LudoState,
  userId: string,
  tokenIdx: number,
): { ok: true; state: LudoState } | { ok: false; error: string } {
  if (state.phase === "over") return { ok: false, error: "Game is already over." };
  if (state.phase !== "move" || state.dice === null) {
    return { ok: false, error: "Roll the dice first." };
  }
  if (userId !== getLudoTurnUserId(state)) return { ok: false, error: "It is not your turn." };
  if (!Number.isInteger(tokenIdx) || tokenIdx < 0 || tokenIdx > 3) {
    return { ok: false, error: "Invalid token index." };
  }

  const color = state.turn;
  const dice = state.dice;
  const movable = getMovableTokenIndices(state, color, dice);
  if (!movable.includes(tokenIdx)) {
    return { ok: false, error: "That token cannot move with this roll." };
  }

  const tokens: Record<LudoColor, [number, number, number, number]> = {
    rose: [...state.tokens.rose] as [number, number, number, number],
    gold: [...state.tokens.gold] as [number, number, number, number],
  };
  const fromStep = tokens[color][tokenIdx];
  const toStep = fromStep === -1 ? 0 : fromStep + dice;
  tokens[color][tokenIdx] = toStep;

  const seq = state.eventSeq + 1;
  let captured = false;
  let reachedHome = false;
  let kind: NonNullable<LudoState["lastEvent"]>["kind"] = fromStep === -1 ? "enter" : "move";
  let message =
    fromStep === -1
      ? `${colorLabel(color)} entered a token onto the board!`
      : `${colorLabel(color)} moved forward ${dice}.`;

  // Check capture on outer track
  const globalIdx = getTokenGlobalIndex(color, toStep);
  if (globalIdx !== null && !LUDO_SAFE_INDICES.has(globalIdx)) {
    const opp = oppColor(color);
    for (let i = 0; i < 4; i++) {
      const oppStep = tokens[opp][i];
      const oppGlobal = getTokenGlobalIndex(opp, oppStep);
      if (oppGlobal === globalIdx) {
        tokens[opp][i] = -1;
        captured = true;
      }
    }
    if (captured) {
      kind = "capture";
      message = `${colorLabel(color)} captured a ${colorLabel(opp)} token! Bonus roll!`;
    }
  }

  if (toStep === 56) {
    reachedHome = true;
    kind = "home";
    message = `${colorLabel(color)} brought a token home! Bonus roll!`;
  }

  const allHome = tokens[color].every((s) => s === 56);
  if (allHome) {
    return {
      ok: true,
      state: {
        ...state,
        tokens,
        dice: null,
        phase: "over",
        winner: color,
        sixStreak: 0,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor: color,
          kind: "win",
          dice,
          tokenIdx,
          fromStep,
          toStep,
          message: `${colorLabel(color)} crowned all 4 tokens and wins!`,
        },
      },
    };
  }

  const bonusTurn = dice === 6 || captured || reachedHome;
  const nextTurn = bonusTurn ? color : oppColor(color);

  return {
    ok: true,
    state: {
      ...state,
      tokens,
      dice: null,
      turn: nextTurn,
      phase: "roll",
      sixStreak: bonusTurn ? state.sixStreak : 0,
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: color,
        kind,
        dice,
        tokenIdx,
        fromStep,
        toStep,
        bonusTurn,
        message:
          bonusTurn && kind === "move"
            ? `${colorLabel(color)} rolled a 6 — roll again!`
            : message,
      },
    },
  };
}

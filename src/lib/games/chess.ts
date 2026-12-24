/**
 * Complete, tournament-legal Chess Engine (zero external dependencies).
 * Supports: all piece rules, castling, en passant, promotion, check, checkmate,
 * stalemate, 50-move rule, threefold repetition, insufficient material, draw offers & resign.
 */

export type ChessColor = "w" | "b";
export type ChessPieceType = "p" | "n" | "b" | "r" | "q" | "k";

export interface ChessPiece {
  color: ChessColor;
  type: ChessPieceType;
}

export interface ChessSquare {
  r: number; // 0 = rank 8 (Black back rank), 7 = rank 1 (White back rank)
  c: number; // 0 = file a, 7 = file h
}

export interface ChessCastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessMoveRecord {
  from: string; // e.g. "e2"
  to: string; // e.g. "e4"
  san: string; // e.g. "e4", "Nf3", "O-O", "exd5", "e8=Q+"
  color: ChessColor;
  piece: ChessPieceType;
  captured?: ChessPieceType;
  promotion?: ChessPieceType;
  isCastle?: "k" | "q";
  isEnPassant?: boolean;
}

/** Official 5+0 Blitz time control (5 minutes per player, in ms). */
export const CHESS_INITIAL_TIME_MS = 5 * 60 * 1000;

export interface ChessState {
  board: (ChessPiece | null)[][];
  turn: ChessColor;
  castling: ChessCastlingRights;
  enPassant: string | null; // target square like "e3"
  halfMoveClock: number;
  fullMoveNumber: number;
  whiteUserId: string;
  blackUserId: string;
  history: ChessMoveRecord[];
  capturedByWhite: ChessPieceType[];
  capturedByBlack: ChessPieceType[];
  positionCounts: Record<string, number>;
  inCheck: boolean;
  result:
    | null
    | "white_wins"
    | "black_wins"
    | "draw_stalemate"
    | "draw_repetition"
    | "draw_fifty_move"
    | "draw_insufficient"
    | "draw_timeout_insufficient"
    | "draw_agreement";
  drawOfferBy: string | null;
  lastMove: { from: string; to: string } | null;
  resignedBy: string | null;
  timeControlMs?: number;
  whiteTimeMs?: number;
  blackTimeMs?: number;
  clockStartedAt?: number | null; // epoch ms when the active player's clock began ticking
  timeoutBy?: ChessColor | null;
}

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
export const PIECE_VALUES: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function sqToCoord(sq: string): ChessSquare | null {
  if (!/^[a-h][1-8]$/.test(sq)) return null;
  const c = sq.charCodeAt(0) - 97;
  const rank = parseInt(sq[1], 10);
  return { r: 8 - rank, c };
}

export function coordToSq(r: number, c: number): string {
  return `${FILES[c]}${8 - r}`;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function cloneBoard(board: (ChessPiece | null)[][]): (ChessPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function positionKey(
  board: (ChessPiece | null)[][],
  turn: ChessColor,
  castling: ChessCastlingRights,
  enPassant: string | null,
): string {
  const rows = board
    .map((row) =>
      row.map((p) => (p ? `${p.color}${p.type}` : "..")).join(""),
    )
    .join("/");
  const c = `${castling.wK ? "K" : ""}${castling.wQ ? "Q" : ""}${castling.bK ? "k" : ""}${castling.bQ ? "q" : ""}`;
  return `${rows}|${turn}|${c || "-"}|${enPassant || "-"}`;
}

export function createInitialChessState(
  whiteUserId: string,
  blackUserId: string,
): ChessState {
  const back: ChessPieceType[] = ["r", "n", "b", "q", "k", "b", "n", "r"];
  const board: (ChessPiece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  );
  for (let c = 0; c < 8; c++) {
    board[0][c] = { color: "b", type: back[c] };
    board[1][c] = { color: "b", type: "p" };
    board[6][c] = { color: "w", type: "p" };
    board[7][c] = { color: "w", type: back[c] };
  }
  const castling: ChessCastlingRights = { wK: true, wQ: true, bK: true, bQ: true };
  const key = positionKey(board, "w", castling, null);
  return {
    board,
    turn: "w",
    castling,
    enPassant: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    whiteUserId,
    blackUserId,
    history: [],
    capturedByWhite: [],
    capturedByBlack: [],
    positionCounts: { [key]: 1 },
    inCheck: false,
    result: null,
    drawOfferBy: null,
    lastMove: null,
    resignedBy: null,
    timeControlMs: CHESS_INITIAL_TIME_MS,
    whiteTimeMs: CHESS_INITIAL_TIME_MS,
    blackTimeMs: CHESS_INITIAL_TIME_MS,
    clockStartedAt: null,
    timeoutBy: null,
  };
}

/**
 * Compute live remaining clock times (ms) for both players, taking elapsed time
 * on the active turn into account. Backwards-compatible with older sessions.
 */
export function getChessClocks(
  state: ChessState,
  nowMs: number = Date.now(),
): {
  whiteTimeMs: number;
  blackTimeMs: number;
  timeControlMs: number;
  clockRunning: boolean;
} {
  const timeControlMs = state.timeControlMs ?? CHESS_INITIAL_TIME_MS;
  let whiteTimeMs = state.whiteTimeMs ?? timeControlMs;
  let blackTimeMs = state.blackTimeMs ?? timeControlMs;
  const clockRunning = !state.result && state.clockStartedAt != null;

  if (clockRunning && state.clockStartedAt != null) {
    const elapsed = Math.max(0, nowMs - state.clockStartedAt);
    if (state.turn === "w") whiteTimeMs = Math.max(0, whiteTimeMs - elapsed);
    else blackTimeMs = Math.max(0, blackTimeMs - elapsed);
  }

  return { whiteTimeMs, blackTimeMs, timeControlMs, clockRunning };
}

/**
 * Check whether `color` possesses sufficient material to deliver checkmate
 * under FIDE timeout rules (e.g., lone K, K+N, K+B cannot win on time).
 */
export function hasSufficientMatingMaterial(
  board: (ChessPiece | null)[][],
  color: ChessColor,
): boolean {
  let bishops = 0;
  let knights = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== color || p.type === "k") continue;
      if (p.type === "p" || p.type === "r" || p.type === "q") return true;
      if (p.type === "b") bishops++;
      if (p.type === "n") knights++;
    }
  }
  if (bishops >= 2) return true;
  if (bishops >= 1 && knights >= 1) return true;
  if (knights >= 2) return true;
  return false;
}

/**
 * Resolve a flag-fall (timeout) at `nowMs`.
 * Returns updated state if the active player's clock actually expired, else null.
 */
export function applyChessTimeout(
  state: ChessState,
  nowMs: number = Date.now(),
): ChessState | null {
  if (state.result || state.clockStartedAt == null) return null;
  const clocks = getChessClocks(state, nowMs);
  const flaggedColor: ChessColor = state.turn;
  const remaining = flaggedColor === "w" ? clocks.whiteTimeMs : clocks.blackTimeMs;
  if (remaining > 0) return null;

  const opponent: ChessColor = flaggedColor === "w" ? "b" : "w";
  const opponentCanMate = hasSufficientMatingMaterial(state.board, opponent);

  return {
    ...state,
    whiteTimeMs: clocks.whiteTimeMs,
    blackTimeMs: clocks.blackTimeMs,
    clockStartedAt: null,
    drawOfferBy: null,
    timeoutBy: flaggedColor,
    result: opponentCanMate
      ? opponent === "w"
        ? "white_wins"
        : "black_wins"
      : "draw_timeout_insufficient",
  };
}

function findKing(
  board: (ChessPiece | null)[][],
  color: ChessColor,
): ChessSquare | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === "k") return { r, c };
    }
  }
  return null;
}

export function isSquareAttacked(
  board: (ChessPiece | null)[][],
  targetR: number,
  targetC: number,
  byColor: ChessColor,
): boolean {
  // Pawns
  const pawnRow = byColor === "w" ? targetR + 1 : targetR - 1;
  if (inBounds(pawnRow, targetC - 1)) {
    const p = board[pawnRow][targetC - 1];
    if (p && p.color === byColor && p.type === "p") return true;
  }
  if (inBounds(pawnRow, targetC + 1)) {
    const p = board[pawnRow][targetC + 1];
    if (p && p.color === byColor && p.type === "p") return true;
  }

  // Knights
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const r = targetR + dr;
    const c = targetC + dc;
    if (inBounds(r, c)) {
      const p = board[r][c];
      if (p && p.color === byColor && p.type === "n") return true;
    }
  }

  // King
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = targetR + dr;
      const c = targetC + dc;
      if (inBounds(r, c)) {
        const p = board[r][c];
        if (p && p.color === byColor && p.type === "k") return true;
      }
    }
  }

  // Sliding orthogonals (rook / queen)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Sliding diagonals (bishop / queen)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isColorInCheck(
  board: (ChessPiece | null)[][],
  color: ChessColor,
): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  const opp: ChessColor = color === "w" ? "b" : "w";
  return isSquareAttacked(board, king.r, king.c, opp);
}

interface CandidateMove {
  from: ChessSquare;
  to: ChessSquare;
  promotion?: ChessPieceType;
  isCastle?: "k" | "q";
  isEnPassant?: boolean;
}

function generatePseudoLegalMoves(
  state: ChessState,
  color: ChessColor,
): CandidateMove[] {
  const moves: CandidateMove[] = [];
  const { board, castling, enPassant } = state;
  const opp: ChessColor = color === "w" ? "b" : "w";
  const epCoord = enPassant ? sqToCoord(enPassant) : null;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== color) continue;

      if (p.type === "p") {
        const dir = color === "w" ? -1 : 1;
        const startRow = color === "w" ? 6 : 1;
        const promoRow = color === "w" ? 0 : 7;

        const addPawnMove = (nr: number, nc: number, isEP = false) => {
          if (nr === promoRow) {
            for (const promo of ["q", "r", "b", "n"] as ChessPieceType[]) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc }, promotion: promo });
            }
          } else {
            moves.push({ from: { r, c }, to: { r: nr, c: nc }, isEnPassant: isEP || undefined });
          }
        };

        // 1 forward
        const f1 = r + dir;
        if (inBounds(f1, c) && !board[f1][c]) {
          addPawnMove(f1, c);
          // 2 forward from start
          const f2 = r + 2 * dir;
          if (r === startRow && !board[f2][c]) {
            moves.push({ from: { r, c }, to: { r: f2, c } });
          }
        }

        // Captures & en passant
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(f1, nc)) continue;
          const target = board[f1][nc];
          if (target && target.color === opp) {
            addPawnMove(f1, nc);
          } else if (epCoord && epCoord.r === f1 && epCoord.c === nc) {
            addPawnMove(f1, nc, true);
          }
        }
      } else if (p.type === "n") {
        const offsets = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const t = board[nr][nc];
          if (!t || t.color === opp) {
            moves.push({ from: { r, c }, to: { r: nr, c: nc } });
          }
        }
      } else if (p.type === "b" || p.type === "r" || p.type === "q") {
        const dirs: number[][] = [];
        if (p.type === "b" || p.type === "q") {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (p.type === "r" || p.type === "q") {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const t = board[nr][nc];
            if (!t) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc } });
            } else {
              if (t.color === opp) {
                moves.push({ from: { r, c }, to: { r: nr, c: nc } });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (p.type === "k") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const t = board[nr][nc];
            if (!t || t.color === opp) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc } });
            }
          }
        }
        // Castling
        const homeRow = color === "w" ? 7 : 0;
        if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, opp)) {
          const canK = color === "w" ? castling.wK : castling.bK;
          const canQ = color === "w" ? castling.wQ : castling.bQ;
          if (
            canK &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            board[homeRow][7]?.type === "r" &&
            board[homeRow][7]?.color === color &&
            !isSquareAttacked(board, homeRow, 5, opp) &&
            !isSquareAttacked(board, homeRow, 6, opp)
          ) {
            moves.push({ from: { r, c }, to: { r: homeRow, c: 6 }, isCastle: "k" });
          }
          if (
            canQ &&
            !board[homeRow][3] &&
            !board[homeRow][2] &&
            !board[homeRow][1] &&
            board[homeRow][0]?.type === "r" &&
            board[homeRow][0]?.color === color &&
            !isSquareAttacked(board, homeRow, 3, opp) &&
            !isSquareAttacked(board, homeRow, 2, opp)
          ) {
            moves.push({ from: { r, c }, to: { r: homeRow, c: 2 }, isCastle: "q" });
          }
        }
      }
    }
  }

  return moves;
}

function applyCandidateToBoard(
  board: (ChessPiece | null)[][],
  move: CandidateMove,
): { board: (ChessPiece | null)[][]; captured: ChessPieceType | undefined } {
  const next = cloneBoard(board);
  const piece = next[move.from.r][move.from.c]!;
  let captured = next[move.to.r][move.to.c]?.type;

  next[move.from.r][move.from.c] = null;

  if (move.isEnPassant) {
    const capRow = piece.color === "w" ? move.to.r + 1 : move.to.r - 1;
    captured = next[capRow][move.to.c]?.type;
    next[capRow][move.to.c] = null;
  }

  if (move.isCastle === "k") {
    const row = move.from.r;
    next[row][5] = next[row][7];
    next[row][7] = null;
  } else if (move.isCastle === "q") {
    const row = move.from.r;
    next[row][3] = next[row][0];
    next[row][0] = null;
  }

  next[move.to.r][move.to.c] = move.promotion
    ? { color: piece.color, type: move.promotion }
    : piece;

  return { board: next, captured };
}

export function getLegalMovesForSquare(
  state: ChessState,
  fromSq: string,
): CandidateMove[] {
  if (state.result) return [];
  const from = sqToCoord(fromSq);
  if (!from) return [];
  const piece = state.board[from.r][from.c];
  if (!piece || piece.color !== state.turn) return [];

  return generatePseudoLegalMoves(state, state.turn).filter((m) => {
    if (m.from.r !== from.r || m.from.c !== from.c) return false;
    const { board: next } = applyCandidateToBoard(state.board, m);
    return !isColorInCheck(next, state.turn);
  });
}

export function getAllLegalMoves(
  state: ChessState,
  color: ChessColor,
): CandidateMove[] {
  return generatePseudoLegalMoves(state, color).filter((m) => {
    const { board: next } = applyCandidateToBoard(state.board, m);
    return !isColorInCheck(next, color);
  });
}

function isInsufficientMaterial(board: (ChessPiece | null)[][]): boolean {
  const pieces: Array<{ color: ChessColor; type: ChessPieceType; r: number; c: number }> = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== "k") pieces.push({ ...p, r, c });
    }
  }
  if (pieces.length === 0) return true; // K vs K
  if (pieces.length === 1 && (pieces[0].type === "n" || pieces[0].type === "b")) return true;
  // All remaining non-king pieces are bishops on the same color square (FIDE dead position)
  if (
    pieces.length >= 2 &&
    pieces.every(
      (p) =>
        p.type === "b" &&
        (p.r + p.c) % 2 === (pieces[0].r + pieces[0].c) % 2,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Per FIDE Article 9.2.3.1, an en passant target only differentiates positions
 * for threefold repetition when the side to move has a LEGAL en passant capture.
 */
function hasLegalEnPassantCapture(
  board: (ChessPiece | null)[][],
  color: ChessColor,
  enPassant: string | null,
): boolean {
  if (!enPassant) return false;
  const ep = sqToCoord(enPassant);
  if (!ep) return false;
  const fromRow = color === "w" ? ep.r + 1 : ep.r - 1;
  for (const dc of [-1, 1]) {
    const fc = ep.c + dc;
    if (!inBounds(fromRow, fc)) continue;
    const p = board[fromRow][fc];
    if (p && p.color === color && p.type === "p") {
      const { board: next } = applyCandidateToBoard(board, {
        from: { r: fromRow, c: fc },
        to: ep,
        isEnPassant: true,
      });
      if (!isColorInCheck(next, color)) return true;
    }
  }
  return false;
}

export function applyChessMove(
  state: ChessState,
  userId: string,
  fromSq: string,
  toSq: string,
  promotion?: ChessPieceType,
  nowMs: number = Date.now(),
): { ok: true; state: ChessState; record: ChessMoveRecord } | { ok: false; error: string } {
  if (state.result) return { ok: false, error: "Game is already over." };
  const expectedUser = state.turn === "w" ? state.whiteUserId : state.blackUserId;
  if (userId !== expectedUser) return { ok: false, error: "It is not your turn." };

  // Check if moving player's clock has expired before executing the move
  const timedOut = applyChessTimeout(state, nowMs);
  if (timedOut) {
    return { ok: false, error: "Your time ran out!" };
  }

  const legal = getLegalMovesForSquare(state, fromSq);
  const to = sqToCoord(toSq);
  if (!to) return { ok: false, error: "Invalid destination square." };

  const matches = legal.filter((m) => m.to.r === to.r && m.to.c === to.c);
  if (matches.length === 0) return { ok: false, error: "Illegal move." };

  let chosen = matches[0];
  if (matches.some((m) => m.promotion)) {
    const want = promotion && ["q", "r", "b", "n"].includes(promotion) ? promotion : "q";
    chosen = matches.find((m) => m.promotion === want) ?? matches[0];
  }

  const piece = state.board[chosen.from.r][chosen.from.c]!;
  const { board: nextBoard, captured } = applyCandidateToBoard(state.board, chosen);

  // Update clocks: clocks start ticking after White's first move (official chess convention)
  const clocks = getChessClocks(state, nowMs);
  const nextWhiteTimeMs = clocks.whiteTimeMs;
  const nextBlackTimeMs = clocks.blackTimeMs;

  // Update castling rights
  const castling: ChessCastlingRights = { ...state.castling };
  if (piece.type === "k") {
    if (piece.color === "w") {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  }
  if (piece.type === "r") {
    if (chosen.from.r === 7 && chosen.from.c === 0) castling.wQ = false;
    if (chosen.from.r === 7 && chosen.from.c === 7) castling.wK = false;
    if (chosen.from.r === 0 && chosen.from.c === 0) castling.bQ = false;
    if (chosen.from.r === 0 && chosen.from.c === 7) castling.bK = false;
  }
  // Captured rook on home corner
  if (chosen.to.r === 7 && chosen.to.c === 0) castling.wQ = false;
  if (chosen.to.r === 7 && chosen.to.c === 7) castling.wK = false;
  if (chosen.to.r === 0 && chosen.to.c === 0) castling.bQ = false;
  if (chosen.to.r === 0 && chosen.to.c === 7) castling.bK = false;

  // En passant target
  let enPassant: string | null = null;
  if (piece.type === "p" && Math.abs(chosen.to.r - chosen.from.r) === 2) {
    enPassant = coordToSq((chosen.from.r + chosen.to.r) / 2, chosen.from.c);
  }

  const nextTurn: ChessColor = state.turn === "w" ? "b" : "w";
  const nextClock = piece.type === "p" || captured ? 0 : state.halfMoveClock + 1;
  const nextFullMove = state.turn === "b" ? state.fullMoveNumber + 1 : state.fullMoveNumber;

  const repEnPassant = hasLegalEnPassantCapture(nextBoard, nextTurn, enPassant)
    ? enPassant
    : null;
  const key = positionKey(nextBoard, nextTurn, castling, repEnPassant);
  const positionCounts = { ...state.positionCounts, [key]: (state.positionCounts[key] ?? 0) + 1 };

  const inCheck = isColorInCheck(nextBoard, nextTurn);
  const capturedByWhite = captured && state.turn === "w"
    ? [...state.capturedByWhite, captured]
    : [...state.capturedByWhite];
  const capturedByBlack = captured && state.turn === "b"
    ? [...state.capturedByBlack, captured]
    : [...state.capturedByBlack];

  // Build temp state to compute legal replies & game outcome
  const nextState: ChessState = {
    board: nextBoard,
    turn: nextTurn,
    castling,
    enPassant,
    halfMoveClock: nextClock,
    fullMoveNumber: nextFullMove,
    whiteUserId: state.whiteUserId,
    blackUserId: state.blackUserId,
    history: state.history,
    capturedByWhite,
    capturedByBlack,
    positionCounts,
    inCheck,
    result: null,
    drawOfferBy: null,
    lastMove: { from: fromSq, to: toSq },
    resignedBy: null,
    timeControlMs: clocks.timeControlMs,
    whiteTimeMs: nextWhiteTimeMs,
    blackTimeMs: nextBlackTimeMs,
    clockStartedAt: nowMs,
    timeoutBy: null,
  };

  const oppLegal = getAllLegalMoves(nextState, nextTurn);
  let suffix = "";
  if (oppLegal.length === 0) {
    if (inCheck) {
      nextState.result = state.turn === "w" ? "white_wins" : "black_wins";
      suffix = "#";
    } else {
      nextState.result = "draw_stalemate";
    }
  } else {
    if (inCheck) suffix = "+";
    if (positionCounts[key] >= 3) nextState.result = "draw_repetition";
    else if (nextClock >= 100) nextState.result = "draw_fifty_move";
    else if (isInsufficientMaterial(nextBoard)) nextState.result = "draw_insufficient";
  }

  if (nextState.result) {
    nextState.clockStartedAt = null;
  }

  // SAN string with official disambiguation for non-pawn pieces
  let san = "";
  if (chosen.isCastle === "k") san = `O-O${suffix}`;
  else if (chosen.isCastle === "q") san = `O-O-O${suffix}`;
  else {
    const pLetter = piece.type === "p" ? "" : piece.type.toUpperCase();
    let disambig = "";
    if (piece.type !== "p" && piece.type !== "k") {
      const others = getAllLegalMoves(state, state.turn).filter(
        (m) =>
          m.to.r === chosen.to.r &&
          m.to.c === chosen.to.c &&
          (m.from.r !== chosen.from.r || m.from.c !== chosen.from.c) &&
          state.board[m.from.r][m.from.c]?.type === piece.type,
      );
      if (others.length > 0) {
        const sameFile = others.some((m) => m.from.c === chosen.from.c);
        const sameRank = others.some((m) => m.from.r === chosen.from.r);
        if (!sameFile) disambig = FILES[chosen.from.c];
        else if (!sameRank) disambig = String(8 - chosen.from.r);
        else disambig = fromSq;
      }
    }
    const captureMark = captured ? "x" : "";
    const pawnFile = piece.type === "p" && captured ? FILES[chosen.from.c] : "";
    const promoPart = chosen.promotion ? `=${chosen.promotion.toUpperCase()}` : "";
    san = `${pLetter}${pawnFile}${disambig}${captureMark}${toSq}${promoPart}${suffix}`;
  }

  const record: ChessMoveRecord = {
    from: fromSq,
    to: toSq,
    san,
    color: state.turn,
    piece: piece.type,
    captured,
    promotion: chosen.promotion,
    isCastle: chosen.isCastle,
    isEnPassant: chosen.isEnPassant,
  };

  nextState.history = [...state.history, record];
  return { ok: true, state: nextState, record };
}

export function getChessWinnerUserId(state: ChessState): string | null {
  if (state.result === "white_wins") return state.whiteUserId;
  if (state.result === "black_wins") return state.blackUserId;
  return null;
}

export function getChessTurnUserId(state: ChessState): string | null {
  if (state.result) return null;
  return state.turn === "w" ? state.whiteUserId : state.blackUserId;
}

export function getMaterialDiff(state: ChessState): { white: number; black: number } {
  const wSum = state.capturedByWhite.reduce((s, p) => s + PIECE_VALUES[p], 0);
  const bSum = state.capturedByBlack.reduce((s, p) => s + PIECE_VALUES[p], 0);
  return { white: Math.max(0, wSum - bSum), black: Math.max(0, bSum - wSum) };
}

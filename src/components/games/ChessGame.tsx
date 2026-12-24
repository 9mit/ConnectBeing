"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpDown, Clock, Flag, Handshake, Crown, AlertCircle } from "lucide-react";

import { clientAction } from "@/lib/client-action";
import {
  getOrCreateGameSessionAction,
  submitGameMoveAction,
} from "@/actions/games";
import {
  applyChessMove,
  coordToSq,
  FILES,
  getChessClocks,
  getLegalMovesForSquare,
  getMaterialDiff,
  sqToCoord,
  type ChessColor,
  type ChessPieceType,
  type ChessState,
} from "@/lib/games/chess";
import type { GameSessionDTO } from "@/lib/games/types";
import { gameSound } from "@/lib/games/sound";
import { useGameRealtime } from "./useGameRealtime";
import { GameShellHeader } from "./GameShellHeader";
import { ChessPieceSvg } from "./ChessPieces";

interface ChessGameProps {
  coupleId: string;
  userId: string;
  partnerName: string;
  initialSession: GameSessionDTO;
}

function getResultLabel(state: ChessState, myColor: ChessColor, partnerName: string): string {
  switch (state.result) {
    case "white_wins":
      return myColor === "w" ? "Victory! You win as White." : `${partnerName} wins as White.`;
    case "black_wins":
      return myColor === "b" ? "Victory! You win as Black." : `${partnerName} wins as Black.`;
    case "draw_stalemate":
      return "Draw by stalemate.";
    case "draw_repetition":
      return "Draw by threefold repetition.";
    case "draw_fifty_move":
      return "Draw by 50-move rule.";
    case "draw_insufficient":
      return "Draw by insufficient material.";
    case "draw_timeout_insufficient":
      return "Draw — timeout vs insufficient material.";
    case "draw_agreement":
      return "Draw by mutual agreement.";
    default:
      return "";
  }
}

function formatChessClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (clamped < 20_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function ChessClockPill({
  ms,
  active,
  running,
}: {
  ms: number;
  active: boolean;
  running: boolean;
}) {
  const isCritical = running && active && ms <= 10_000;
  const isLow = running && active && ms <= 30_000;

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-sm sm:text-base font-semibold tabular-nums border transition-all shrink-0 ${
        isCritical
          ? "bg-rose-500/20 border-rose-400/60 text-rose-200 animate-pulse shadow-[0_0_14px_rgba(244,63,94,0.3)]"
          : isLow
            ? "bg-amber-500/20 border-amber-400/50 text-amber-100"
            : active && running
              ? "bg-[#f7f3ea] border-[#e6c594]/60 text-[#141210] shadow-[0_0_14px_rgba(230,197,148,0.22)]"
              : active
                ? "bg-white/[0.08] border-amber-300/30 text-[#f7f6f2]"
                : "bg-black/40 border-white/[0.08] text-zinc-400"
      }`}
      aria-label={`Clock ${formatChessClock(ms)}`}
    >
      <Clock className="w-3.5 h-3.5 opacity-80" />
      <span>{formatChessClock(ms)}</span>
    </div>
  );
}

type LegalTargetInfo = {
  isCapture: boolean;
  isPromotion: boolean;
  isCastle: boolean;
};

export function ChessGame({
  coupleId,
  userId,
  partnerName,
  initialSession,
}: ChessGameProps) {
  const [session, setSession] = useState<GameSessionDTO>(initialSession);
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string } | null>(null);
  const [flippedOverride, setFlippedOverride] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const timeoutClaimRef = useRef<string | null>(null);
  const moveListEndRef = useRef<HTMLDivElement>(null);

  const state = session.state as unknown as ChessState;
  const myColor: ChessColor = state.whiteUserId === userId ? "w" : "b";
  const isMyTurn = !state.result && state.turn === myColor;
  const isFlipped = flippedOverride ?? myColor === "b";

  const clocks = getChessClocks(state, nowMs);
  const myTimeMs = myColor === "w" ? clocks.whiteTimeMs : clocks.blackTimeMs;
  const oppTimeMs = myColor === "w" ? clocks.blackTimeMs : clocks.whiteTimeMs;

  // Tick official chess clock smoothly every 100ms while a move clock is active
  useEffect(() => {
    if (!clocks.clockRunning) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => clearInterval(timer);
  }, [clocks.clockRunning, state.clockStartedAt, state.turn, session.id]);

  // Auto-scroll Move Chronicle to the latest move
  useEffect(() => {
    if (state.history.length > 0) {
      moveListEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [state.history.length]);

  const handleRemote = useCallback((remote: GameSessionDTO) => {
    setSession((prev) => {
      if (remote.id === prev.id && remote.version <= prev.version) return prev;
      const rs = remote.state as unknown as ChessState;
      const prevHist = (prev.state as unknown as ChessState).history?.length ?? 0;
      if ((rs.history?.length ?? 0) > prevHist) {
        const last = rs.history[rs.history.length - 1];
        if (rs.result) gameSound.win();
        else if (rs.inCheck) gameSound.check();
        else if (last?.captured) gameSound.capture();
        else gameSound.move();
      }
      return remote;
    });
    setSelectedSq(null);
    setPendingPromo(null);
  }, []);

  const {
    partnerPresent,
    channelReady,
    reactions,
    broadcastMove,
    broadcastNewGame,
    sendReaction,
  } = useGameRealtime({
    coupleId,
    userId,
    gameType: "chess",
    session,
    onRemoteSession: handleRemote,
  });

  const legalTargets = useMemo(() => {
    const map = new Map<string, LegalTargetInfo>();
    if (!selectedSq || state.result) return map;
    const coord = sqToCoord(selectedSq);
    if (!coord) return map;
    const piece = state.board[coord.r][coord.c];
    if (!piece) return map;

    // On your turn show exact legal moves for your piece; when waiting, allow
    // previewing legal moves for your own piece as if it were your turn (like Chess.com).
    const previewState: ChessState =
      piece.color === state.turn ? state : { ...state, turn: piece.color };
    const moves = getLegalMovesForSquare(previewState, selectedSq);
    for (const m of moves) {
      const key = coordToSq(m.to.r, m.to.c);
      const targetPiece = state.board[m.to.r][m.to.c];
      map.set(key, {
        isCapture: Boolean(targetPiece) || Boolean(m.isEnPassant),
        isPromotion: Boolean(m.promotion),
        isCastle: Boolean(m.isCastle),
      });
    }
    return map;
  }, [selectedSq, state]);

  const material = useMemo(() => getMaterialDiff(state), [state]);

  const sendChessAction = useCallback(
    async (
      move:
        | { kind: "move"; from: string; to: string; promotion?: ChessPieceType }
        | { kind: "resign" | "offer_draw" | "accept_draw" | "decline_draw" | "timeout" },
    ) => {
      if (submitting) return;
      setError(null);

      // Optimistic local move application for instant 0ms feedback on moves
      const prevSession = session;
      const now = Date.now();
      let appliedOptimistic = false;

      if (move.kind === "move") {
        const localRes = applyChessMove(
          prevSession.state as unknown as ChessState,
          userId,
          move.from,
          move.to,
          move.promotion,
          now,
        );
        if (localRes.ok) {
          appliedOptimistic = true;
          const ns = localRes.state;
          if (ns.result) gameSound.win();
          else if (ns.inCheck) gameSound.check();
          else if (localRes.record.captured) gameSound.capture();
          else gameSound.move();

          const optimisticSession: GameSessionDTO = {
            ...prevSession,
            state: ns as unknown as Record<string, unknown>,
            currentTurnUserId: ns.result
              ? null
              : ns.turn === "w"
                ? ns.whiteUserId
                : ns.blackUserId,
            version: prevSession.version + 1,
            moveCount: prevSession.moveCount + 1,
          };
          setSession(optimisticSession);
          setNowMs(now);
          setSelectedSq(null);
          setPendingPromo(null);
        }
      }

      setSubmitting(true);
      try {
        const res = await clientAction(() =>
          submitGameMoveAction({
            gameType: "chess",
            sessionId: prevSession.id,
            expectedVersion: prevSession.version,
            move,
          }),
        );
        if (!res.ok) {
          if (appliedOptimistic) setSession(prevSession);
          setError(res.error.message);
          return;
        }
        const next = res.data.session;
        if (!appliedOptimistic) {
          const ns = next.state as unknown as ChessState;
          if (ns.result) gameSound.win();
          else if (ns.inCheck) gameSound.check();
        }
        setSession(next);
        setNowMs(Date.now());
        setSelectedSq(null);
        setPendingPromo(null);
        broadcastMove(next, false);
      } catch {
        if (appliedOptimistic) setSession(prevSession);
        setError("Connection interrupted. Please try your move again.");
      } finally {
        setSubmitting(false);
      }
    },
    [session, userId, submitting, broadcastMove],
  );

  // Claim official timeout automatically when either clock hits 0
  useEffect(() => {
    if (!clocks.clockRunning || state.result || submitting) return;
    const activeRemaining = state.turn === "w" ? clocks.whiteTimeMs : clocks.blackTimeMs;
    if (activeRemaining > 0) return;
    const claimKey = `${session.id}:${session.version}`;
    if (timeoutClaimRef.current === claimKey) return;
    timeoutClaimRef.current = claimKey;
    void sendChessAction({ kind: "timeout" });
  }, [
    clocks.clockRunning,
    clocks.whiteTimeMs,
    clocks.blackTimeMs,
    state.result,
    state.turn,
    session.id,
    session.version,
    submitting,
    sendChessAction,
  ]);

  const handleSquareClick = (sq: string) => {
    if (state.result) return;
    setError(null);
    const coord = sqToCoord(sq);
    if (!coord) return;
    const piece = state.board[coord.r][coord.c];

    if (isMyTurn && !submitting && selectedSq && legalTargets.has(sq)) {
      const info = legalTargets.get(sq);
      if (info?.isPromotion) {
        setPendingPromo({ from: selectedSq, to: sq });
        return;
      }
      void sendChessAction({ kind: "move", from: selectedSq, to: sq });
      return;
    }

    // Allow selecting your own piece anytime to view its legal moves (planning preview)
    if (piece && piece.color === myColor) {
      setSelectedSq((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSq(null);
    }
  };

  const handleNewGame = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await clientAction(() =>
        getOrCreateGameSessionAction({
          gameType: "chess",
          forceNew: true,
          swapSides: Boolean(state.result) && myColor === "w",
        }),
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setSession(res.data.session);
      setSelectedSq(null);
      setPendingPromo(null);
      setFlippedOverride(null);
      broadcastNewGame(res.data.session.id);
    } finally {
      setResetting(false);
    }
  };

  const rows = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const myCaptured = myColor === "w" ? state.capturedByWhite : state.capturedByBlack;
  const oppCaptured = myColor === "w" ? state.capturedByBlack : state.capturedByWhite;
  const myAdv = myColor === "w" ? material.white : material.black;
  const oppAdv = myColor === "w" ? material.black : material.white;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <GameShellHeader
        title="Chess"
        subtitle={`5 min Blitz · Playing as ${myColor === "w" ? "White (Ivory)" : "Black (Obsidian)"}`}
        partnerName={partnerName}
        partnerPresent={partnerPresent}
        channelReady={channelReady}
        isMyTurn={isMyTurn}
        isGameOver={Boolean(state.result)}
        reactions={reactions}
        onSendReaction={sendReaction}
        onNewGame={handleNewGame}
        isResetting={resetting}
        extraActions={
          <button
            type="button"
            onClick={() => setFlippedOverride(!isFlipped)}
            title="Flip board"
            aria-label="Flip board"
            className="p-2 rounded-full bg-white/[0.03] border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors min-h-[34px] min-w-[34px] flex items-center justify-center"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
          </button>
        }
      />

      {error && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Draw offer banner */}
      <AnimatePresence>
        {state.drawOfferBy && !state.result && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-400/10 border border-amber-400/25"
          >
            <div className="flex items-center gap-2 text-xs text-amber-100">
              <Handshake className="w-4 h-4 text-amber-300" />
              <span>
                {state.drawOfferBy === userId
                  ? `You offered a draw to ${partnerName}.`
                  : `${partnerName} offered a draw.`}
              </span>
            </div>
            {state.drawOfferBy !== userId && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void sendChessAction({ kind: "accept_draw" })}
                  className="px-3.5 py-1.5 rounded-full bg-amber-300 text-[#07080b] text-xs font-semibold hover:bg-amber-200 transition-colors"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => void sendChessAction({ kind: "decline_draw" })}
                  className="px-3.5 py-1.5 rounded-full border border-white/15 text-xs text-zinc-200 hover:bg-white/10 transition-colors"
                >
                  Decline
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main layout: Board + Side panel */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] items-start">
        <div className="space-y-3 mx-auto w-full max-w-[580px]">
          {/* Opponent bar */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#0e1015] border border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 ${
                  myColor === "w"
                    ? "bg-[#181a24] border-amber-300/30"
                    : "bg-[#f5f1e8] border-zinc-300"
                }`}
              >
                <ChessPieceSvg
                  type="k"
                  color={myColor === "w" ? "b" : "w"}
                  className="w-5 h-5"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium text-[#f7f6f2] truncate">
                    {partnerName}
                  </p>
                  {state.turn !== myColor && !state.result && (
                    <span className="text-[10px] uppercase tracking-wider text-amber-200/90 font-medium shrink-0">
                      {state.inCheck ? "In Check" : "To Move"}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 h-4">
                  {oppCaptured.map((p, i) => (
                    <ChessPieceSvg
                      key={i}
                      type={p}
                      color={myColor}
                      className="w-3.5 h-3.5 opacity-80"
                    />
                  ))}
                  {oppAdv > 0 && (
                    <span className="text-[10px] font-mono text-amber-200 ml-1">
                      +{oppAdv}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <ChessClockPill
              ms={oppTimeMs}
              active={!state.result && state.turn !== myColor}
              running={clocks.clockRunning}
            />
          </div>

          {/* Board Frame */}
          <div className="relative p-2 sm:p-3 rounded-2xl bg-gradient-to-br from-[#2a231c] via-[#1c1814] to-[#141210] border border-[#e6c594]/25 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
            <div className="grid grid-cols-8 aspect-square w-full overflow-hidden rounded-xl border border-black/40">
              {rows.map((r, rIdx) =>
                cols.map((c, cIdx) => {
                  const sq = coordToSq(r, c);
                  const piece = state.board[r][c];
                  const isLight = (r + c) % 2 === 0;
                  const isSelected = selectedSq === sq;
                  const targetInfo = legalTargets.get(sq);
                  const isTarget = Boolean(targetInfo);
                  const isLast =
                    state.lastMove?.from === sq || state.lastMove?.to === sq;
                  const isCheckedKing =
                    state.inCheck &&
                    piece?.type === "k" &&
                    piece.color === state.turn;

                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquareClick(sq)}
                      aria-label={`Square ${sq}${piece ? ` with ${piece.color === "w" ? "white" : "black"} ${piece.type}` : ""}`}
                      className={`relative flex items-center justify-center aspect-square select-none transition-colors ${
                        isLight ? "bg-[#e8dcc8]" : "bg-[#7a6049]"
                      }`}
                    >
                      {/* Last move subtle champagne glow */}
                      {isLast && (
                        <div className="absolute inset-0 bg-amber-300/35 pointer-events-none" />
                      )}
                      {/* Selected square highlight */}
                      {isSelected && (
                        <div className="absolute inset-0 bg-amber-400/50 ring-2 ring-inset ring-amber-200 pointer-events-none" />
                      )}
                      {/* Check danger highlight */}
                      {isCheckedKing && (
                        <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(244,63,94,0.85)_0%,rgba(244,63,94,0.25)_75%,transparent_100%)] pointer-events-none" />
                      )}

                      {/* Legal move indicator (uses valid Tailwind opacity scales so hints always render) */}
                      {isTarget && !targetInfo?.isCapture && !targetInfo?.isCastle && (
                        <div
                          className={`absolute z-20 w-[30%] h-[30%] rounded-full pointer-events-none ${
                            isMyTurn ? "bg-black/30" : "bg-black/20"
                          }`}
                        />
                      )}
                      {isTarget && targetInfo?.isCastle && (
                        <div
                          className={`absolute z-20 w-[34%] h-[34%] rounded-full border-2 pointer-events-none ${
                            isMyTurn
                              ? "bg-amber-300/75 border-black/35"
                              : "bg-amber-300/40 border-black/25"
                          }`}
                        />
                      )}
                      {isTarget && targetInfo?.isCapture && (
                        <div
                          className={`absolute z-20 inset-[5%] rounded-full border-[5px] pointer-events-none ${
                            isMyTurn ? "border-black/35" : "border-black/20"
                          }`}
                        />
                      )}

                      {/* Piece SVG */}
                      {piece && (
                        <motion.div
                          layout={false}
                          initial={{ scale: 0.92 }}
                          animate={{ scale: isSelected ? 1.09 : 1 }}
                          transition={{ type: "spring", stiffness: 450, damping: 24 }}
                          className="relative z-10 w-[86%] h-[86%]"
                        >
                          <ChessPieceSvg type={piece.type} color={piece.color} />
                        </motion.div>
                      )}

                      {/* Coordinate labels */}
                      {cIdx === 0 && (
                        <span
                          className={`absolute top-0.5 left-1 text-[9px] font-semibold leading-none pointer-events-none ${
                            isLight ? "text-[#7a6049]/80" : "text-[#e8dcc8]/80"
                          }`}
                        >
                          {8 - r}
                        </span>
                      )}
                      {rIdx === 7 && (
                        <span
                          className={`absolute bottom-0.5 right-1 text-[9px] font-semibold leading-none pointer-events-none ${
                            isLight ? "text-[#7a6049]/80" : "text-[#e8dcc8]/80"
                          }`}
                        >
                          {FILES[c]}
                        </span>
                      )}
                    </button>
                  );
                }),
              )}
            </div>

            {/* Game Over overlay */}
            <AnimatePresence>
              {state.result && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-20 rounded-2xl bg-[#07080b]/80 backdrop-blur-sm flex items-center justify-center p-6"
                >
                  <motion.div
                    initial={{ scale: 0.92, y: 12 }}
                    animate={{ scale: 1, y: 0 }}
                    className="text-center space-y-4 max-w-xs"
                  >
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-300/15 border border-amber-300/30 flex items-center justify-center">
                      <Crown className="w-7 h-7 text-amber-200" />
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-200/80">
                        Match Complete
                      </p>
                      <h2 className="text-2xl font-serif font-light text-[#f7f6f2] mt-1">
                        {getResultLabel(state, myColor, partnerName)}
                      </h2>
                      {state.resignedBy && (
                        <p className="text-xs text-zinc-400 mt-1">
                          {state.resignedBy === userId ? "You resigned." : `${partnerName} resigned.`}
                        </p>
                      )}
                      {state.timeoutBy && (
                        <p className="text-xs text-zinc-400 mt-1">
                          {state.timeoutBy === myColor ? "Your clock reached 0:00." : `${partnerName}'s clock reached 0:00.`}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleNewGame}
                      disabled={resetting}
                      className="px-6 py-2.5 rounded-full bg-[#f7f6f2] text-[#07080b] text-xs font-semibold hover:bg-white transition-all"
                    >
                      {resetting ? "Starting…" : "Play Rematch (Swap Sides)"}
                    </button>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Promotion modal */}
            <AnimatePresence>
              {pendingPromo && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-30 rounded-2xl bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
                >
                  <div className="rounded-2xl bg-[#12141c] border border-white/15 p-5 shadow-2xl space-y-3 text-center">
                    <p className="text-xs uppercase tracking-[0.18em] text-amber-200">
                      Promote Pawn
                    </p>
                    <div className="flex items-center gap-2">
                      {(["q", "r", "b", "n"] as ChessPieceType[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() =>
                            void sendChessAction({
                              kind: "move",
                              from: pendingPromo.from,
                              to: pendingPromo.to,
                              promotion: p,
                            })
                          }
                          className="w-14 h-14 p-2 rounded-xl bg-white/[0.06] hover:bg-amber-300/20 border border-white/10 hover:border-amber-300/40 transition-all"
                        >
                          <ChessPieceSvg type={p} color={myColor} />
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingPromo(null)}
                      className="text-xs text-zinc-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* My bar */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#0e1015] border border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 ${
                  myColor === "w"
                    ? "bg-[#f5f1e8] border-zinc-300"
                    : "bg-[#181a24] border-amber-300/30"
                }`}
              >
                <ChessPieceSvg type="k" color={myColor} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium text-[#f7f6f2] truncate">
                    You ({myColor === "w" ? "White" : "Black"})
                  </p>
                  {isMyTurn && (
                    <span className="text-[10px] uppercase tracking-wider text-amber-200 font-semibold shrink-0">
                      {state.inCheck ? "Check!" : "Your move"}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 h-4">
                  {myCaptured.map((p, i) => (
                    <ChessPieceSvg
                      key={i}
                      type={p}
                      color={myColor === "w" ? "b" : "w"}
                      className="w-3.5 h-3.5 opacity-80"
                    />
                  ))}
                  {myAdv > 0 && (
                    <span className="text-[10px] font-mono text-amber-200 ml-1">
                      +{myAdv}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <ChessClockPill
              ms={myTimeMs}
              active={isMyTurn}
              running={clocks.clockRunning}
            />
          </div>
        </div>

        {/* Right Side Panel: Move History & Controls */}
        <aside className="rounded-2xl bg-[#0e1015] border border-white/[0.06] p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.2em] text-zinc-400">
              Move Chronicle
            </h2>
            <span className="text-[11px] font-mono text-zinc-500">
              {state.history.length} ply
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-1 pr-1 scrollbar-none">
            {state.history.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                No moves yet. White begins!
              </p>
            ) : (
              Array.from({ length: Math.ceil(state.history.length / 2) }).map((_, idx) => {
                const wMove = state.history[idx * 2];
                const bMove = state.history[idx * 2 + 1];
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-[28px_1fr_1fr] items-center text-xs px-2 py-1 rounded-lg odd:bg-white/[0.02]"
                  >
                    <span className="text-zinc-500 font-mono">{idx + 1}.</span>
                    <span className="font-mono text-[#f7f6f2]">{wMove?.san}</span>
                    <span className="font-mono text-zinc-300">{bMove?.san ?? ""}</span>
                  </div>
                );
              })
            )}
            <div ref={moveListEndRef} />
          </div>

          {!state.result && (
            <div className="pt-3 border-t border-white/[0.06] grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={submitting || state.drawOfferBy === userId}
                onClick={() => void sendChessAction({ kind: "offer_draw" })}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs text-zinc-300 hover:text-white hover:bg-white/[0.07] transition-colors disabled:opacity-40"
              >
                <Handshake className="w-3.5 h-3.5" />
                <span>Offer Draw</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void sendChessAction({ kind: "resign" })}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-200 hover:bg-rose-500/20 transition-colors disabled:opacity-40"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Resign</span>
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

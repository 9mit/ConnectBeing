"use client";

import { useCallback, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpDown, Flag, Handshake, Crown, AlertCircle } from "lucide-react";

import { clientAction } from "@/lib/client-action";
import {
  getOrCreateGameSessionAction,
  submitGameMoveAction,
} from "@/actions/games";
import {
  coordToSq,
  FILES,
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
    case "draw_agreement":
      return "Draw by mutual agreement.";
    default:
      return "";
  }
}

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

  const state = session.state as unknown as ChessState;
  const myColor: ChessColor = state.whiteUserId === userId ? "w" : "b";
  const isMyTurn = !state.result && state.turn === myColor;
  const isFlipped = flippedOverride ?? myColor === "b";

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
    if (!selectedSq || !isMyTurn) return new Map<string, boolean>();
    const moves = getLegalMovesForSquare(state, selectedSq);
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(coordToSq(m.to.r, m.to.c), Boolean(m.promotion));
    }
    return map;
  }, [selectedSq, state, isMyTurn]);

  const material = useMemo(() => getMaterialDiff(state), [state]);

  const sendChessAction = useCallback(
    async (
      move:
        | { kind: "move"; from: string; to: string; promotion?: ChessPieceType }
        | { kind: "resign" | "offer_draw" | "accept_draw" | "decline_draw" },
    ) => {
      if (submitting) return;
      setError(null);
      setSubmitting(true);
      try {
        const res = await clientAction(() =>
          submitGameMoveAction({
            gameType: "chess",
            sessionId: session.id,
            expectedVersion: session.version,
            move,
          }),
        );
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        const next = res.data.session;
        const ns = next.state as unknown as ChessState;
        if (ns.result) gameSound.win();
        else if (ns.inCheck) gameSound.check();
        else if (move.kind === "move") {
          const last = ns.history[ns.history.length - 1];
          if (last?.captured) gameSound.capture();
          else gameSound.move();
        }
        setSession(next);
        setSelectedSq(null);
        setPendingPromo(null);
        broadcastMove(next, false);
      } finally {
        setSubmitting(false);
      }
    },
    [session.id, session.version, submitting, broadcastMove],
  );

  const handleSquareClick = (sq: string) => {
    if (!isMyTurn || submitting) return;
    setError(null);
    const coord = sqToCoord(sq);
    if (!coord) return;
    const piece = state.board[coord.r][coord.c];

    if (selectedSq && legalTargets.has(sq)) {
      if (legalTargets.get(sq)) {
        setPendingPromo({ from: selectedSq, to: sq });
        return;
      }
      void sendChessAction({ kind: "move", from: selectedSq, to: sq });
      return;
    }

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
        subtitle={`Playing as ${myColor === "w" ? "White (Ivory)" : "Black (Obsidian)"}`}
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
          <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#0e1015] border border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center border ${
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
                <p className="text-xs font-medium text-[#f7f6f2] truncate">
                  {partnerName}
                </p>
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
            {state.turn !== myColor && !state.result && (
              <span className="text-[10px] uppercase tracking-wider text-amber-200/90 font-medium">
                {state.inCheck ? "In Check" : "Thinking"}
              </span>
            )}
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
                  const isTarget = legalTargets.has(sq);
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

                      {/* Legal move indicator */}
                      {isTarget && !piece && (
                        <div className="absolute w-[28%] h-[28%] rounded-full bg-black/28 pointer-events-none" />
                      )}
                      {isTarget && piece && (
                        <div className="absolute inset-[6%] rounded-full border-[4px] border-black/32 pointer-events-none" />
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
                  className="absolute inset-0 z-20 rounded-2xl bg-[#07080b]/82 backdrop-blur-sm flex items-center justify-center p-6"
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
          <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#0e1015] border border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center border ${
                  myColor === "w"
                    ? "bg-[#f5f1e8] border-zinc-300"
                    : "bg-[#181a24] border-amber-300/30"
                }`}
              >
                <ChessPieceSvg type="k" color={myColor} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#f7f6f2] truncate">
                  You ({myColor === "w" ? "White" : "Black"})
                </p>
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
            {isMyTurn && (
              <span className="text-[10px] uppercase tracking-wider text-amber-200 font-semibold">
                {state.inCheck ? "Check! Your move" : "Your move"}
              </span>
            )}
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

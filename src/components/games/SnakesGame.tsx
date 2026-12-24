"use client";

import { useCallback, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, AlertCircle } from "lucide-react";

import { clientAction } from "@/lib/client-action";
import {
  getOrCreateGameSessionAction,
  submitGameMoveAction,
} from "@/actions/games";
import {
  LADDERS,
  SNAKES,
  squareToGrid,
  type SnakesState,
} from "@/lib/games/snakes";
import type { GameSessionDTO } from "@/lib/games/types";
import { gameSound } from "@/lib/games/sound";
import { useGameRealtime } from "./useGameRealtime";
import { GameShellHeader } from "./GameShellHeader";
import { AnimatedDie } from "./AnimatedDie";

interface SnakesGameProps {
  coupleId: string;
  userId: string;
  partnerName: string;
  initialSession: GameSessionDTO;
}

function centerPct(sq: number): { x: number; y: number } {
  const { row, col } = squareToGrid(sq);
  return { x: (col + 0.5) * 10, y: (row + 0.5) * 10 };
}

export function SnakesGame({
  coupleId,
  userId,
  partnerName,
  initialSession,
}: SnakesGameProps) {
  const [session, setSession] = useState<GameSessionDTO>(initialSession);
  const [rolling, setRolling] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = session.state as unknown as SnakesState;
  const mySeat: "a" | "b" = state.playerAId === userId ? "a" : "b";
  const oppSeat: "a" | "b" = mySeat === "a" ? "b" : "a";
  const isMyTurn = !state.winner && state.turn === mySeat;

  const handleRemote = useCallback((remote: GameSessionDTO) => {
    setSession((prev) => {
      if (remote.id === prev.id && remote.version <= prev.version) return prev;
      const rs = remote.state as unknown as SnakesState;
      const sp = rs.lastEvent?.special;
      if (sp === "win") gameSound.win();
      else if (sp === "ladder") gameSound.ladder();
      else if (sp === "snake") gameSound.snake();
      else gameSound.hop();
      return remote;
    });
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
    gameType: "snakes",
    session,
    onRemoteSession: handleRemote,
  });

  const handleRoll = async () => {
    if (!isMyTurn || rolling) return;
    setError(null);
    setRolling(true);
    gameSound.dice();
    try {
      const [res] = await Promise.all([
        clientAction(() =>
          submitGameMoveAction({
            gameType: "snakes",
            sessionId: session.id,
            expectedVersion: session.version,
            move: { kind: "roll" },
          }),
        ),
        new Promise((resolve) => setTimeout(resolve, 440)),
      ]);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      const next = res.data.session;
      const ns = next.state as unknown as SnakesState;
      const sp = ns.lastEvent?.special;
      if (sp === "win") gameSound.win();
      else if (sp === "ladder") gameSound.ladder();
      else if (sp === "snake") gameSound.snake();
      else gameSound.hop();
      setSession(next);
      broadcastMove(next, false);
    } finally {
      setRolling(false);
    }
  };

  const handleNewGame = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await clientAction(() =>
        getOrCreateGameSessionAction({
          gameType: "snakes",
          forceNew: true,
          swapSides: Boolean(state.winner) && mySeat === "a",
        }),
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setSession(res.data.session);
      broadcastNewGame(res.data.session.id);
    } finally {
      setResetting(false);
    }
  };

  // Build 100 serpentine cells row-by-row (top row = 100..91)
  const cells: number[] = [];
  for (let row = 0; row < 10; row++) {
    const rowFromBottom = 9 - row;
    for (let col = 0; col < 10; col++) {
      const sq =
        rowFromBottom % 2 === 0
          ? rowFromBottom * 10 + col + 1
          : rowFromBottom * 10 + (10 - col);
      cells.push(sq);
    }
  }

  const posA = state.positions.a;
  const posB = state.positions.b;
  const bothSame = posA > 0 && posA === posB;

  const coordFor = (seat: "a" | "b") => {
    const pos = seat === "a" ? posA : posB;
    if (pos <= 0) {
      return { left: seat === "a" ? "6%" : "13%", top: "102%" };
    }
    const { x, y } = centerPct(pos);
    const dx = bothSame ? (seat === "a" ? -2.2 : 2.2) : 0;
    return { left: `${x + dx}%`, top: `${y}%` };
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <GameShellHeader
        title="Snakes & Ladders"
        subtitle={`First to land exactly on 100 wins`}
        partnerName={partnerName}
        partnerPresent={partnerPresent}
        channelReady={channelReady}
        isMyTurn={isMyTurn}
        isGameOver={Boolean(state.winner)}
        reactions={reactions}
        onSendReaction={sendReaction}
        onNewGame={handleNewGame}
        isResetting={resetting}
      />

      {error && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] items-start">
        <div className="relative mx-auto w-full max-w-[580px] aspect-square rounded-3xl p-2 sm:p-3 bg-[#0e1017] border border-white/[0.09] shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
          <div className="relative w-full h-full rounded-2xl overflow-hidden border border-white/[0.06]">
            {/* 10×10 grid */}
            <div className="grid grid-cols-10 grid-rows-10 w-full h-full">
              {cells.map((sq) => {
                const { row, col } = squareToGrid(sq);
                const alt = (row + col) % 2 === 0;
                const isLadderStart = Boolean(LADDERS[sq]);
                const isSnakeHead = Boolean(SNAKES[sq]);
                const isFinish = sq === 100;
                return (
                  <div
                    key={sq}
                    className={`relative flex items-start justify-start p-0.5 sm:p-1 border border-white/[0.05] text-[9px] sm:text-[10px] font-mono ${
                      isFinish
                        ? "bg-amber-300/25 text-amber-100 font-bold"
                        : isLadderStart
                          ? "bg-emerald-500/12 text-emerald-200"
                          : isSnakeHead
                            ? "bg-rose-500/12 text-rose-200"
                            : alt
                              ? "bg-[#151824] text-zinc-400"
                              : "bg-[#10121b] text-zinc-500"
                    }`}
                  >
                    <span>{sq}</span>
                    {isFinish && (
                      <Crown className="absolute right-1 bottom-1 w-3.5 h-3.5 text-amber-200" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* SVG Ladders & Snakes overlay */}
            <svg
              viewBox="0 0 100 100"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              {/* Golden brass ladders */}
              {Object.entries(LADDERS).map(([fromStr, to]) => {
                const a = centerPct(Number(fromStr));
                const b = centerPct(to);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy);
                const nx = (-dy / len) * 1.15;
                const ny = (dx / len) * 1.15;
                const rungs = Math.max(3, Math.floor(len / 5.5));
                return (
                  <g key={`l-${fromStr}`} opacity="0.88">
                    <line
                      x1={a.x + nx}
                      y1={a.y + ny}
                      x2={b.x + nx}
                      y2={b.y + ny}
                      stroke="#e6c594"
                      strokeWidth="0.7"
                      strokeLinecap="round"
                    />
                    <line
                      x1={a.x - nx}
                      y1={a.y - ny}
                      x2={b.x - nx}
                      y2={b.y - ny}
                      stroke="#e6c594"
                      strokeWidth="0.7"
                      strokeLinecap="round"
                    />
                    {Array.from({ length: rungs }).map((_, i) => {
                      const t = (i + 1) / (rungs + 1);
                      const rx = a.x + dx * t;
                      const ry = a.y + dy * t;
                      return (
                        <line
                          key={i}
                          x1={rx + nx}
                          y1={ry + ny}
                          x2={rx - nx}
                          y2={ry - ny}
                          stroke="#f5e1bd"
                          strokeWidth="0.45"
                        />
                      );
                    })}
                  </g>
                );
              })}

              {/* Curved artistic serpents */}
              {Object.entries(SNAKES).map(([fromStr, to], idx) => {
                const head = centerPct(Number(fromStr));
                const tail = centerPct(to);
                const midX = (head.x + tail.x) / 2;
                const midY = (head.y + tail.y) / 2;
                const curveDir = idx % 2 === 0 ? 1 : -1;
                const c1x = head.x + (tail.x - head.x) * 0.25 + curveDir * 6.5;
                const c1y = head.y + (tail.y - head.y) * 0.25;
                const c2x = midX - curveDir * 6.5;
                const c2y = midY + (tail.y - head.y) * 0.25;
                const d = `M ${head.x} ${head.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tail.x} ${tail.y}`;
                return (
                  <g key={`s-${fromStr}`} opacity="0.9">
                    <path
                      d={d}
                      fill="none"
                      stroke="rgba(0,0,0,0.45)"
                      strokeWidth="2.0"
                      strokeLinecap="round"
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="#f47292"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                      strokeDasharray="1.8 1.2"
                    />
                    <circle cx={head.x} cy={head.y} r="1.85" fill="#fb7185" stroke="#fff" strokeWidth="0.35" />
                    <circle cx={head.x - 0.65} cy={head.y - 0.4} r="0.35" fill="#0e1017" />
                    <circle cx={head.x + 0.65} cy={head.y - 0.4} r="0.35" fill="#0e1017" />
                  </g>
                );
              })}
            </svg>

            {/* Player Tokens */}
            {(["a", "b"] as const).map((seat) => {
              const coords = coordFor(seat);
              const isMine = seat === mySeat;
              return (
                <motion.div
                  key={seat}
                  animate={{ left: coords.left, top: coords.top }}
                  transition={{ type: "spring", stiffness: 180, damping: 20 }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-[5.8%] h-[5.8%] min-w-[18px] min-h-[18px] rounded-full border-2 border-white flex items-center justify-center shadow-[0_6px_14px_rgba(0,0,0,0.65)] z-20 ${
                    seat === "a"
                      ? "bg-gradient-to-br from-[#ffd0da] via-[#f48da6] to-[#be185d]"
                      : "bg-gradient-to-br from-[#a7f3d0] via-[#34d399] to-[#047857]"
                  }`}
                  title={isMine ? "You" : partnerName}
                >
                  <span className="text-[8px] font-bold text-[#07080b]">
                    {isMine ? "Y" : partnerName[0]?.toUpperCase() || "P"}
                  </span>
                </motion.div>
              );
            })}
          </div>

          {/* Winner Overlay */}
          <AnimatePresence>
            {state.winner && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-40 rounded-3xl bg-[#07080b]/84 backdrop-blur-sm flex items-center justify-center p-6"
              >
                <div className="text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-400/15 border border-emerald-400/30 flex items-center justify-center">
                    <Crown className="w-8 h-8 text-emerald-200" />
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-200/80">
                      Summit Reached
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-serif font-light text-[#f7f6f2] mt-1">
                      {state.winner === mySeat ? "You Reached 100!" : `${partnerName} Won!`}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleNewGame}
                    disabled={resetting}
                    className="px-6 py-2.5 rounded-full bg-[#f7f6f2] text-[#07080b] text-xs font-semibold hover:bg-white transition-all"
                  >
                    {resetting ? "Starting…" : "Play Again"}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Side Control Panel */}
        <aside className="rounded-2xl bg-[#0e1015] border border-white/[0.06] p-5 space-y-5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className={`p-3 rounded-xl border ${state.turn === mySeat && !state.winner ? "bg-white/[0.06] border-white/25" : "bg-white/[0.02] border-white/[0.06]"}`}>
              <div className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${mySeat === "a" ? "bg-rose-300" : "bg-emerald-300"}`} />
                <span className="text-xs font-medium text-[#f7f6f2]">You</span>
              </div>
              <p className="text-lg font-serif text-[#f7f6f2] mt-1">#{state.positions[mySeat]}</p>
              <p className="text-[10px] text-zinc-500">{100 - state.positions[mySeat]} to go</p>
            </div>
            <div className={`p-3 rounded-xl border ${state.turn === oppSeat && !state.winner ? "bg-white/[0.06] border-white/25" : "bg-white/[0.02] border-white/[0.06]"}`}>
              <div className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${oppSeat === "a" ? "bg-rose-300" : "bg-emerald-300"}`} />
                <span className="text-xs font-medium text-[#f7f6f2] truncate">{partnerName}</span>
              </div>
              <p className="text-lg font-serif text-[#f7f6f2] mt-1">#{state.positions[oppSeat]}</p>
              <p className="text-[10px] text-zinc-500">{100 - state.positions[oppSeat]} to go</p>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-5 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
            <AnimatedDie
              value={state.lastDice}
              rolling={rolling}
              canRoll={isMyTurn}
              accent="emerald"
              onClick={() => void handleRoll()}
            />
            <p className="text-xs text-zinc-300 text-center">
              {state.winner
                ? "Game complete"
                : isMyTurn
                  ? "Tap the die to roll!"
                  : `Waiting for ${partnerName}…`}
            </p>
          </div>

          {state.lastEvent && (
            <div
              className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                state.lastEvent.special === "ladder"
                  ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-100"
                  : state.lastEvent.special === "snake"
                    ? "bg-rose-500/10 border-rose-400/25 text-rose-100"
                    : "bg-white/[0.03] border-white/[0.07] text-zinc-200"
              }`}
            >
              {state.lastEvent.message}
            </div>
          )}

          <div className="text-[11px] text-zinc-500 space-y-1 border-t border-white/[0.06] pt-3">
            <p>• Golden ladders boost you skyward.</p>
            <p>• Rolling a <strong className="text-zinc-300">6</strong> gives a bonus roll.</p>
            <p>• Exact roll required to land on <strong className="text-zinc-300">100</strong>.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

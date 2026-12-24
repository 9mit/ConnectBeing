"use client";

import { useCallback, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, Star, AlertCircle } from "lucide-react";

import { clientAction } from "@/lib/client-action";
import {
  getOrCreateGameSessionAction,
  submitGameMoveAction,
} from "@/actions/games";
import {
  getMovableTokenIndices,
  getTokenCoord,
  LUDO_HOME_LANES,
  LUDO_OUTER_PATH,
  LUDO_SAFE_INDICES,
  type LudoColor,
  type LudoState,
} from "@/lib/games/ludo";
import type { GameSessionDTO } from "@/lib/games/types";
import { gameSound } from "@/lib/games/sound";
import { useGameRealtime } from "./useGameRealtime";
import { GameShellHeader } from "./GameShellHeader";
import { AnimatedDie } from "./AnimatedDie";

interface LudoGameProps {
  coupleId: string;
  userId: string;
  partnerName: string;
  initialSession: GameSessionDTO;
}

const CELL = 100 / 15;

export function LudoGame({
  coupleId,
  userId,
  partnerName,
  initialSession,
}: LudoGameProps) {
  const [session, setSession] = useState<GameSessionDTO>(initialSession);
  const [rolling, setRolling] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = session.state as unknown as LudoState;
  const myColor: LudoColor = state.playerAId === userId ? "rose" : "gold";
  const oppColor: LudoColor = myColor === "rose" ? "gold" : "rose";
  const isMyTurn = state.phase !== "over" && state.turn === myColor;
  const canRoll = isMyTurn && state.phase === "roll";

  const handleRemote = useCallback((remote: GameSessionDTO) => {
    setSession((prev) => {
      if (remote.id === prev.id && remote.version <= prev.version) return prev;
      const rs = remote.state as unknown as LudoState;
      const k = rs.lastEvent?.kind;
      if (k === "win") gameSound.win();
      else if (k === "capture") gameSound.capture();
      else if (k === "home") gameSound.ladder();
      else if (k === "roll" || k === "no_move") gameSound.dice();
      else if (k === "enter" || k === "move") gameSound.hop();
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
    gameType: "ludo",
    session,
    onRemoteSession: handleRemote,
  });

  const movableTokens = useMemo(() => {
    if (!isMyTurn || state.phase !== "move" || state.dice === null) return new Set<number>();
    return new Set(getMovableTokenIndices(state, myColor, state.dice));
  }, [isMyTurn, state, myColor]);

  const handleRoll = async () => {
    if (!canRoll || rolling || submitting) return;
    setError(null);
    setRolling(true);
    setSubmitting(true);
    gameSound.dice();
    try {
      const [res] = await Promise.all([
        clientAction(() =>
          submitGameMoveAction({
            gameType: "ludo",
            sessionId: session.id,
            expectedVersion: session.version,
            move: { kind: "roll" },
          }),
        ),
        new Promise((resolve) => setTimeout(resolve, 420)),
      ]);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      const next = res.data.session;
      setSession(next);
      broadcastMove(next, false);
    } finally {
      setRolling(false);
      setSubmitting(false);
    }
  };

  const handleTokenMove = async (tokenIdx: number) => {
    if (!movableTokens.has(tokenIdx) || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await clientAction(() =>
        submitGameMoveAction({
          gameType: "ludo",
          sessionId: session.id,
          expectedVersion: session.version,
          move: { kind: "move", tokenIdx },
        }),
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      const next = res.data.session;
      const ns = next.state as unknown as LudoState;
      const k = ns.lastEvent?.kind;
      if (k === "win") gameSound.win();
      else if (k === "capture") gameSound.capture();
      else if (k === "home") gameSound.ladder();
      else gameSound.hop();
      setSession(next);
      broadcastMove(next, false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewGame = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await clientAction(() =>
        getOrCreateGameSessionAction({
          gameType: "ludo",
          forceNew: true,
          swapSides: state.phase === "over" && myColor === "rose",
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

  const myHomeCount = state.tokens[myColor].filter((s) => s === 56).length;
  const oppHomeCount = state.tokens[oppColor].filter((s) => s === 56).length;

  // Render tokens with slight stacking offset if two share the exact same board coordinate
  const renderedTokens = useMemo(() => {
    const raw: Array<{ color: LudoColor; idx: number; step: number; r: number; c: number; key: string }> = [];
    for (const color of ["rose", "gold"] as LudoColor[]) {
      state.tokens[color].forEach((step, idx) => {
        const [r, c] = getTokenCoord(color, idx, step);
        raw.push({ color, idx, step, r, c, key: `${color}-${idx}` });
      });
    }
    const groups = new Map<string, number>();
    return raw.map((t) => {
      const gKey = `${t.r.toFixed(1)},${t.c.toFixed(1)}`;
      const count = groups.get(gKey) ?? 0;
      groups.set(gKey, count + 1);
      const spread = count === 0 ? 0 : count % 2 === 1 ? 0.16 * Math.ceil(count / 2) : -0.16 * (count / 2);
      return { ...t, drawR: t.r + spread * 0.5, drawC: t.c + spread };
    });
  }, [state.tokens]);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <GameShellHeader
        title="Ludo"
        subtitle={`Playing as ${myColor === "rose" ? "Rose Quartz" : "Champagne Gold"}`}
        partnerName={partnerName}
        partnerPresent={partnerPresent}
        channelReady={channelReady}
        isMyTurn={isMyTurn}
        isGameOver={state.phase === "over"}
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
        {/* 15×15 Cross Board */}
        <div className="relative mx-auto w-full max-w-[580px] aspect-square rounded-3xl p-2 sm:p-3 bg-[#0e1017] border border-white/[0.09] shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
          <div className="relative w-full h-full rounded-2xl overflow-hidden bg-[#141722] border border-white/[0.06]">
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
              {/* Rose Yard (Top-Left 6×6) */}
              <rect x={0} y={0} width={6 * CELL} height={6 * CELL} fill="rgba(244,170,185,0.16)" stroke="rgba(244,170,185,0.3)" strokeWidth="0.35" />
              <rect x={0.8 * CELL} y={0.8 * CELL} width={4.4 * CELL} height={4.4 * CELL} rx="2.5" fill="#0d0f17" stroke="rgba(244,170,185,0.4)" strokeWidth="0.35" />
              {/* Top-Right Decorative Yard (Neutral Obsidian) */}
              <rect x={9 * CELL} y={0} width={6 * CELL} height={6 * CELL} fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.06)" strokeWidth="0.25" />
              {/* Bottom-Left Decorative Yard (Neutral Obsidian) */}
              <rect x={0} y={9 * CELL} width={6 * CELL} height={6 * CELL} fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.06)" strokeWidth="0.25" />
              {/* Gold Yard (Bottom-Right 6×6) */}
              <rect x={9 * CELL} y={9 * CELL} width={6 * CELL} height={6 * CELL} fill="rgba(230,197,148,0.16)" stroke="rgba(230,197,148,0.3)" strokeWidth="0.35" />
              <rect x={9.8 * CELL} y={9.8 * CELL} width={4.4 * CELL} height={4.4 * CELL} rx="2.5" fill="#0d0f17" stroke="rgba(230,197,148,0.4)" strokeWidth="0.35" />

              {/* Outer 52 track squares */}
              {LUDO_OUTER_PATH.map(([r, c], idx) => {
                const isRoseStart = idx === 0;
                const isGoldStart = idx === 26;
                const isSafe = LUDO_SAFE_INDICES.has(idx);
                return (
                  <g key={idx}>
                    <rect
                      x={c * CELL}
                      y={r * CELL}
                      width={CELL}
                      height={CELL}
                      fill={
                        isRoseStart
                          ? "rgba(244,170,185,0.35)"
                          : isGoldStart
                            ? "rgba(230,197,148,0.35)"
                            : "rgba(255,255,255,0.035)"
                      }
                      stroke="rgba(255,255,255,0.09)"
                      strokeWidth="0.22"
                    />
                    {isSafe && (
                      <circle
                        cx={(c + 0.5) * CELL}
                        cy={(r + 0.5) * CELL}
                        r={CELL * 0.14}
                        fill="none"
                        stroke={isRoseStart ? "#f4aab9" : isGoldStart ? "#e6c594" : "rgba(255,255,255,0.3)"}
                        strokeWidth="0.28"
                      />
                    )}
                  </g>
                );
              })}

              {/* Home lanes */}
              {LUDO_HOME_LANES.rose.map(([r, c], i) => (
                <rect
                  key={`rh-${i}`}
                  x={c * CELL}
                  y={r * CELL}
                  width={CELL}
                  height={CELL}
                  fill="rgba(244,170,185,0.28)"
                  stroke="rgba(244,170,185,0.45)"
                  strokeWidth="0.24"
                />
              ))}
              {LUDO_HOME_LANES.gold.map(([r, c], i) => (
                <rect
                  key={`gh-${i}`}
                  x={c * CELL}
                  y={r * CELL}
                  width={CELL}
                  height={CELL}
                  fill="rgba(230,197,148,0.28)"
                  stroke="rgba(230,197,148,0.45)"
                  strokeWidth="0.24"
                />
              ))}

              {/* Center crown home triangle */}
              <polygon
                points={`${6 * CELL},${6 * CELL} ${6 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
                fill="rgba(244,170,185,0.45)"
              />
              <polygon
                points={`${9 * CELL},${6 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
                fill="rgba(230,197,148,0.45)"
              />
              <polygon
                points={`${6 * CELL},${6 * CELL} ${9 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
                fill="rgba(255,255,255,0.06)"
              />
              <polygon
                points={`${6 * CELL},${9 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
                fill="rgba(255,255,255,0.06)"
              />
              <circle cx={7.5 * CELL} cy={7.5 * CELL} r={CELL * 0.42} fill="#0e1017" stroke="rgba(255,255,255,0.25)" strokeWidth="0.3" />
            </svg>

            {/* Star icons on non-start safe zones */}
            <div className="pointer-events-none absolute inset-0">
              {[8, 13, 21, 34, 39, 47].map((idx) => {
                const [r, c] = LUDO_OUTER_PATH[idx];
                return (
                  <Star
                    key={idx}
                    className="absolute text-white/30"
                    style={{
                      width: `${CELL * 0.48}%`,
                      height: `${CELL * 0.48}%`,
                      left: `${(c + 0.26) * CELL}%`,
                      top: `${(r + 0.26) * CELL}%`,
                    }}
                  />
                );
              })}
              {/* Yard decorative watermarks */}
              <span className="absolute left-[11%] top-[4.5%] text-[9px] uppercase tracking-[0.2em] text-rose-200/70 font-medium">
                {myColor === "rose" ? "You" : partnerName}
              </span>
              <span className="absolute right-[11%] bottom-[4.5%] text-[9px] uppercase tracking-[0.2em] text-amber-200/70 font-medium">
                {myColor === "gold" ? "You" : partnerName}
              </span>
            </div>

            {/* Animated Tokens */}
            {renderedTokens.map((t) => {
              const isMine = t.color === myColor;
              const isMovable = isMine && movableTokens.has(t.idx);
              return (
                <motion.button
                  key={t.key}
                  type="button"
                  onClick={() => void handleTokenMove(t.idx)}
                  disabled={!isMovable || submitting}
                  aria-label={`${t.color} token ${t.idx + 1}${isMovable ? " — click to move" : ""}`}
                  animate={{
                    left: `${(t.drawC + 0.5) * CELL}%`,
                    top: `${(t.drawR + 0.5) * CELL}%`,
                    scale: isMovable ? [1, 1.18, 1] : 1,
                  }}
                  transition={{
                    left: { type: "spring", stiffness: 260, damping: 24 },
                    top: { type: "spring", stiffness: 260, damping: 24 },
                    scale: isMovable
                      ? { repeat: Infinity, duration: 1.05, ease: "easeInOut" }
                      : { duration: 0.15 },
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-[5.8%] h-[5.8%] min-w-[18px] min-h-[18px] rounded-full flex items-center justify-center border-2 transition-shadow ${
                    t.color === "rose"
                      ? "bg-gradient-to-br from-[#ffd0da] via-[#f48da6] to-[#be185d] border-white/90"
                      : "bg-gradient-to-br from-[#fdf3d7] via-[#e6c594] to-[#a16207] border-white/90"
                  } ${
                    isMovable
                      ? "z-30 cursor-pointer ring-4 ring-white/80 shadow-[0_0_20px_rgba(255,255,255,0.85)]"
                      : "z-10 shadow-[0_4px_10px_rgba(0,0,0,0.55)] cursor-default"
                  }`}
                >
                  <span className="w-[38%] h-[38%] rounded-full bg-white/85" />
                </motion.button>
              );
            })}
          </div>

          {/* Game Over Overlay */}
          <AnimatePresence>
            {state.phase === "over" && state.winner && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-40 rounded-3xl bg-[#07080b]/84 backdrop-blur-sm flex items-center justify-center p-6"
              >
                <div className="text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-300/15 border border-amber-300/30 flex items-center justify-center">
                    <Crown className="w-8 h-8 text-amber-200" />
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-amber-200/80">
                      Crowned Champion
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-serif font-light text-[#f7f6f2] mt-1">
                      {state.winner === myColor ? "You Won!" : `${partnerName} Won!`}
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

        {/* Side Control Panel */}
        <aside className="rounded-2xl bg-[#0e1015] border border-white/[0.06] p-5 space-y-5">
          {/* Scoreboard */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className={`p-3 rounded-xl border ${state.turn === myColor && state.phase !== "over" ? "bg-white/[0.06] border-white/25" : "bg-white/[0.02] border-white/[0.06]"}`}>
              <div className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${myColor === "rose" ? "bg-rose-300" : "bg-amber-300"}`} />
                <span className="text-xs font-medium text-[#f7f6f2]">You</span>
              </div>
              <p className="text-lg font-serif text-[#f7f6f2] mt-1">{myHomeCount} / 4</p>
              <p className="text-[10px] text-zinc-500">tokens home</p>
            </div>
            <div className={`p-3 rounded-xl border ${state.turn === oppColor && state.phase !== "over" ? "bg-white/[0.06] border-white/25" : "bg-white/[0.02] border-white/[0.06]"}`}>
              <div className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${oppColor === "rose" ? "bg-rose-300" : "bg-amber-300"}`} />
                <span className="text-xs font-medium text-[#f7f6f2] truncate">{partnerName}</span>
              </div>
              <p className="text-lg font-serif text-[#f7f6f2] mt-1">{oppHomeCount} / 4</p>
              <p className="text-[10px] text-zinc-500">tokens home</p>
            </div>
          </div>

          {/* Interactive Dice Stage */}
          <div className="flex flex-col items-center justify-center gap-3 py-5 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
            <AnimatedDie
              value={state.dice ?? state.lastEvent?.dice ?? null}
              rolling={rolling}
              canRoll={canRoll}
              accent={myColor}
              onClick={() => void handleRoll()}
            />
            <p className="text-xs text-zinc-300 text-center px-2">
              {state.phase === "over"
                ? "Match finished"
                : canRoll
                  ? "Tap the die to roll!"
                  : isMyTurn && state.phase === "move"
                    ? "Tap a glowing token to move"
                    : `Waiting for ${partnerName}…`}
            </p>
          </div>

          {/* Last Event Feed */}
          {state.lastEvent && (
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] text-xs text-zinc-200 leading-relaxed">
              {state.lastEvent.message}
            </div>
          )}

          {/* Quick Rules */}
          <div className="text-[11px] text-zinc-500 space-y-1 border-t border-white/[0.06] pt-3 leading-relaxed">
            <p>• Roll a <strong className="text-zinc-300">6</strong> to enter or earn a bonus roll.</p>
            <p>• Stars are safe zones — no captures there.</p>
            <p>• Capturing or reaching home grants a bonus roll.</p>
            <p>• Three consecutive 6s forfeit your turn.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

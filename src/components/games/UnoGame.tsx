"use client";

import { useCallback, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, AlertCircle, ShieldCheck, Megaphone, Zap } from "lucide-react";

import { clientAction } from "@/lib/client-action";
import {
  getOrCreateGameSessionAction,
  submitGameMoveAction,
} from "@/actions/games";
import {
  canPlayUnoCard,
  type UnoCard,
  type UnoClientView,
  type UnoColor,
  type UnoValue,
} from "@/lib/games/uno";
import type { GameSessionDTO } from "@/lib/games/types";
import { gameSound } from "@/lib/games/sound";
import { useGameRealtime } from "./useGameRealtime";
import { GameShellHeader } from "./GameShellHeader";

interface UnoGameProps {
  coupleId: string;
  userId: string;
  partnerName: string;
  initialSession: GameSessionDTO;
}

const COLOR_STYLES: Record<
  UnoColor | "wild",
  { bg: string; border: string; text: string; glow: string }
> = {
  red: {
    bg: "from-[#f43f5e] via-[#dc2626] to-[#991b1b]",
    border: "border-rose-200/50",
    text: "text-white",
    glow: "shadow-[0_8px_24px_rgba(244,63,94,0.35)]",
  },
  yellow: {
    bg: "from-[#fde047] via-[#eab308] to-[#a16207]",
    border: "border-amber-100/70",
    text: "text-[#1a1303]",
    glow: "shadow-[0_8px_24px_rgba(234,179,8,0.35)]",
  },
  green: {
    bg: "from-[#34d399] via-[#059669] to-[#065f46]",
    border: "border-emerald-200/50",
    text: "text-white",
    glow: "shadow-[0_8px_24px_rgba(16,185,129,0.35)]",
  },
  blue: {
    bg: "from-[#38bdf8] via-[#0284c7] to-[#0c4a6e]",
    border: "border-sky-200/50",
    text: "text-white",
    glow: "shadow-[0_8px_24px_rgba(56,189,248,0.35)]",
  },
  wild: {
    bg: "from-[#f43f5e] via-[#1f2937] to-[#0284c7]",
    border: "border-white/50",
    text: "text-white",
    glow: "shadow-[0_8px_28px_rgba(255,255,255,0.22)]",
  },
};

function cardSymbol(v: UnoValue): string {
  switch (v) {
    case "skip":
      return "⊘";
    case "reverse":
      return "⇄";
    case "draw2":
      return "+2";
    case "wild":
      return "★";
    case "wild4":
      return "+4";
    default:
      return v;
  }
}

function UnoCardView({
  card,
  playable = false,
  onClick,
  size = "md",
}: {
  card: UnoCard;
  playable?: boolean;
  onClick?: () => void;
  size?: "md" | "lg";
}) {
  const st = COLOR_STYLES[card.color];
  const sym = cardSymbol(card.value);
  const dim =
    size === "lg"
      ? "w-24 h-36 sm:w-28 sm:h-40 rounded-2xl"
      : "w-[74px] h-[112px] sm:w-[88px] sm:h-[132px] rounded-2xl";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      whileHover={playable ? { y: -14, scale: 1.05 } : undefined}
      whileTap={playable ? { scale: 0.96 } : undefined}
      className={`${dim} relative shrink-0 bg-gradient-to-br ${st.bg} border-2 ${st.border} p-1.5 select-none transition-all flex flex-col justify-between ${
        playable
          ? `cursor-pointer ${st.glow} ring-2 ring-white/75`
          : onClick
            ? "opacity-55 cursor-not-allowed grayscale-[20%]"
            : st.glow
      }`}
    >
      {/* Top left corner pip */}
      <span className={`text-xs sm:text-sm font-black leading-none self-start ${st.text}`}>
        {sym}
      </span>

      {/* Center oval emblem */}
      <div className="w-[82%] h-[58%] mx-auto rounded-[50%] bg-white/95 -rotate-12 flex items-center justify-center shadow-inner">
        <span
          className={`rotate-12 font-black tracking-tight ${
            size === "lg" ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"
          } ${
            card.color === "red"
              ? "text-rose-600"
              : card.color === "yellow"
                ? "text-amber-600"
                : card.color === "green"
                  ? "text-emerald-700"
                  : card.color === "blue"
                    ? "text-sky-700"
                    : "text-zinc-900"
          }`}
        >
          {sym}
        </span>
      </div>

      {/* Bottom right inverted pip */}
      <span className={`text-xs sm:text-sm font-black leading-none self-end rotate-180 ${st.text}`}>
        {sym}
      </span>
    </motion.button>
  );
}

export function UnoGame({
  coupleId,
  userId,
  partnerName,
  initialSession,
}: UnoGameProps) {
  const [session, setSession] = useState<GameSessionDTO>(initialSession);
  const [pendingWildCardId, setPendingWildCardId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const view = session.state as unknown as UnoClientView;

  const handleRemote = useCallback((remote: GameSessionDTO) => {
    setSession((prev) => {
      if (remote.id === prev.id && remote.version <= prev.version) return prev;
      const rv = remote.state as unknown as UnoClientView;
      const k = rv.lastEvent?.kind;
      if (k === "win") gameSound.win();
      else if (k === "uno") gameSound.uno();
      else if (k === "catch") gameSound.penalty();
      else gameSound.card();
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
    gameType: "uno",
    session,
    onRemoteSession: handleRemote,
  });

  const sendUnoAction = useCallback(
    async (
      move:
        | { kind: "play"; cardId: string; chosenColor?: UnoColor }
        | { kind: "draw" | "pass" | "uno" | "catch" },
    ) => {
      if (submitting) return;
      setError(null);
      setSubmitting(true);
      try {
        const res = await clientAction(() =>
          submitGameMoveAction({
            gameType: "uno",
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
        const nv = next.state as unknown as UnoClientView;
        if (nv.lastEvent?.kind === "win") gameSound.win();
        else if (move.kind === "uno") gameSound.uno();
        else if (move.kind === "catch") gameSound.penalty();
        else gameSound.card();
        setSession(next);
        setPendingWildCardId(null);
        // CRITICAL: isSecretState = true so opponent fetches their own redacted hand!
        broadcastMove(next, true);
      } finally {
        setSubmitting(false);
      }
    },
    [session.id, session.version, submitting, broadcastMove],
  );

  const handleCardClick = (card: UnoCard) => {
    if (!view.isMyTurn || submitting) return;
    if (view.drawnCardId && view.drawnCardId !== card.id) return;
    if (!canPlayUnoCard(card, view.discardTop, view.activeColor)) return;
    if (card.color === "wild") {
      setPendingWildCardId(card.id);
      return;
    }
    void sendUnoAction({ kind: "play", cardId: card.id });
  };

  const handleNewGame = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await clientAction(() =>
        getOrCreateGameSessionAction({
          gameType: "uno",
          forceNew: true,
          swapSides: Boolean(view.winner) && view.mySeat === "a",
        }),
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setSession(res.data.session);
      setPendingWildCardId(null);
      broadcastNewGame(res.data.session.id);
    } finally {
      setResetting(false);
    }
  };

  const canCallUno =
    !view.winner && view.myHand.length === 1 && !view.myUnoCalled;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <GameShellHeader
        title="Uno"
        subtitle="Zero-peek private hands — partner's cards never leave the server"
        partnerName={partnerName}
        partnerPresent={partnerPresent}
        channelReady={channelReady}
        isMyTurn={view.isMyTurn}
        isGameOver={Boolean(view.winner)}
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

      {/* Table Felt Arena */}
      <div className="relative rounded-3xl bg-[radial-gradient(ellipse_at_center,#171c2b_0%,#0c0e15_100%)] border border-white/[0.08] shadow-[0_28px_70px_rgba(0,0,0,0.7)] p-4 sm:p-7 space-y-7 overflow-hidden">
        {/* Subtle table ring */}
        <div
          className="pointer-events-none absolute inset-6 rounded-[40px] border border-white/[0.04]"
          aria-hidden="true"
        />

        {/* Opponent Hand (Fanned Backs — NEVER reveals values) */}
        <div className="relative z-10 flex flex-col items-center gap-2.5">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <span className="font-medium text-[#f7f6f2]">{partnerName}</span>
            <span className="text-zinc-500">·</span>
            <span>{view.opponentHandCount} card{view.opponentHandCount === 1 ? "" : "s"}</span>
            {view.opponentUnoCalled && (
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[10px] font-bold tracking-wider">
                UNO!
              </span>
            )}
          </div>
          <div className="flex items-center justify-center -space-x-5 sm:-space-x-6 min-h-[68px]">
            {Array.from({ length: Math.min(view.opponentHandCount, 12) }).map((_, idx) => (
              <div
                key={idx}
                className="w-11 h-16 sm:w-12 sm:h-[72px] rounded-xl bg-gradient-to-br from-[#1b1f2e] to-[#0f111a] border border-white/20 shadow-lg flex items-center justify-center"
                style={{ transform: `rotate(${(idx - Math.min(view.opponentHandCount, 12) / 2) * 3}deg)` }}
              >
                <div className="w-7 h-9 rounded-[50%] border border-rose-300/35 bg-rose-500/15 -rotate-12" />
              </div>
            ))}
          </div>
        </div>

        {/* Center Play Area: Draw Deck + Discard Stack + Active Color Indicator */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-6 sm:gap-10 py-2">
          {/* Draw Pile */}
          <button
            type="button"
            onClick={() => void sendUnoAction({ kind: "draw" })}
            disabled={!view.isMyTurn || Boolean(view.drawnCardId) || submitting || Boolean(view.winner)}
            className={`group relative w-24 h-36 sm:w-28 sm:h-40 rounded-2xl bg-gradient-to-br from-[#1e2235] to-[#0e1019] border-2 transition-all flex flex-col items-center justify-center gap-1 shadow-2xl ${
              view.isMyTurn && !view.drawnCardId && !view.winner
                ? "border-sky-300/70 cursor-pointer hover:-translate-y-1.5 ring-4 ring-sky-400/20"
                : "border-white/20 opacity-75 cursor-default"
            }`}
          >
            <div className="w-16 h-20 rounded-[50%] bg-gradient-to-br from-rose-500/80 to-amber-500/70 -rotate-12 flex items-center justify-center shadow-inner">
              <span className="rotate-12 font-serif font-bold text-lg text-white tracking-wider">
                UNO
              </span>
            </div>
            <span className="text-[10px] font-mono text-zinc-400 mt-1">
              {view.drawPileCount} left
            </span>
          </button>

          {/* Active Color & Last Event center column */}
          <div className="flex flex-col items-center gap-2 min-w-[120px] max-w-[180px] text-center">
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.1]">
              <span
                className={`w-3 h-3 rounded-full shadow-md ${
                  view.activeColor === "red"
                    ? "bg-rose-500"
                    : view.activeColor === "yellow"
                      ? "bg-amber-400"
                      : view.activeColor === "green"
                        ? "bg-emerald-400"
                        : "bg-sky-400"
                }`}
              />
              <span className="text-[11px] uppercase tracking-wider font-semibold text-[#f7f6f2]">
                {view.activeColor}
              </span>
            </div>
            {view.lastEvent && (
              <p className="text-[11px] text-zinc-300 leading-snug">
                {view.lastEvent.message}
              </p>
            )}
            <div className="flex items-center gap-1 text-[10px] text-zinc-500">
              <ShieldCheck className="w-3 h-3 text-emerald-400/80" />
              <span>Anti-peek active</span>
            </div>
          </div>

          {/* Discard Top */}
          <div className="relative">
            {view.recentDiscards.length > 1 && (
              <div className="absolute inset-0 rounded-2xl bg-white/10 -rotate-6 -translate-x-1.5 translate-y-1 pointer-events-none" />
            )}
            <UnoCardView card={view.discardTop} size="lg" />
          </div>
        </div>

        {/* Action Strip: Draw / Pass / UNO / Catch */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5">
          {view.drawnCardId && view.isMyTurn && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void sendUnoAction({ kind: "pass" })}
              className="px-5 py-2.5 rounded-full bg-white/[0.08] border border-white/20 text-xs font-medium text-[#f7f6f2] hover:bg-white/[0.14] transition-all"
            >
              Keep Card & Pass Turn
            </button>
          )}

          {canCallUno && (
            <motion.button
              type="button"
              animate={{ scale: [1, 1.07, 1] }}
              transition={{ repeat: Infinity, duration: 0.9 }}
              onClick={() => void sendUnoAction({ kind: "uno" })}
              className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-gradient-to-r from-rose-500 to-amber-400 text-[#07080b] text-xs font-black tracking-wider uppercase shadow-[0_0_24px_rgba(244,63,94,0.55)]"
            >
              <Megaphone className="w-4 h-4" />
              <span>Call UNO!</span>
            </motion.button>
          )}

          {view.canCatchOpponent && (
            <motion.button
              type="button"
              animate={{ scale: [1, 1.07, 1] }}
              transition={{ repeat: Infinity, duration: 0.85 }}
              onClick={() => void sendUnoAction({ kind: "catch" })}
              className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-amber-300 text-[#07080b] text-xs font-black tracking-wider uppercase shadow-[0_0_24px_rgba(251,191,36,0.5)]"
            >
              <Zap className="w-4 h-4" />
              <span>Catch {partnerName}! (+2)</span>
            </motion.button>
          )}
        </div>

        {/* My Hand */}
        <div className="relative z-10 space-y-2.5 pt-2 border-t border-white/[0.06]">
          <div className="flex items-center justify-between text-xs px-1">
            <span className="text-zinc-300">
              Your hand · <strong className="text-[#f7f6f2]">{view.myHand.length}</strong> cards
            </span>
            <span className="text-[11px] text-zinc-400">
              {view.winner
                ? "Game complete"
                : view.isMyTurn
                  ? view.drawnCardId
                    ? "Play your drawn card or pass"
                    : "Tap a glowing card or draw"
                  : `Waiting for ${partnerName}…`}
            </span>
          </div>

          <div className="flex items-end justify-start sm:justify-center gap-2 overflow-x-auto pb-3 pt-4 px-2 scrollbar-none">
            {view.myHand.map((card) => {
              const allowedByDrawn = !view.drawnCardId || view.drawnCardId === card.id;
              const playable =
                !view.winner &&
                view.isMyTurn &&
                allowedByDrawn &&
                canPlayUnoCard(card, view.discardTop, view.activeColor);
              return (
                <UnoCardView
                  key={card.id}
                  card={card}
                  playable={playable}
                  onClick={playable ? () => handleCardClick(card) : undefined}
                />
              );
            })}
          </div>
        </div>

        {/* Wild Color Picker Modal */}
        <AnimatePresence>
          {pendingWildCardId && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-30 bg-[#07080b]/82 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div className="rounded-3xl bg-[#12141c] border border-white/15 p-6 shadow-2xl space-y-4 text-center max-w-xs w-full">
                <p className="text-xs uppercase tracking-[0.2em] text-zinc-300">
                  Choose Active Color
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { color: "red", label: "Crimson", cls: "bg-rose-500 hover:bg-rose-400" },
                      { color: "yellow", label: "Amber", cls: "bg-amber-400 hover:bg-amber-300 text-zinc-900" },
                      { color: "green", label: "Emerald", cls: "bg-emerald-500 hover:bg-emerald-400" },
                      { color: "blue", label: "Cobalt", cls: "bg-sky-500 hover:bg-sky-400" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.color}
                      type="button"
                      onClick={() =>
                        void sendUnoAction({
                          kind: "play",
                          cardId: pendingWildCardId,
                          chosenColor: opt.color,
                        })
                      }
                      className={`${opt.cls} py-3.5 rounded-2xl text-xs font-bold tracking-wide transition-transform active:scale-95`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPendingWildCardId(null)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Winner Overlay */}
        <AnimatePresence>
          {view.winner && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-40 bg-[#07080b]/86 backdrop-blur-sm flex items-center justify-center p-6"
            >
              <div className="text-center space-y-4">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-400/15 border border-sky-400/30 flex items-center justify-center">
                  <Crown className="w-8 h-8 text-sky-200" />
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-sky-200/80">
                    Out of Cards!
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-serif font-light text-[#f7f6f2] mt-1">
                    {view.winner === view.mySeat ? "UNO Victory! You Won!" : `${partnerName} Won!`}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleNewGame}
                  disabled={resetting}
                  className="px-6 py-2.5 rounded-full bg-[#f7f6f2] text-[#07080b] text-xs font-semibold hover:bg-white transition-all"
                >
                  {resetting ? "Dealing…" : "Deal Again"}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

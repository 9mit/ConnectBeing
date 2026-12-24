"use server";

import { randomInt } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { gameSessions, onboardingProfiles } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireActiveCouple } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { createPartnerNotification } from "@/lib/notifications";
import { redis } from "@/lib/redis";
import { rateLimitOrThrow } from "@/lib/security";
import type {
  GameScoreboard,
  GameSessionDTO,
  GameType,
} from "@/lib/games/types";
import {
  applyChessMove,
  applyChessTimeout,
  createInitialChessState,
  getChessClocks,
  getChessTurnUserId,
  getChessWinnerUserId,
  type ChessPieceType,
  type ChessState,
} from "@/lib/games/chess";
import {
  applyLudoMove,
  applyLudoRoll,
  createInitialLudoState,
  getLudoTurnUserId,
  getLudoWinnerUserId,
  type LudoState,
} from "@/lib/games/ludo";
import {
  applySnakesRoll,
  createInitialSnakesState,
  getSnakesTurnUserId,
  getSnakesWinnerUserId,
  type SnakesState,
} from "@/lib/games/snakes";
import {
  applyUnoCall,
  applyUnoCatch,
  applyUnoDrawCard,
  applyUnoPass,
  applyUnoPlayCard,
  createInitialUnoState,
  getUnoTurnUserId,
  getUnoWinnerUserId,
  projectUnoStateForUser,
  type UnoColor,
  type UnoState,
} from "@/lib/games/uno";

const gameTypeSchema = z.enum(["chess", "ludo", "snakes", "uno"]);

const getOrCreateSchema = z.object({
  gameType: gameTypeSchema,
  forceNew: z.boolean().optional(),
  swapSides: z.boolean().optional(),
});

const sessionIdSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
});

const syncActiveGameSchema = z.object({
  gameType: gameTypeSchema,
  knownSessionId: z.string().trim().min(1).max(128).optional(),
  knownVersion: z.number().int().min(0).optional(),
});

const moveActionSchema = z.discriminatedUnion("gameType", [
  z.object({
    gameType: z.literal("chess"),
    sessionId: z.string().trim().min(1).max(128),
    expectedVersion: z.number().int().min(1),
    move: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("move"),
        from: z.string().regex(/^[a-h][1-8]$/),
        to: z.string().regex(/^[a-h][1-8]$/),
        promotion: z.enum(["q", "r", "b", "n"]).optional(),
      }),
      z.object({ kind: z.literal("resign") }),
      z.object({ kind: z.literal("offer_draw") }),
      z.object({ kind: z.literal("accept_draw") }),
      z.object({ kind: z.literal("decline_draw") }),
      z.object({ kind: z.literal("timeout") }),
    ]),
  }),
  z.object({
    gameType: z.literal("ludo"),
    sessionId: z.string().trim().min(1).max(128),
    expectedVersion: z.number().int().min(1),
    move: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("roll") }),
      z.object({ kind: z.literal("move"), tokenIdx: z.number().int().min(0).max(3) }),
    ]),
  }),
  z.object({
    gameType: z.literal("snakes"),
    sessionId: z.string().trim().min(1).max(128),
    expectedVersion: z.number().int().min(1),
    move: z.object({ kind: z.literal("roll") }),
  }),
  z.object({
    gameType: z.literal("uno"),
    sessionId: z.string().trim().min(1).max(128),
    expectedVersion: z.number().int().min(1),
    move: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("play"),
        cardId: z.string().trim().min(1).max(64),
        chosenColor: z.enum(["red", "yellow", "green", "blue"]).optional(),
      }),
      z.object({ kind: z.literal("draw") }),
      z.object({ kind: z.literal("pass") }),
      z.object({ kind: z.literal("uno") }),
      z.object({ kind: z.literal("catch") }),
    ]),
  }),
]);

function cryptoRandomFloat(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function cryptoDice(): number {
  return randomInt(1, 7);
}

function toDto(
  row: typeof gameSessions.$inferSelect,
  viewerUserId: string,
): GameSessionDTO {
  const projectedState =
    row.gameType === "uno"
      ? (projectUnoStateForUser(
          row.state as unknown as UnoState,
          viewerUserId,
        ) as unknown as Record<string, unknown>)
      : (row.state as Record<string, unknown>);

  return {
    id: row.id,
    coupleId: row.coupleId,
    gameType: row.gameType,
    status: row.status,
    playerAId: row.playerAId,
    playerBId: row.playerBId,
    currentTurnUserId: row.currentTurnUserId,
    winnerUserId: row.winnerUserId,
    state: projectedState,
    version: row.version,
    moveCount: row.moveCount,
    lastMoveAt: row.lastMoveAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildInitialState(
  gameType: GameType,
  playerAId: string,
  playerBId: string,
): Record<string, unknown> {
  switch (gameType) {
    case "chess":
      return createInitialChessState(playerAId, playerBId) as unknown as Record<string, unknown>;
    case "ludo":
      return createInitialLudoState(playerAId, playerBId) as unknown as Record<string, unknown>;
    case "snakes":
      return createInitialSnakesState(playerAId, playerBId) as unknown as Record<string, unknown>;
    case "uno":
      return createInitialUnoState(
        playerAId,
        playerBId,
        cryptoRandomFloat,
      ) as unknown as Record<string, unknown>;
  }
}

const GAME_DISPLAY_NAMES: Record<GameType, string> = {
  chess: "Chess",
  ludo: "Ludo",
  snakes: "Snakes & Ladders",
  uno: "Uno",
};

/**
 * Fetch couple-wide arcade scoreboard and active sessions to resume.
 */
export async function getGamesScoreboardAction(): Promise<
  ActionResult<{ scoreboard: GameScoreboard; partnerName: string }>
> {
  try {
    const { user, couple } = await requireActiveCouple();
    const partnerId = couple.userAId === user.id ? couple.userBId : couple.userAId;

    const [sessions, partnerProfile] = await Promise.all([
      db.query.gameSessions.findMany({
        where: eq(gameSessions.coupleId, couple.id),
        orderBy: [desc(gameSessions.updatedAt)],
        limit: 200,
      }),
      db.query.onboardingProfiles.findFirst({
        where: eq(onboardingProfiles.userId, partnerId),
      }),
    ]);

    const totals: GameScoreboard["totals"] = {
      chess: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
      ludo: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
      snakes: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
      uno: { myWins: 0, partnerWins: 0, draws: 0, played: 0 },
    };

    let overallMyWins = 0;
    let overallPartnerWins = 0;
    let overallDraws = 0;
    let totalPlayed = 0;

    const activeSessions: GameScoreboard["activeSessions"] = [];

    for (const s of sessions) {
      if (s.status === "active") {
        activeSessions.push({
          id: s.id,
          gameType: s.gameType,
          currentTurnUserId: s.currentTurnUserId,
          moveCount: s.moveCount,
          updatedAt: s.updatedAt.toISOString(),
        });
      } else if (s.status === "completed") {
        totals[s.gameType].played++;
        totalPlayed++;
        if (!s.winnerUserId) {
          totals[s.gameType].draws++;
          overallDraws++;
        } else if (s.winnerUserId === user.id) {
          totals[s.gameType].myWins++;
          overallMyWins++;
        } else {
          totals[s.gameType].partnerWins++;
          overallPartnerWins++;
        }
      }
    }

    return ok({
      scoreboard: {
        totals,
        overallMyWins,
        overallPartnerWins,
        overallDraws,
        totalPlayed,
        activeSessions,
      },
      partnerName: partnerProfile?.name?.trim() || "Partner",
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Resume the couple's active game session for a given game type, or start a new one.
 */
export async function getOrCreateGameSessionAction(
  input: unknown,
): Promise<ActionResult<{ session: GameSessionDTO; created: boolean }>> {
  try {
    const parsed = getOrCreateSchema.parse(input);
    const { user, couple } = await requireActiveCouple();

    await rateLimitOrThrow({
      key: `rl:games:create:${user.id}`,
      limit: 30,
      windowSeconds: 60,
      message: "Please wait a moment before starting another game.",
    });

    if (!parsed.forceNew) {
      const existing = await db.query.gameSessions.findFirst({
        where: and(
          eq(gameSessions.coupleId, couple.id),
          eq(gameSessions.gameType, parsed.gameType),
          eq(gameSessions.status, "active"),
        ),
        orderBy: [desc(gameSessions.updatedAt)],
      });
      if (existing) {
        return ok({ session: toDto(existing, user.id), created: false });
      }
    } else {
      // Mark previous active sessions of this game type abandoned for clean rematch history
      await db
        .update(gameSessions)
        .set({ status: "abandoned", updatedAt: new Date() })
        .where(
          and(
            eq(gameSessions.coupleId, couple.id),
            eq(gameSessions.gameType, parsed.gameType),
            eq(gameSessions.status, "active"),
          ),
        );
    }

    const partnerId = couple.userAId === user.id ? couple.userBId : couple.userAId;
    const playerAId = parsed.swapSides ? partnerId : user.id;
    const playerBId = parsed.swapSides ? user.id : partnerId;

    const initialState = buildInitialState(parsed.gameType, playerAId, playerBId);
    const now = new Date();
    const id = createId();

    const [created] = await db
      .insert(gameSessions)
      .values({
        id,
        coupleId: couple.id,
        gameType: parsed.gameType,
        status: "active",
        playerAId,
        playerBId,
        currentTurnUserId: playerAId,
        winnerUserId: null,
        state: initialState,
        version: 1,
        moveCount: 0,
        lastMoveAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    // Gentle non-blocking invite notification to partner
    const myProfile = await db.query.onboardingProfiles.findFirst({
      where: eq(onboardingProfiles.userId, user.id),
    });
    const myName = myProfile?.name?.trim() || "Your partner";

    void createPartnerNotification({
      coupleId: couple.id,
      senderUserId: user.id,
      partnerUserId: partnerId,
      title: `🎮 ${GAME_DISPLAY_NAMES[parsed.gameType]} Match`,
      body: `${myName} invited you to play ${GAME_DISPLAY_NAMES[parsed.gameType]}!`,
      kind: "general",
      link: `/games/${parsed.gameType}`,
    }).catch(() => {});

    return ok({ session: toDto(created, user.id), created: true });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Fetch authoritative (and redacted for Uno) state for a single game session.
 */
export async function getGameSessionAction(
  input: unknown,
): Promise<ActionResult<{ session: GameSessionDTO }>> {
  try {
    const parsed = sessionIdSchema.parse(input);
    const { user, couple } = await requireActiveCouple();

    const row = await db.query.gameSessions.findFirst({
      where: and(
        eq(gameSessions.id, parsed.sessionId),
        eq(gameSessions.coupleId, couple.id),
      ),
    });

    if (!row) {
      throw new AppError("NOT_FOUND", "Game session not found.", 404);
    }

    return ok({ session: toDto(row, user.id) });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Lightweight, reliable hybrid sync + room presence heartbeat.
 * Always resolves the couple's latest ACTIVE session (never stalls on abandoned rematches)
 * and tracks room presence via Redis so partner status works even if Realtime private sockets drop.
 */
export async function syncActiveGameAction(
  input: unknown,
): Promise<
  ActionResult<{
    changed: boolean;
    session: GameSessionDTO | null;
    partnerPresent: boolean;
  }>
> {
  try {
    const parsed = syncActiveGameSchema.parse(input);
    const { user, couple } = await requireActiveCouple();
    const partnerId = couple.userAId === user.id ? couple.userBId : couple.userAId;

    const myKey = `game:here:${couple.id}:${parsed.gameType}:${user.id}`;
    const partnerKey = `game:here:${couple.id}:${parsed.gameType}:${partnerId}`;

    // Run Redis heartbeat/read and DB active-session lookup in parallel with tight timeout on Redis
    const [, partnerVal, latest] = await Promise.all([
      Promise.race([
        redis.set(myKey, "1", { ex: 14 }).catch(() => null),
        new Promise((r) => setTimeout(() => r(null), 900)),
      ]),
      Promise.race([
        redis.get(partnerKey).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), 900)),
      ]),
      db.query.gameSessions.findFirst({
        where: and(
          eq(gameSessions.coupleId, couple.id),
          eq(gameSessions.gameType, parsed.gameType),
          eq(gameSessions.status, "active"),
        ),
        orderBy: [desc(gameSessions.updatedAt)],
      }),
    ]);

    const partnerPresent = Boolean(partnerVal);

    if (latest && latest.gameType === "chess") {
      const cs = latest.state as unknown as ChessState;
      const timedOut = applyChessTimeout(cs, Date.now());
      if (timedOut) {
        const now = new Date();
        const [finalized] = await db
          .update(gameSessions)
          .set({
            state: timedOut as unknown as Record<string, unknown>,
            currentTurnUserId: null,
            winnerUserId: getChessWinnerUserId(timedOut),
            status: "completed",
            version: sql`${gameSessions.version} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(gameSessions.id, latest.id),
              eq(gameSessions.coupleId, couple.id),
              eq(gameSessions.version, latest.version),
            ),
          )
          .returning();
        if (finalized) {
          return ok({
            changed: true,
            session: toDto(finalized, user.id),
            partnerPresent,
          });
        }
      }
    }

    if (!latest) {
      // Check if the previously known session just finished (completed) so winner overlay appears!
      if (parsed.knownSessionId) {
        const prev = await db.query.gameSessions.findFirst({
          where: and(
            eq(gameSessions.id, parsed.knownSessionId),
            eq(gameSessions.coupleId, couple.id),
          ),
        });
        if (prev && (prev.version !== parsed.knownVersion || prev.status === "completed")) {
          return ok({
            changed: true,
            session: toDto(prev, user.id),
            partnerPresent,
          });
        }
      }
      return ok({ changed: false, session: null, partnerPresent });
    }

    if (
      latest.id === parsed.knownSessionId &&
      latest.version === parsed.knownVersion
    ) {
      return ok({ changed: false, session: null, partnerPresent });
    }

    return ok({
      changed: true,
      session: toDto(latest, user.id),
      partnerPresent,
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Server-authoritative move execution with strict rule enforcement + optimistic concurrency.
 */
export async function submitGameMoveAction(
  input: unknown,
): Promise<ActionResult<{ session: GameSessionDTO; isSecretState: boolean }>> {
  try {
    const parsed = moveActionSchema.parse(input);
    const { user, couple } = await requireActiveCouple();

    const [, row] = await Promise.all([
      rateLimitOrThrow({
        key: `rl:games:move:${user.id}`,
        limit: 120,
        windowSeconds: 60,
        message: "Moving too fast — take a breath!",
      }),
      db.query.gameSessions.findFirst({
        where: and(
          eq(gameSessions.id, parsed.sessionId),
          eq(gameSessions.coupleId, couple.id),
        ),
      }),
    ]);

    if (!row) {
      throw new AppError("NOT_FOUND", "Game session not found.", 404);
    }
    if (row.gameType !== parsed.gameType) {
      throw new AppError("VALIDATION_ERROR", "Game type mismatch.", 400);
    }
    if (row.status !== "active") {
      throw new AppError("CONFLICT", "This game has already ended.", 409);
    }
    if (row.version !== parsed.expectedVersion) {
      // Return current state so client reconciles cleanly without losing sync
      return ok({
        session: toDto(row, user.id),
        isSecretState: row.gameType === "uno",
      });
    }

    let nextState: Record<string, unknown>;
    let nextTurnUserId: string | null = row.currentTurnUserId;
    let nextWinnerUserId: string | null = row.winnerUserId;
    let nextStatus: "active" | "completed" = "active";

    if (parsed.gameType === "chess") {
      const state = row.state as unknown as ChessState;
      const mv = parsed.move;
      const nowMs = Date.now();
      if (mv.kind === "timeout") {
        const timedOut = applyChessTimeout(state, nowMs);
        if (!timedOut) {
          // Clock hasn't expired on the authoritative server clock yet
          return ok({
            session: toDto(row, user.id),
            isSecretState: false,
          });
        }
        nextState = timedOut as unknown as Record<string, unknown>;
        nextTurnUserId = null;
        nextWinnerUserId = getChessWinnerUserId(timedOut);
        nextStatus = "completed";
      } else if (mv.kind === "move") {
        const timedOut = applyChessTimeout(state, nowMs);
        if (timedOut) {
          nextState = timedOut as unknown as Record<string, unknown>;
          nextTurnUserId = null;
          nextWinnerUserId = getChessWinnerUserId(timedOut);
          nextStatus = "completed";
        } else {
          const res = applyChessMove(
            state,
            user.id,
            mv.from,
            mv.to,
            mv.promotion as ChessPieceType | undefined,
            nowMs,
          );
          if (!res.ok) throw new AppError("VALIDATION_ERROR", res.error, 400);
          nextState = res.state as unknown as Record<string, unknown>;
          nextTurnUserId = getChessTurnUserId(res.state);
          nextWinnerUserId = getChessWinnerUserId(res.state);
          if (res.state.result) nextStatus = "completed";
        }
      } else if (mv.kind === "resign") {
        const clocks = getChessClocks(state, nowMs);
        const winner = user.id === state.whiteUserId ? "black_wins" : "white_wins";
        const updated: ChessState = {
          ...state,
          whiteTimeMs: clocks.whiteTimeMs,
          blackTimeMs: clocks.blackTimeMs,
          clockStartedAt: null,
          result: winner,
          resignedBy: user.id,
          drawOfferBy: null,
        };
        nextState = updated as unknown as Record<string, unknown>;
        nextTurnUserId = null;
        nextWinnerUserId = getChessWinnerUserId(updated);
        nextStatus = "completed";
      } else if (mv.kind === "offer_draw") {
        const updated: ChessState = { ...state, drawOfferBy: user.id };
        nextState = updated as unknown as Record<string, unknown>;
      } else if (mv.kind === "accept_draw") {
        if (!state.drawOfferBy || state.drawOfferBy === user.id) {
          throw new AppError("VALIDATION_ERROR", "No draw offer to accept.", 400);
        }
        const clocks = getChessClocks(state, nowMs);
        const updated: ChessState = {
          ...state,
          whiteTimeMs: clocks.whiteTimeMs,
          blackTimeMs: clocks.blackTimeMs,
          clockStartedAt: null,
          result: "draw_agreement",
          drawOfferBy: null,
        };
        nextState = updated as unknown as Record<string, unknown>;
        nextTurnUserId = null;
        nextWinnerUserId = null;
        nextStatus = "completed";
      } else {
        const updated: ChessState = { ...state, drawOfferBy: null };
        nextState = updated as unknown as Record<string, unknown>;
      }
    } else if (parsed.gameType === "ludo") {
      const state = row.state as unknown as LudoState;
      const mv = parsed.move;
      const res =
        mv.kind === "roll"
          ? applyLudoRoll(state, user.id, cryptoDice())
          : applyLudoMove(state, user.id, mv.tokenIdx);
      if (!res.ok) throw new AppError("VALIDATION_ERROR", res.error, 400);
      nextState = res.state as unknown as Record<string, unknown>;
      nextTurnUserId = getLudoTurnUserId(res.state);
      nextWinnerUserId = getLudoWinnerUserId(res.state);
      if (res.state.phase === "over") nextStatus = "completed";
    } else if (parsed.gameType === "snakes") {
      const state = row.state as unknown as SnakesState;
      const res = applySnakesRoll(state, user.id, cryptoDice());
      if (!res.ok) throw new AppError("VALIDATION_ERROR", res.error, 400);
      nextState = res.state as unknown as Record<string, unknown>;
      nextTurnUserId = getSnakesTurnUserId(res.state);
      nextWinnerUserId = getSnakesWinnerUserId(res.state);
      if (res.state.winner) nextStatus = "completed";
    } else {
      const state = row.state as unknown as UnoState;
      const mv = parsed.move;
      let res: { ok: true; state: UnoState } | { ok: false; error: string };
      if (mv.kind === "play") {
        res = applyUnoPlayCard(
          state,
          user.id,
          mv.cardId,
          mv.chosenColor as UnoColor | undefined,
          cryptoRandomFloat,
        );
      } else if (mv.kind === "draw") {
        res = applyUnoDrawCard(state, user.id, cryptoRandomFloat);
      } else if (mv.kind === "pass") {
        res = applyUnoPass(state, user.id);
      } else if (mv.kind === "uno") {
        res = applyUnoCall(state, user.id);
      } else {
        res = applyUnoCatch(state, user.id, cryptoRandomFloat);
      }
      if (!res.ok) throw new AppError("VALIDATION_ERROR", res.error, 400);
      nextState = res.state as unknown as Record<string, unknown>;
      nextTurnUserId = getUnoTurnUserId(res.state);
      nextWinnerUserId = getUnoWinnerUserId(res.state);
      if (res.state.winner) nextStatus = "completed";
    }

    const now = new Date();
    const [updated] = await db
      .update(gameSessions)
      .set({
        state: nextState,
        currentTurnUserId: nextTurnUserId,
        winnerUserId: nextWinnerUserId,
        status: nextStatus,
        version: sql`${gameSessions.version} + 1`,
        moveCount: sql`${gameSessions.moveCount} + 1`,
        lastMoveAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(gameSessions.id, row.id),
          eq(gameSessions.coupleId, couple.id),
          eq(gameSessions.version, parsed.expectedVersion),
        ),
      )
      .returning();

    if (!updated) {
      // Concurrent move won the race — return latest authoritative state cleanly
      const fresh = await db.query.gameSessions.findFirst({
        where: and(
          eq(gameSessions.id, row.id),
          eq(gameSessions.coupleId, couple.id),
        ),
      });
      if (!fresh) throw new AppError("NOT_FOUND", "Game session not found.", 404);
      return ok({
        session: toDto(fresh, user.id),
        isSecretState: fresh.gameType === "uno",
      });
    }

    if (nextStatus === "completed") {
      const partnerId = couple.userAId === user.id ? couple.userBId : couple.userAId;
      void createPartnerNotification({
        coupleId: couple.id,
        senderUserId: user.id,
        partnerUserId: partnerId,
        title: `🏆 ${GAME_DISPLAY_NAMES[parsed.gameType]} Complete`,
        body: nextWinnerUserId
          ? `Your ${GAME_DISPLAY_NAMES[parsed.gameType]} match just finished! Ready for a rematch?`
          : `Your ${GAME_DISPLAY_NAMES[parsed.gameType]} match ended in a draw!`,
        kind: "general",
        link: `/games/${parsed.gameType}`,
      }).catch(() => {});
    }

    return ok({
      session: toDto(updated, user.id),
      isSecretState: updated.gameType === "uno",
    });
  } catch (e) {
    return fail(e);
  }
}

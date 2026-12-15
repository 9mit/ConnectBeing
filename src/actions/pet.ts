"use server";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { couples, roomCustomizations } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireActiveCouple } from "@/lib/auth";
import { petStateFromScore } from "@/lib/date-ist";
import { getEngagementScore } from "@/lib/engagement";
import { createId } from "@/lib/ids";
import {
  applyPetCareAction,
  applyTimeDecay,
  buildPetDTO,
  parseStoredPetProfile,
  type PetDTO,
  type StoredPetProfile,
} from "@/lib/pet/pet-engine";
import { rateLimitOrThrow } from "@/lib/security";
import {
  petCareActionSchema,
  renamePetSchema,
  updatePetPreferencesSchema,
} from "@/lib/validations";

async function readRoomAndPet(coupleId: string): Promise<{
  roomId: string | null;
  decor: Record<string, unknown>;
  stored: StoredPetProfile;
}> {
  const room = await db.query.roomCustomizations.findFirst({
    where: eq(roomCustomizations.coupleId, coupleId),
  });
  const decor =
    room?.decor && typeof room.decor === "object"
      ? (room.decor as Record<string, unknown>)
      : {};
  return {
    roomId: room?.id ?? null,
    decor,
    stored: parseStoredPetProfile(decor.pet),
  };
}

async function writeStoredPet(
  coupleId: string,
  roomId: string | null,
  decor: Record<string, unknown>,
  pet: StoredPetProfile,
): Promise<void> {
  const nextDecor = { ...decor, pet };
  if (!roomId) {
    await db.insert(roomCustomizations).values({
      id: createId(),
      coupleId,
      theme: "rose-dusk",
      decor: nextDecor,
    });
  } else {
    await db
      .update(roomCustomizations)
      .set({
        decor: nextDecor,
        updatedAt: new Date(),
      })
      .where(eq(roomCustomizations.id, roomId));
  }
}

export async function getPetStateAction(): Promise<ActionResult<PetDTO>> {
  try {
    const { couple } = await requireActiveCouple();
    const [score, roomPet] = await Promise.all([
      getEngagementScore(couple.id),
      readRoomAndPet(couple.id),
    ]);

    const liveState = petStateFromScore(score);
    if (couple.petState !== liveState) {
      await db
        .update(couples)
        .set({ petState: liveState })
        .where(eq(couples.id, couple.id));
    }

    return ok(
      buildPetDTO({
        petName: couple.petName,
        coupleState: liveState,
        score,
        stored: roomPet.stored,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}

export async function renamePetAction(
  input: unknown,
): Promise<ActionResult<{ petName: string }>> {
  try {
    const parsed = renamePetSchema.parse(input);
    const { couple } = await requireActiveCouple();

    await rateLimitOrThrow({
      key: `rl:pet:rename:${couple.id}`,
      limit: 10,
      windowSeconds: 60 * 15,
      message: "Too many rename attempts. Please wait.",
    });

    await db
      .update(couples)
      .set({ petName: parsed.petName })
      .where(eq(couples.id, couple.id));

    return ok({ petName: parsed.petName });
  } catch (e) {
    return fail(e);
  }
}

export async function updatePetPreferencesAction(
  input: unknown,
): Promise<ActionResult<PetDTO>> {
  try {
    const parsed = updatePetPreferencesSchema.parse(input);
    const { couple } = await requireActiveCouple();

    await rateLimitOrThrow({
      key: `rl:pet:prefs:${couple.id}`,
      limit: 40,
      windowSeconds: 60 * 5,
      message: "Updating companion too quickly. Please wait a moment.",
    });

    const [score, roomPet] = await Promise.all([
      getEngagementScore(couple.id),
      readRoomAndPet(couple.id),
    ]);
    const liveState = petStateFromScore(score);
    const current = applyTimeDecay(roomPet.stored);

    const nextStored: StoredPetProfile = {
      ...current,
      ...(parsed.species ? { species: parsed.species } : {}),
      ...(parsed.enabledOnScreen !== undefined
        ? { enabledOnScreen: parsed.enabledOnScreen }
        : {}),
      lastCareAt: new Date().toISOString(),
      lastInteractionNote: parsed.species
        ? `${couple.petName} stepped into a new 3D form!`
        : parsed.enabledOnScreen === true
          ? `${couple.petName} hopped onto your screen!`
          : parsed.enabledOnScreen === false
            ? `${couple.petName} returned to the sanctuary habitat.`
            : current.lastInteractionNote,
    };

    await writeStoredPet(couple.id, roomPet.roomId, roomPet.decor, nextStored);

    return ok(
      buildPetDTO({
        petName: couple.petName,
        coupleState: liveState,
        score,
        stored: nextStored,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}

export async function interactWithPetAction(
  input: unknown,
): Promise<ActionResult<{ pet: PetDTO; feedback: string }>> {
  try {
    const parsed = petCareActionSchema.parse(input);
    const { couple } = await requireActiveCouple();

    await rateLimitOrThrow({
      key: `rl:pet:care:${couple.id}`,
      limit: 80,
      windowSeconds: 60 * 5,
      message: "Give your companion a brief breather before the next interaction.",
    });

    const [score, roomPet] = await Promise.all([
      getEngagementScore(couple.id),
      readRoomAndPet(couple.id),
    ]);
    const liveState = petStateFromScore(score);
    const decayed = applyTimeDecay(roomPet.stored);

    const { next, feedback } = applyPetCareAction(
      decayed,
      parsed.action,
      couple.petName,
    );

    await writeStoredPet(couple.id, roomPet.roomId, roomPet.decor, next);

    return ok({
      pet: buildPetDTO({
        petName: couple.petName,
        coupleState: liveState,
        score,
        stored: next,
      }),
      feedback,
    });
  } catch (e) {
    return fail(e);
  }
}

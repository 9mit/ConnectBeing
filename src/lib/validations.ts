import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .email("Enter a valid email address.")
  .max(320, "Email is too long.");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password is too long.");

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  inviteToken: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (val) => !val || /^[a-f0-9]{64}$/i.test(val),
      { message: "Invalid invite token" },
    ),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const updatePasswordSchema = z.object({
  password: passwordSchema,
});

export const onboardingSchema = z.object({
  name: z.string().trim().min(1).max(80),
  age: z.coerce.number().int().min(18, "You must be at least 18 years old").max(120),
  gender: z.string().trim().min(1).max(40),
  countryCode: z.string().trim().length(2).toUpperCase().default("IN"),
  hobbies: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  selfDescription: z.string().trim().min(1).max(500),
  partnerExpectation: z.string().trim().min(1).max(500),
  loveLanguages: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
});

export const sendMessageSchema = z.object({
  // Client must encrypt; server stores ciphertext only
  content: z
    .string()
    .trim()
    .min(1)
    .max(32768)
    .regex(/^(?:e2ee:v2:|e2ee:v1:)/, "Messages must be end-to-end encrypted."),
  clientMsgId: z.string().trim().min(8).max(64).optional(),
});

export const submitVerificationCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-HJKMNP-TV-Z]{8}$/i, "Enter the 8-character code"),
});

export const moodSchema = z.object({
  mood: z.enum(["happy", "cuddles", "space", "excited", "low"]),
  note: z.string().trim().max(200).optional(),
});

export const renamePetSchema = z.object({
  petName: z.string().trim().min(1).max(40),
});

export const updatePetPreferencesSchema = z.object({
  species: z.enum(["panda", "kitten", "penguin", "puppy"]).optional(),
  enabledOnScreen: z.boolean().optional(),
});

export const petCareActionSchema = z.object({
  action: z.enum([
    "pet",
    "feed",
    "play",
    "sleep",
    "tease",
    "rough_toss",
    "gentle_drop",
  ]),
});

export const quizAnswerSchema = z.object({
  questionSetId: z.string().min(1),
  answers: z.array(z.string().min(1)).min(1).max(20),
});

export const memoryMetaSchema = z.object({
  storageKey: z.string().min(1).max(500),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  caption: z.string().trim().max(300).optional(),
  takenAt: z
    .string()
    .refine((val) => !isNaN(new Date(val).getTime()), {
      message: "Please provide a valid date.",
    }),
  eventLabel: z.string().trim().max(80).optional(),
});

export const ephemeralConfirmSchema = z.object({
  storageKey: z.string().min(1).max(500),
  mimeType: z.enum([
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/octet-stream",
  ]),
  encrypted: z.boolean().optional(),
});

export const viewEphemeralSchema = z.object({
  mediaId: z.string().min(1),
});

export const quizQuestionSchema = z.object({
  index: z.number().int().min(0).max(2),
  question: z.string().min(1),
  correct_answer: z.string().min(1),
  distractors: z.array(z.string().min(1)).length(3),
});

export const quizArraySchema = z.array(quizQuestionSchema).length(3);

export const personaSchema = z.object({
  archetype: z.enum(["challenge", "nurture", "adventure"]),
  strengths: z.array(z.string()).min(1).max(5),
  growth_areas: z.array(z.string()).min(1).max(5),
  suggested_theme: z.enum(["rose", "violet", "amber", "sky"]),
  daily_task_style: z.enum(["challenge", "nurture", "adventure"]),
});

export const createWatchSessionSchema = z.object({
  provider: z.string().trim().min(1, "Please select a streaming provider.").max(50),
  title: z.string().trim().min(1, "Please enter a movie or show title.").max(100),
  posterUrl: z.string().trim().max(2048).optional().nullable(),
  scheduledFor: z
    .string()
    .optional()
    .nullable()
    .refine(
      (val) => !val || !isNaN(new Date(val).getTime()),
      { message: "Please provide a valid date and time." },
    ),
  invitationMessage: z
    .string()
    .trim()
    .max(300, "Invitation message must be 300 characters or less.")
    .optional()
    .nullable(),
  theme: z.string().trim().max(50).optional().nullable(),
});

export const watchSessionMessageSchema = z.object({
  sessionId: z.string().min(1),
  // Whispers in theater room must be end-to-end encrypted
  content: z
    .string()
    .trim()
    .min(1)
    .max(32768)
    .regex(/^(?:e2ee:v2:|e2ee:v1:)/, "Whispers must be end-to-end encrypted."),
  playbackPosition: z.number().int().min(0).nullish(),
});

export const watchEventSchema = z.object({
  sessionId: z.string().min(1),
  eventType: z.enum(["play", "pause", "seek"]),
  playbackPosition: z.number().min(0), // Can be float for precise sync
});

// ---------------------------------------------------------------------------
// Doodle schemas
// ---------------------------------------------------------------------------

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const doodlePointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const doodleStrokeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  userId: z.string().trim().min(1).max(64),
  tool: z.enum(["pen", "highlighter", "eraser"]),
  color: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, "Color must be a valid hex string (e.g. #f7f6f2)"),
  width: z.number().min(1).max(100),
  points: z.array(doodlePointSchema).min(1).max(5000),
  createdAt: z.number().optional(),
});

export const saveDoodleCanvasSchema = z.object({
  strokes: z.array(doodleStrokeSchema).max(2000),
  snapshot: z.string().max(1000000).optional().nullable(),
});

export const clearDoodleCanvasSchema = z.object({
  confirmed: z.literal(true),
});



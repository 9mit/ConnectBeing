-- Migration: 0015_couple_games.sql
-- Real-time multiplayer couple games (Ludo, Chess, Snakes & Ladders, Uno)
-- Plus RLS hardening: scope quiz_questions to couple members only and allow games realtime topic.

DO $$ BEGIN
  CREATE TYPE "public"."game_type" AS ENUM('ludo', 'chess', 'snakes', 'uno');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."game_status" AS ENUM('active', 'completed', 'abandoned');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "game_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "couple_id" text NOT NULL REFERENCES "couples"("id") ON DELETE cascade,
  "game_type" "game_type" NOT NULL,
  "status" "game_status" DEFAULT 'active' NOT NULL,
  "player_a_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "player_b_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "current_turn_user_id" text REFERENCES "users"("id") ON DELETE set null,
  "winner_user_id" text REFERENCES "users"("id") ON DELETE set null,
  "state" jsonb NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "move_count" integer DEFAULT 0 NOT NULL,
  "last_move_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "game_sessions_couple_type_status_idx"
  ON "game_sessions" ("couple_id", "game_type", "status");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "game_sessions_couple_updated_idx"
  ON "game_sessions" ("couple_id", "updated_at");
--> statement-breakpoint

-- Strict deny-by-default RLS: game_sessions holds authoritative state including
-- hidden Uno hands and draw pile order, so PostgREST must never expose raw rows.
-- All reads/mutations go strictly through Server Actions that redact hidden state.
ALTER TABLE "game_sessions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "game_sessions" FROM anon, authenticated;
--> statement-breakpoint

-- Security fix: quiz_questions previously used USING (true) in 0006_rls_all_tables.sql.
-- Scope it strictly to the owning couple so no cross-couple data leak is possible.
DROP POLICY IF EXISTS quiz_questions_select_auth ON "quiz_questions";
DROP POLICY IF EXISTS quiz_questions_select_couple ON "quiz_questions";
CREATE POLICY quiz_questions_select_couple ON "quiz_questions"
  FOR SELECT TO authenticated
  USING (couple_id IN (SELECT public.madlove_user_couple_ids()));
--> statement-breakpoint

-- Allow authorized private Realtime channel for couple games: couple:{coupleId}:games
CREATE OR REPLACE FUNCTION public.madlove_realtime_couple_allowed()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE channel_topic text := realtime.topic(); session_id text;
BEGIN
  IF channel_topic ~ '^couple:[a-zA-Z0-9_-]+:(chat|call|location|presence|moods|doodle|games)$' THEN
    RETURN public.madlove_is_couple_member(split_part(channel_topic, ':', 2));
  END IF;
  IF channel_topic ~ '^room:[a-zA-Z0-9_-]+(:[a-zA-Z0-9_-]+)?$'
     OR channel_topic ~ '^room-(signaling|chat|presence|reactions):[a-zA-Z0-9_-]+$' THEN
    session_id := split_part(channel_topic, ':', 2);
    RETURN EXISTS (
      SELECT 1 FROM public.watch_sessions ws
      WHERE ws.id = session_id AND public.madlove_is_couple_member(ws.couple_id)
    );
  END IF;
  RETURN false;
END;
$$;

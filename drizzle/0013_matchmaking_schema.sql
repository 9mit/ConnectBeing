-- Restore schema omitted from earlier manual migrations.
DO $$ BEGIN CREATE TYPE "public"."connection_status" AS ENUM('connected', 'disconnected', 'blocked'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."matchmaking_action" AS ENUM('interested', 'passed', 'saved_later', 'blocked', 'reported'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."matchmaking_status" AS ENUM('active', 'paused', 'disabled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "matchmaking_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_a_id" text NOT NULL,
	"user_b_id" text NOT NULL,
	"status" "connection_status" DEFAULT 'connected' NOT NULL,
	"compatibility_score" integer DEFAULT 85 NOT NULL,
	"compatibility_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "matchmaking_interactions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"candidate_id" text NOT NULL,
	"action" "matchmaking_action" NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "matchmaking_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"sender_id" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "matchmaking_profiles" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"country_code" text DEFAULT 'IN' NOT NULL,
	"age" integer NOT NULL,
	"age_range_min" integer DEFAULT 18 NOT NULL,
	"age_range_max" integer DEFAULT 99 NOT NULL,
	"interests" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hobbies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"personality_traits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"communication_style" text DEFAULT 'thoughtful' NOT NULL,
	"relationship_goals" text DEFAULT 'meaningful_connection' NOT NULL,
	"lifestyle_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"conversation_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"behavioral_vector" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"matchmaking_enabled" boolean DEFAULT false NOT NULL,
	"matchmaking_paused" boolean DEFAULT false NOT NULL,
	"enabled_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"algorithm_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matchmaking_profiles_user_id_unique" UNIQUE("user_id")
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "matchmaking_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"reporter_id" text NOT NULL,
	"reported_user_id" text NOT NULL,
	"category" text NOT NULL,
	"details" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_connections" ADD CONSTRAINT "matchmaking_connections_user_a_id_users_id_fk" FOREIGN KEY ("user_a_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_connections" ADD CONSTRAINT "matchmaking_connections_user_b_id_users_id_fk" FOREIGN KEY ("user_b_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_interactions" ADD CONSTRAINT "matchmaking_interactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_interactions" ADD CONSTRAINT "matchmaking_interactions_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_messages" ADD CONSTRAINT "matchmaking_messages_connection_id_matchmaking_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."matchmaking_connections"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_messages" ADD CONSTRAINT "matchmaking_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_profiles" ADD CONSTRAINT "matchmaking_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_reports" ADD CONSTRAINT "matchmaking_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "matchmaking_reports" ADD CONSTRAINT "matchmaking_reports_reported_user_id_users_id_fk" FOREIGN KEY ("reported_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "matchmaking_connections_pair_idx" ON "matchmaking_connections" USING btree ("user_a_id","user_b_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_connections_user_a_idx" ON "matchmaking_connections" USING btree ("user_a_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_connections_user_b_idx" ON "matchmaking_connections" USING btree ("user_b_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "matchmaking_interactions_user_candidate_idx" ON "matchmaking_interactions" USING btree ("user_id","candidate_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_interactions_candidate_action_idx" ON "matchmaking_interactions" USING btree ("candidate_id","action");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_messages_connection_idx" ON "matchmaking_messages" USING btree ("connection_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_profiles_country_age_idx" ON "matchmaking_profiles" USING btree ("country_code","age");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_profiles_enabled_idx" ON "matchmaking_profiles" USING btree ("matchmaking_enabled","matchmaking_paused");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matchmaking_reports_reported_idx" ON "matchmaking_reports" USING btree ("reported_user_id");

--> statement-breakpoint
ALTER TABLE "matchmaking_connections" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "matchmaking_connections" FROM anon, authenticated;

--> statement-breakpoint
ALTER TABLE "matchmaking_interactions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "matchmaking_interactions" FROM anon, authenticated;

--> statement-breakpoint
ALTER TABLE "matchmaking_messages" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "matchmaking_messages" FROM anon, authenticated;

--> statement-breakpoint
ALTER TABLE "matchmaking_profiles" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "matchmaking_profiles" FROM anon, authenticated;

--> statement-breakpoint
ALTER TABLE "matchmaking_reports" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "matchmaking_reports" FROM anon, authenticated;

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "session_version" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "last_webhook_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messages_couple_cursor_idx" ON "messages" ("couple_id", "created_at", "id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.madlove_realtime_couple_allowed()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE channel_topic text := realtime.topic(); session_id text;
BEGIN
  IF channel_topic ~ '^couple:[a-zA-Z0-9_-]+:(chat|call|location|presence|moods|doodle)$' THEN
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

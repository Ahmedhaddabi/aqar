-- Per listing: when it can be seen (for the team and the WhatsApp agent, never on the website), links of photos next to the
-- links of videos, and its contract terms. Empty = the company's usual (viewing hours in Settings; 12 months, first month in
-- advance, the rest by cheques).
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "photo_links" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_days" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_start" integer;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_end" integer;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_by_team" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_note_ar" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "viewing_note_en" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "contract_min_months" integer;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "advance_months" integer;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "rest_payment" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "terms_ar" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "terms_en" text NOT NULL DEFAULT '';--> statement-breakpoint
-- The Google Maps link the team was given for the place, when it opens the place but tells no exact point.
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "map_url" text NOT NULL DEFAULT '';--> statement-breakpoint
-- Instagram posts (/p/…) are photos: they move to the photo links; reels and videos stay where they are.
UPDATE "properties" SET
  "photo_links" = coalesce((SELECT string_agg(l, E'\n') FROM regexp_split_to_table("media_links", '\s+') AS l WHERE l ~* 'instagram\.com/([^/\s]+/)?p/'), ''),
  "media_links" = coalesce((SELECT string_agg(l, E'\n') FROM regexp_split_to_table("media_links", '\s+') AS l WHERE l <> '' AND l !~* 'instagram\.com/([^/\s]+/)?p/'), '')
WHERE "photo_links" = '' AND "media_links" ~* 'instagram\.com/([^/\s]+/)?p/';--> statement-breakpoint
-- What a customer said after seeing a property: for their taste, and (without their name) for the owner's monthly report.
CREATE TABLE IF NOT EXISTS "viewing_feedback" (
  "id" serial PRIMARY KEY,
  "activity_id" integer NOT NULL UNIQUE REFERENCES "activities"("id") ON DELETE CASCADE,
  "contact_id" integer NOT NULL REFERENCES "contacts"("id") ON DELETE CASCADE,
  "property_id" integer NOT NULL REFERENCES "properties"("id") ON DELETE CASCADE,
  "asked_at" timestamp with time zone,
  "answered_at" timestamp with time zone,
  "liked" text,
  "reasons" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "improve" text NOT NULL DEFAULT '',
  "wants" text NOT NULL DEFAULT '',
  "said" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "viewing_feedback_property_idx" ON "viewing_feedback" ("property_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "viewing_feedback_contact_idx" ON "viewing_feedback" ("contact_id");

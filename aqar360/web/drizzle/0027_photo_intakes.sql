-- "Add by photos": what was read from the photos for our own records (owner, deed and plot numbers). Never public.
CREATE TABLE IF NOT EXISTS "property_intakes" (
  "id" serial PRIMARY KEY NOT NULL,
  "property_id" integer NOT NULL REFERENCES "properties"("id") ON DELETE cascade,
  "photos" integer NOT NULL DEFAULT 0,
  "fields_read" integer NOT NULL DEFAULT 0,
  "fields_total" integer NOT NULL DEFAULT 0,
  "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_by" integer REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "property_intakes_property_idx" ON "property_intakes" ("property_id");

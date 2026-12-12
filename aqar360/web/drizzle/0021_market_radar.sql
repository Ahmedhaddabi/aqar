ALTER TABLE "agent_sources" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'listings' NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "market_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL UNIQUE,
	"source_id" integer REFERENCES "agent_sources"("id") ON DELETE set null,
	"origin" text DEFAULT '' NOT NULL,
	"url" text,
	"name" text NOT NULL,
	"developer" text,
	"location" text,
	"area_id" integer REFERENCES "areas"("id") ON DELETE set null,
	"stage" text DEFAULT 'unknown' NOT NULL,
	"previous_stage" text,
	"delivery" text,
	"previous_delivery" text,
	"price_from" numeric(14, 3),
	"units" text,
	"foreign_ownership" text,
	"facts" text DEFAULT '' NOT NULL,
	"missing" text DEFAULT '' NOT NULL,
	"confidence" text DEFAULT 'low' NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "agent_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL REFERENCES "contacts"("id") ON DELETE cascade,
	"property_code" text,
	"question" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"answer" text,
	"reply_text" text,
	"answered_by" integer REFERENCES "users"("id"),
	"answered_at" timestamp with time zone,
	"scope" text,
	"admin_wa_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_questions_status_idx" ON "agent_questions" USING btree ("status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_knowledge" (
	"id" serial PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"property_code" text,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"approved_by" integer REFERENCES "users"("id"),
	"question_id" integer REFERENCES "agent_questions"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

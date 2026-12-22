-- Change log: who made each change (staff member, or the person on the admin WhatsApp), from where, and what was asked.
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "via" text DEFAULT 'system' NOT NULL;
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "by_name" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "said" text;
--> statement-breakpoint
UPDATE "audit_log" SET "via" = CASE
  WHEN "action" LIKE 'wa\_admin\_%' OR "data"->>'via' = 'whatsapp' THEN 'whatsapp'
  WHEN "user_id" IS NOT NULL OR coalesce("data"->>'by', '') <> '' THEN 'admin'
  WHEN "action" ~ '^(form_submitted|application_received|customer_|portal_|online_payment|viewing_(booked|cancelled)_online|viewing_booked_whatsapp|agreement_(signed|declined)|document_opened_by_customer)' THEN 'website'
  ELSE 'system' END;
--> statement-breakpoint
UPDATE "audit_log" SET "by_name" = left(coalesce("data"->>'by', ''), 120) WHERE coalesce("data"->>'by', '') <> '';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_at_idx" ON "audit_log" ("at");

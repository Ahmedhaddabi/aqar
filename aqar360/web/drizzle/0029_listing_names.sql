-- A listing's own name on the website ("فيلا النخيل"). Empty: the website keeps composing "type in area".
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "title_ar" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "title_en" text NOT NULL DEFAULT '';

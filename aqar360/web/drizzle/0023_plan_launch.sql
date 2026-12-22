-- Launch items of the marketing packages: campaign references and stop follow-up, ad budget, final files, closing result, costs per order.
ALTER TABLE "plan_order_tasks" ADD COLUMN IF NOT EXISTS "ref" text;
--> statement-breakpoint
ALTER TABLE "plan_order_tasks" ADD COLUMN IF NOT EXISTS "note" text;
--> statement-breakpoint
ALTER TABLE "plan_order_tasks" ADD COLUMN IF NOT EXISTS "check_on" date;
--> statement-breakpoint
ALTER TABLE "plan_orders" ADD COLUMN IF NOT EXISTS "budget" numeric(14, 3);
--> statement-breakpoint
ALTER TABLE "plan_orders" ADD COLUMN IF NOT EXISTS "files_url" text;
--> statement-breakpoint
ALTER TABLE "plan_orders" ADD COLUMN IF NOT EXISTS "files_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "plan_order_id" integer REFERENCES "plan_orders"("id") ON DELETE set null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expenses_plan_order_idx" ON "expenses" ("plan_order_id");

-- The lowest price the team may accept for a listing: internal, seen by staff in the CRM and by the admins on WhatsApp.
-- Never on the website, never told to a customer.
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "lowest_rent" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "lowest_sale" numeric(14, 3);

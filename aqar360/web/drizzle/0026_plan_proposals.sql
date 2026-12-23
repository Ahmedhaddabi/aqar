-- An order that staff offered to an owner (a proposal): the message, the report shown with it, until when, and when it was sent and seen.
ALTER TABLE "plan_orders" ADD COLUMN IF NOT EXISTS "proposal" jsonb;

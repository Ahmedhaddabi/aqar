-- Several admin WhatsApp numbers: which admin answered a customer's question.
ALTER TABLE "agent_questions" ADD COLUMN IF NOT EXISTS "answered_contact_id" integer REFERENCES "contacts"("id") ON DELETE SET NULL;

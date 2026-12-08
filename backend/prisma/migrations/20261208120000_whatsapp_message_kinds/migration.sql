-- WhatsApp sends for claims (settlement letter) and hospitals (monthly report),
-- plus scheduled payment reminders.
ALTER TABLE "whatsapp_messages" ADD COLUMN "claim_id" TEXT;
ALTER TABLE "whatsapp_messages" ADD COLUMN "hospital_id" TEXT;
ALTER TABLE "whatsapp_messages" ADD COLUMN "kind" TEXT NOT NULL DEFAULT '';
ALTER TABLE "whatsapp_messages" ADD COLUMN "trigger" TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE "whatsapp_messages" ADD COLUMN "dedupe_key" TEXT;
UPDATE "whatsapp_messages" SET "kind" = 'reminder' WHERE "direction" = 'out';
CREATE INDEX "whatsapp_messages_claim_id_idx" ON "whatsapp_messages"("claim_id");
CREATE INDEX "whatsapp_messages_hospital_id_idx" ON "whatsapp_messages"("hospital_id");
CREATE UNIQUE INDEX "whatsapp_messages_dedupe_key_key" ON "whatsapp_messages"("dedupe_key");

-- Per-hospital switch for automatic payment reminders (on by default; the
-- global schedule in Settings is off by default).
ALTER TABLE "hospitals" ADD COLUMN "wa_reminder_enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "hospitals" ADD COLUMN "wa_settlement_enabled" BOOLEAN NOT NULL DEFAULT true;

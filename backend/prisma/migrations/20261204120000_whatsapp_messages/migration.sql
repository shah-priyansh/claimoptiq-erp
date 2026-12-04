-- WhatsApp Cloud API message log (outgoing reminders + incoming messages).
CREATE TABLE "whatsapp_messages" (
    "id" TEXT NOT NULL,
    "wa_message_id" TEXT,
    "direction" TEXT NOT NULL DEFAULT 'out',
    "phone" TEXT NOT NULL,
    "party_id" TEXT,
    "invoice_id" TEXT,
    "template" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT NOT NULL DEFAULT '',
    "sent_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "whatsapp_messages_wa_message_id_key" ON "whatsapp_messages"("wa_message_id");
CREATE INDEX "whatsapp_messages_party_id_idx" ON "whatsapp_messages"("party_id");
CREATE INDEX "whatsapp_messages_invoice_id_idx" ON "whatsapp_messages"("invoice_id");

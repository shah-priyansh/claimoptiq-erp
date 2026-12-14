-- Hospital letterhead for final bills.
ALTER TABLE "hospitals" ADD COLUMN "letterhead_file" TEXT NOT NULL DEFAULT '',
ADD COLUMN "letterhead_name" TEXT NOT NULL DEFAULT '',
ADD COLUMN "letterhead_top_mm" INTEGER NOT NULL DEFAULT 40,
ADD COLUMN "letterhead_bottom_mm" INTEGER NOT NULL DEFAULT 20;

-- IPD final bill format fields.
ALTER TABLE "hospital_final_bills" ADD COLUMN "bill_type" TEXT NOT NULL DEFAULT 'final',
ADD COLUMN "invoice_no" TEXT NOT NULL DEFAULT '',
ADD COLUMN "uhid" TEXT NOT NULL DEFAULT '',
ADD COLUMN "room_no" TEXT NOT NULL DEFAULT '',
ADD COLUMN "billed_to" TEXT NOT NULL DEFAULT '',
ADD COLUMN "ref_doctor" TEXT NOT NULL DEFAULT '',
ADD COLUMN "procedure_name" TEXT NOT NULL DEFAULT '',
ADD COLUMN "payment_type" TEXT NOT NULL DEFAULT '',
ADD COLUMN "claim_auth_no" TEXT NOT NULL DEFAULT '',
ADD COLUMN "discount_is_percent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "discount_value" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "gst_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "gst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "advance_paid" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "payments" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "diet_note" BOOLEAN NOT NULL DEFAULT true;

-- Existing bills: their Rs discount becomes the entered discount value.
UPDATE "hospital_final_bills" SET "discount_value" = "discount";

ALTER TABLE "hospital_final_bill_items" ADD COLUMN "category" TEXT NOT NULL DEFAULT '',
ADD COLUMN "item_date" TIMESTAMP(3);

-- Hospital logo and sign & stamp images (final bills, pre-auth forms).
ALTER TABLE "hospitals" ADD COLUMN "logo_file" TEXT NOT NULL DEFAULT '',
ADD COLUMN "logo_name" TEXT NOT NULL DEFAULT '',
ADD COLUMN "sign_stamp_file" TEXT NOT NULL DEFAULT '',
ADD COLUMN "sign_stamp_name" TEXT NOT NULL DEFAULT '';

-- Common A4 letterhead layout: 30 mm footer space by default (20 mm ran into
-- most letterpad footers). Hospitals still on the old default move with it.
ALTER TABLE "hospitals" ALTER COLUMN "letterhead_bottom_mm" SET DEFAULT 30;
UPDATE "hospitals" SET "letterhead_bottom_mm" = 30 WHERE "letterhead_bottom_mm" = 20;

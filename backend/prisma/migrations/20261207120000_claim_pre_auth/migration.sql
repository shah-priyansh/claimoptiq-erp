-- Cashless pre-auth form pre-fill: per-claim Part-C answers live in one JSON
-- map, and the hospital's Rohini ID is captured once on the hospital master.
ALTER TABLE "claims" ADD COLUMN "pre_auth" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "hospitals" ADD COLUMN "rohini_id" TEXT NOT NULL DEFAULT '';

-- Each insurer / TPA keeps its own uploaded blank pre-auth form and the
-- pre-fill mapping it uses ("" = auto-detect by name, "none" = no pre-fill).
ALTER TABLE "insurance_companies" ADD COLUMN "pre_auth_form_file" TEXT NOT NULL DEFAULT '';
ALTER TABLE "insurance_companies" ADD COLUMN "pre_auth_form_name" TEXT NOT NULL DEFAULT '';
ALTER TABLE "insurance_companies" ADD COLUMN "pre_auth_template" TEXT NOT NULL DEFAULT '';
ALTER TABLE "tpas" ADD COLUMN "pre_auth_form_file" TEXT NOT NULL DEFAULT '';
ALTER TABLE "tpas" ADD COLUMN "pre_auth_form_name" TEXT NOT NULL DEFAULT '';
ALTER TABLE "tpas" ADD COLUMN "pre_auth_template" TEXT NOT NULL DEFAULT '';

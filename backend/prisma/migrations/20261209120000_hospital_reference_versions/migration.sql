-- Effective-dated hospital reference changes (see HospitalReferenceVersion).
CREATE TABLE "hospital_reference_versions" (
    "id" TEXT NOT NULL,
    "hospital_id" TEXT NOT NULL,
    "effective_from_month" TIMESTAMP(3) NOT NULL,
    "reference_id" TEXT,
    "reference_by" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hospital_reference_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "hospital_reference_versions_hospital_id_effective_from_month_key" ON "hospital_reference_versions"("hospital_id", "effective_from_month");
CREATE INDEX "hospital_reference_versions_reference_id_idx" ON "hospital_reference_versions"("reference_id");

ALTER TABLE "hospital_reference_versions" ADD CONSTRAINT "hospital_reference_versions_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "hospital_reference_versions" ADD CONSTRAINT "hospital_reference_versions_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE SET NULL ON UPDATE CASCADE;

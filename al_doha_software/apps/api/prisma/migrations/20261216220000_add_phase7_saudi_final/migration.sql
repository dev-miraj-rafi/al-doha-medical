-- CreateEnum
CREATE TYPE "SaudiFinalStatus" AS ENUM ('ACTIVE', 'EXPORTED', 'PURGED');

-- CreateTable
CREATE TABLE "saudi_final_records" (
    "id" UUID NOT NULL,
    "patient_id" UUID,
    "passenger_name" VARCHAR(160) NOT NULL,
    "passport_no_raw" VARCHAR(60) NOT NULL,
    "passport_no_norm" VARCHAR(60) NOT NULL,
    "reference_id" UUID,
    "notes" VARCHAR(500),
    "storage_provider" VARCHAR(32) NOT NULL DEFAULT 'CLOUDFLARE_R2',
    "storage_key" VARCHAR(300),
    "mime_type" VARCHAR(60),
    "sha256_hex" CHAR(64),
    "byte_size" INTEGER,
    "width_px" INTEGER,
    "height_px" INTEGER,
    "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "captured_by_id" UUID NOT NULL,
    "status" "SaudiFinalStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_exported_at" TIMESTAMPTZ(6),
    "purged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "saudi_final_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saudi_final_records_captured_at_idx" ON "saudi_final_records"("captured_at" DESC);

-- CreateIndex
CREATE INDEX "saudi_final_records_passport_no_norm_idx" ON "saudi_final_records"("passport_no_norm");

-- CreateIndex
CREATE INDEX "saudi_final_records_status_captured_at_idx" ON "saudi_final_records"("status", "captured_at");

-- AddForeignKey
ALTER TABLE "saudi_final_records" ADD CONSTRAINT "saudi_final_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saudi_final_records" ADD CONSTRAINT "saudi_final_records_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saudi_final_records" ADD CONSTRAINT "saudi_final_records_captured_by_id_fkey" FOREIGN KEY ("captured_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

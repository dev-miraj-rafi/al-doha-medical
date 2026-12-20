-- Phase 4: Isolate Saudi Final completely from Patients, Medical Cases, and References

-- Remove any legacy purged rows without an image file before tightening NOT NULL
DELETE FROM "saudi_final_records" WHERE "storage_key" IS NULL;

-- Drop foreign keys & legacy columns
ALTER TABLE "saudi_final_records" DROP CONSTRAINT IF EXISTS "saudi_final_records_patient_id_fkey";
ALTER TABLE "saudi_final_records" DROP CONSTRAINT IF EXISTS "saudi_final_records_reference_id_fkey";
DROP INDEX IF EXISTS "saudi_final_records_status_captured_at_idx";

ALTER TABLE "saudi_final_records" DROP COLUMN IF EXISTS "patient_id";
ALTER TABLE "saudi_final_records" DROP COLUMN IF EXISTS "reference_id";
ALTER TABLE "saudi_final_records" DROP COLUMN IF EXISTS "notes";
ALTER TABLE "saudi_final_records" DROP COLUMN IF EXISTS "status";
ALTER TABLE "saudi_final_records" DROP COLUMN IF EXISTS "last_exported_at";
ALTER TABLE "saudi_final_records" DROP COLUMN IF EXISTS "purged_at";

DROP TYPE IF EXISTS "SaudiFinalStatus";

UPDATE "saudi_final_records" SET "mime_type" = 'image/jpeg' WHERE "mime_type" IS NULL;

ALTER TABLE "saudi_final_records"
  ALTER COLUMN "storage_key" SET NOT NULL,
  ALTER COLUMN "mime_type" SET NOT NULL,
  ALTER COLUMN "mime_type" SET DEFAULT 'image/jpeg',
  ALTER COLUMN "sha256_hex" SET NOT NULL,
  ALTER COLUMN "byte_size" SET NOT NULL,
  ALTER COLUMN "width_px" SET NOT NULL,
  ALTER COLUMN "height_px" SET NOT NULL;

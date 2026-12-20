-- Phase 3: Report simplification & DB cleanup

-- 1. Drop delivery_events table (status is strictly PENDING / DELIVERED set on Print)
DROP TABLE IF EXISTS "delivery_events";

-- 2. Drop unused medical_type_id and reference_id columns from medical_cases
--    (medical_types and references tables remain intact for Accounts)
ALTER TABLE "medical_cases" DROP CONSTRAINT IF EXISTS "medical_cases_medical_type_id_fkey";
ALTER TABLE "medical_cases" DROP CONSTRAINT IF EXISTS "medical_cases_reference_id_fkey";
ALTER TABLE "medical_cases" DROP COLUMN IF EXISTS "medical_type_id";
ALTER TABLE "medical_cases" DROP COLUMN IF EXISTS "reference_id";

-- 3. Drop auto-generated patient_code column and sequence (manual REG. NO is the single ID)
DROP INDEX IF EXISTS "patients_patient_code_key";
ALTER TABLE "patients" DROP COLUMN IF EXISTS "patient_code";
DROP SEQUENCE IF EXISTS patient_code_seq;

-- 4. Simplify CaseStatus enum strictly to PENDING | DELIVERED
ALTER TABLE "medical_cases" ALTER COLUMN "case_status" DROP DEFAULT;
CREATE TYPE "CaseStatus_new" AS ENUM ('PENDING', 'DELIVERED');
ALTER TABLE "medical_cases"
  ALTER COLUMN "case_status" TYPE "CaseStatus_new"
  USING (
    CASE
      WHEN "case_status"::text = 'DELIVERED' THEN 'DELIVERED'::"CaseStatus_new"
      ELSE 'PENDING'::"CaseStatus_new"
    END
  );
DROP TYPE "CaseStatus";
ALTER TYPE "CaseStatus_new" RENAME TO "CaseStatus";
ALTER TABLE "medical_cases" ALTER COLUMN "case_status" SET DEFAULT 'PENDING';

-- 5. Clean up unused DELIVERY_CONFIRM permission row (cascades role_permissions)
DELETE FROM "permissions" WHERE "code" = 'DELIVERY_CONFIRM';

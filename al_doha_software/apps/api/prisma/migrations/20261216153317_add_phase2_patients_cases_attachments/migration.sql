-- CreateEnum
CREATE TYPE "MedicalStatus" AS ENUM ('PENDING', 'FIT', 'UNFIT', 'HELD_UP');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('DRAFT', 'AWAITING_ATTACHMENTS', 'READY_FOR_REPORT', 'ISSUED', 'PRINTED', 'DELIVERED', 'REQUIRES_CORRECTION', 'CANCELLED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AttachmentType" AS ENUM ('PHOTO', 'FINGERPRINT', 'XRAY');

-- CreateEnum
CREATE TYPE "AttachmentComputedStatus" AS ENUM ('MISSING', 'UPLOAD_PENDING', 'UPLOADED', 'VERIFIED', 'REJECTED', 'UPLOAD_FAILED');

-- CreateEnum
CREATE TYPE "AttachmentSource" AS ENUM ('WEB_UPLOAD', 'BRIDGE_SLK20R', 'BRIDGE_FOLDER');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('UPLOADED', 'VERIFIED', 'REJECTED');

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "patient_code" VARCHAR(24) NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "father_name" VARCHAR(160),
    "mother_name" VARCHAR(160),
    "date_of_birth" DATE,
    "gender" VARCHAR(20) NOT NULL,
    "marital_status" VARCHAR(20) NOT NULL,
    "religion" VARCHAR(60),
    "nationality" VARCHAR(80) NOT NULL,
    "primary_passport_no_norm" VARCHAR(40) NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_passports" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "passport_no_raw" VARCHAR(40) NOT NULL,
    "passport_no_norm" VARCHAR(40) NOT NULL,
    "issue_date" DATE,
    "issue_place" VARCHAR(100),
    "nationality" VARCHAR(80) NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_passports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medical_cases" (
    "id" UUID NOT NULL,
    "reg_no" VARCHAR(60) NOT NULL,
    "patient_id" UUID NOT NULL,
    "passport_id" UUID NOT NULL,
    "medical_type_id" UUID,
    "country_id" UUID NOT NULL,
    "agency_id" UUID,
    "reference_id" UUID,
    "company_name" VARCHAR(160),
    "reg_date" DATE NOT NULL,
    "exam_date" DATE,
    "expiry_date" DATE,
    "age_years" INTEGER,
    "medical_status" "MedicalStatus" NOT NULL DEFAULT 'PENDING',
    "remarks" VARCHAR(250),
    "receipt_amount_text" VARCHAR(60),
    "receipt_paid_text" VARCHAR(60),
    "receipt_in_word" VARCHAR(250),
    "case_status" "CaseStatus" NOT NULL DEFAULT 'AWAITING_ATTACHMENTS',
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "medical_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medical_case_exams" (
    "case_id" UUID NOT NULL,
    "height_cm" VARCHAR(20),
    "weight_kg" VARCHAR(20),
    "bp" VARCHAR(30),
    "pulse_bpm" VARCHAR(20),
    "chest_xray_finding" VARCHAR(120),
    "urine_sugar" VARCHAR(60),
    "urine_albumin" VARCHAR(60),
    "malaria" VARCHAR(60),
    "microfilaria" VARCHAR(60),
    "blood_group" VARCHAR(30),
    "haemoglobin" VARCHAR(30),
    "rbs" VARCHAR(30),
    "s_bilirubin" VARCHAR(30),
    "sgpt" VARCHAR(30),
    "sgot" VARCHAR(30),
    "creatinine" VARCHAR(30),
    "hiv" VARCHAR(60),
    "hbsag" VARCHAR(60),
    "anti_hcv" VARCHAR(60),
    "vdrl" VARCHAR(30) NOT NULL DEFAULT 'NON-REACTIVE',
    "tpha" VARCHAR(30) NOT NULL DEFAULT 'NEGATIVE',
    "pregnancy" VARCHAR(30) NOT NULL DEFAULT 'NOT APPLICABLE',
    "opiates" VARCHAR(30) NOT NULL DEFAULT 'NEGATIVE',
    "amphetamine" VARCHAR(30) NOT NULL DEFAULT 'NEGATIVE',
    "cannabinoids" VARCHAR(30) NOT NULL DEFAULT 'NEGATIVE',
    "leprosy" VARCHAR(30) NOT NULL DEFAULT 'Not Applicable',
    "single_test_name" VARCHAR(160),
    "single_test_result" VARCHAR(160),
    "single_test_comments" VARCHAR(300),
    "medicines" JSONB NOT NULL DEFAULT '["","","",""]',

    CONSTRAINT "medical_case_exams_pkey" PRIMARY KEY ("case_id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "attachment_type" "AttachmentType" NOT NULL,
    "computed_status" "AttachmentComputedStatus" NOT NULL DEFAULT 'MISSING',
    "active_version_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachment_versions" (
    "id" UUID NOT NULL,
    "attachment_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "storage_provider" VARCHAR(30) NOT NULL DEFAULT 'LOCAL_VPS',
    "relative_storage_key" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "sha256_hex" CHAR(64) NOT NULL,
    "width_px" INTEGER,
    "height_px" INTEGER,
    "source" "AttachmentSource" NOT NULL DEFAULT 'WEB_UPLOAD',
    "original_filename_sanitized" VARCHAR(255),
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'UPLOADED',
    "verified_by" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(300),
    "uploaded_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachment_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "patients_patient_code_key" ON "patients"("patient_code");

-- CreateIndex
CREATE INDEX "patients_primary_passport_no_norm_nationality_idx" ON "patients"("primary_passport_no_norm", "nationality");

-- CreateIndex
CREATE INDEX "patients_full_name_idx" ON "patients"("full_name");

-- CreateIndex
CREATE INDEX "patient_passports_patient_id_idx" ON "patient_passports"("patient_id");

-- CreateIndex
CREATE INDEX "medical_cases_reg_date_idx" ON "medical_cases"("reg_date" DESC);

-- CreateIndex
CREATE INDEX "medical_cases_case_status_idx" ON "medical_cases"("case_status");

-- CreateIndex
CREATE INDEX "medical_cases_patient_id_idx" ON "medical_cases"("patient_id");

-- CreateIndex
CREATE INDEX "medical_cases_country_id_idx" ON "medical_cases"("country_id");

-- CreateIndex
CREATE UNIQUE INDEX "attachments_active_version_id_key" ON "attachments"("active_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "attachments_case_id_attachment_type_key" ON "attachments"("case_id", "attachment_type");

-- CreateIndex
CREATE INDEX "attachment_versions_verification_status_idx" ON "attachment_versions"("verification_status");

-- CreateIndex
CREATE UNIQUE INDEX "attachment_versions_attachment_id_version_no_key" ON "attachment_versions"("attachment_id", "version_no");

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_passports" ADD CONSTRAINT "patient_passports_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_passport_id_fkey" FOREIGN KEY ("passport_id") REFERENCES "patient_passports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_medical_type_id_fkey" FOREIGN KEY ("medical_type_id") REFERENCES "medical_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_cases" ADD CONSTRAINT "medical_cases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_case_exams" ADD CONSTRAINT "medical_case_exams_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "medical_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "medical_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_active_version_id_fkey" FOREIGN KEY ("active_version_id") REFERENCES "attachment_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment_versions" ADD CONSTRAINT "attachment_versions_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment_versions" ADD CONSTRAINT "attachment_versions_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment_versions" ADD CONSTRAINT "attachment_versions_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Step 2 Patient code sequence & functional unique indexes
CREATE SEQUENCE IF NOT EXISTS patient_code_seq START 1;
CREATE UNIQUE INDEX "patient_passports_norm_nat_uidx" ON "patient_passports" ("passport_no_norm", UPPER(TRIM("nationality")));
CREATE UNIQUE INDEX "medical_cases_reg_no_norm_uidx" ON "medical_cases" (UPPER(TRIM("reg_no")));

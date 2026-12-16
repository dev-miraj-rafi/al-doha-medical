-- CreateEnum
CREATE TYPE "ChargeSource" AS ENUM ('DAILY_COUNT', 'OTHER_SELF_TEST', 'REVERSAL');

-- CreateEnum
CREATE TYPE "CollectionSource" AS ENUM ('RECEPTION', 'DIRECT_REFERENCE');

-- CreateEnum
CREATE TYPE "ExpensePaymentStatus" AS ENUM ('PAID', 'UNPAID');

-- CreateEnum
CREATE TYPE "DailyClosingStatus" AS ENUM ('DRAFT', 'REVIEWED', 'CLOSED');

-- CreateTable
CREATE TABLE "daily_count_batches" (
    "id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "medical_type_id" UUID NOT NULL,
    "total_passengers" INTEGER NOT NULL,
    "unit_price_snapshot" DECIMAL(12,2) NOT NULL,
    "notes" VARCHAR(500),
    "entered_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_count_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_charges" (
    "id" UUID NOT NULL,
    "charge_no" VARCHAR(40) NOT NULL,
    "charge_source" "ChargeSource" NOT NULL,
    "daily_count_batch_id" UUID,
    "business_date" DATE NOT NULL,
    "reference_id" UUID,
    "medical_type_id" UUID,
    "service_label" VARCHAR(160) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,
    "description" VARCHAR(500),
    "reason_notes" VARCHAR(500),
    "is_reversal" BOOLEAN NOT NULL DEFAULT false,
    "reverses_charge_id" UUID,
    "reversal_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_payments" (
    "id" UUID NOT NULL,
    "payment_no" VARCHAR(40) NOT NULL,
    "payment_date" DATE NOT NULL,
    "reference_id" UUID,
    "payer_name" VARCHAR(160) NOT NULL,
    "collection_source" "CollectionSource" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "description" VARCHAR(500),
    "is_reversal" BOOLEAN NOT NULL DEFAULT false,
    "reverses_payment_id" UUID,
    "reversal_reason" VARCHAR(500),
    "received_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "charge_id" UUID NOT NULL,
    "allocated_amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "expense_no" VARCHAR(40) NOT NULL,
    "effective_business_date" DATE NOT NULL,
    "category" VARCHAR(120) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "payment_status" "ExpensePaymentStatus" NOT NULL DEFAULT 'PAID',
    "notes" VARCHAR(500),
    "is_reversal" BOOLEAN NOT NULL DEFAULT false,
    "reverses_expense_id" UUID,
    "reversal_reason" VARCHAR(500),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_closings" (
    "id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "opening_cash" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "daily_billings" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cash_from_reception" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cash_from_references" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_cash_received" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_expenses" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "other_cash_movement" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "expected_cash_in_hand" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "actual_cash_in_hand" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cash_difference" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_reference_due" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "DailyClosingStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" VARCHAR(1000),
    "reviewed_by_id" UUID,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "reopened_by_id" UUID,
    "reopened_at" TIMESTAMPTZ(6),
    "reopen_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_closings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_count_batches_business_date_medical_type_id_idx" ON "daily_count_batches"("business_date", "medical_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "financial_charges_charge_no_key" ON "financial_charges"("charge_no");

-- CreateIndex
CREATE UNIQUE INDEX "financial_charges_reverses_charge_id_key" ON "financial_charges"("reverses_charge_id");

-- CreateIndex
CREATE INDEX "financial_charges_business_date_idx" ON "financial_charges"("business_date");

-- CreateIndex
CREATE INDEX "financial_charges_reference_id_business_date_idx" ON "financial_charges"("reference_id", "business_date");

-- CreateIndex
CREATE INDEX "financial_charges_daily_count_batch_id_idx" ON "financial_charges"("daily_count_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "financial_payments_payment_no_key" ON "financial_payments"("payment_no");

-- CreateIndex
CREATE UNIQUE INDEX "financial_payments_reverses_payment_id_key" ON "financial_payments"("reverses_payment_id");

-- CreateIndex
CREATE INDEX "financial_payments_payment_date_idx" ON "financial_payments"("payment_date");

-- CreateIndex
CREATE INDEX "financial_payments_reference_id_payment_date_idx" ON "financial_payments"("reference_id", "payment_date");

-- CreateIndex
CREATE INDEX "payment_allocations_payment_id_idx" ON "payment_allocations"("payment_id");

-- CreateIndex
CREATE INDEX "payment_allocations_charge_id_idx" ON "payment_allocations"("charge_id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_expense_no_key" ON "expenses"("expense_no");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_reverses_expense_id_key" ON "expenses"("reverses_expense_id");

-- CreateIndex
CREATE INDEX "expenses_effective_business_date_idx" ON "expenses"("effective_business_date");

-- CreateIndex
CREATE INDEX "expenses_category_idx" ON "expenses"("category");

-- CreateIndex
CREATE UNIQUE INDEX "daily_closings_business_date_key" ON "daily_closings"("business_date");

-- AddForeignKey
ALTER TABLE "daily_count_batches" ADD CONSTRAINT "daily_count_batches_medical_type_id_fkey" FOREIGN KEY ("medical_type_id") REFERENCES "medical_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_count_batches" ADD CONSTRAINT "daily_count_batches_entered_by_id_fkey" FOREIGN KEY ("entered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_charges" ADD CONSTRAINT "financial_charges_daily_count_batch_id_fkey" FOREIGN KEY ("daily_count_batch_id") REFERENCES "daily_count_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_charges" ADD CONSTRAINT "financial_charges_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_charges" ADD CONSTRAINT "financial_charges_medical_type_id_fkey" FOREIGN KEY ("medical_type_id") REFERENCES "medical_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_charges" ADD CONSTRAINT "financial_charges_reverses_charge_id_fkey" FOREIGN KEY ("reverses_charge_id") REFERENCES "financial_charges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_charges" ADD CONSTRAINT "financial_charges_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_reverses_payment_id_fkey" FOREIGN KEY ("reverses_payment_id") REFERENCES "financial_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "financial_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_charge_id_fkey" FOREIGN KEY ("charge_id") REFERENCES "financial_charges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reverses_expense_id_fkey" FOREIGN KEY ("reverses_expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_closings" ADD CONSTRAINT "daily_closings_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_closings" ADD CONSTRAINT "daily_closings_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_closings" ADD CONSTRAINT "daily_closings_reopened_by_id_fkey" FOREIGN KEY ("reopened_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Step 5 human-readable ledger sequences & constraints
CREATE SEQUENCE IF NOT EXISTS charge_no_seq START 1;
CREATE SEQUENCE IF NOT EXISTS payment_no_seq START 1;
CREATE SEQUENCE IF NOT EXISTS expense_no_seq START 1;

ALTER TABLE "financial_charges"
  ADD CONSTRAINT "financial_charges_quantity_positive" CHECK ("quantity" > 0);
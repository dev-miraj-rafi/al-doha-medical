-- Phase 5: Simple Non-Technical Accounts Rebuild (3 clean tables, zero closing/reversal bloat)

-- 1. Drop legacy Accounts tables
DROP TABLE IF EXISTS "daily_closings";
DROP TABLE IF EXISTS "payment_allocations";
DROP TABLE IF EXISTS "financial_payments";
DROP TABLE IF EXISTS "financial_charges";
DROP TABLE IF EXISTS "daily_count_batches";
DROP TABLE IF EXISTS "expenses";

-- 2. Drop legacy enums & sequences
DROP TYPE IF EXISTS "DailyClosingStatus";
DROP TYPE IF EXISTS "ExpensePaymentStatus";
DROP TYPE IF EXISTS "CollectionSource";
DROP TYPE IF EXISTS "ChargeSource";

DROP SEQUENCE IF EXISTS charge_no_seq;
DROP SEQUENCE IF EXISTS payment_no_seq;
DROP SEQUENCE IF EXISTS expense_no_seq;

-- 3. Create clean financial_charges (Add Accounts entries)
CREATE TABLE "financial_charges" (
  "id" UUID NOT NULL,
  "business_date" DATE NOT NULL,
  "reference_id" UUID NOT NULL,
  "medical_type_id" UUID NOT NULL,
  "passenger_count" INTEGER NOT NULL,
  "unit_price" DECIMAL(12,2) NOT NULL,
  "total_amount" DECIMAL(12,2) NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_charges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "financial_charges_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "financial_charges_medical_type_id_fkey" FOREIGN KEY ("medical_type_id") REFERENCES "medical_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "financial_charges_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "financial_charges_business_date_idx" ON "financial_charges"("business_date");
CREATE INDEX "financial_charges_reference_id_business_date_idx" ON "financial_charges"("reference_id", "business_date");
CREATE INDEX "financial_charges_medical_type_id_idx" ON "financial_charges"("medical_type_id");

-- 4. Create clean financial_payments (Cash Collection via Reference only)
CREATE TABLE "financial_payments" (
  "id" UUID NOT NULL,
  "payment_date" DATE NOT NULL,
  "reference_id" UUID NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "note" VARCHAR(300),
  "received_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "financial_payments_reference_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "references"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "financial_payments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "financial_payments_payment_date_idx" ON "financial_payments"("payment_date");
CREATE INDEX "financial_payments_reference_id_payment_date_idx" ON "financial_payments"("reference_id", "payment_date");

-- 5. Create clean expenses (Description + Amount + HR sync linkage)
CREATE TABLE "expenses" (
  "id" UUID NOT NULL,
  "expense_date" DATE NOT NULL,
  "description" VARCHAR(300) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "source_type" VARCHAR(24) NOT NULL DEFAULT 'MANUAL',
  "source_ref_id" UUID,
  "recorded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenses_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "expenses_expense_date_idx" ON "expenses"("expense_date");
CREATE INDEX "expenses_source_type_source_ref_id_idx" ON "expenses"("source_type", "source_ref_id");

-- 6. Remove unused legacy permissions (cascades role_permissions)
DELETE FROM "permissions" WHERE "code" IN ('ACCOUNTS_CLOSE', 'ACCOUNTS_REVERSE');

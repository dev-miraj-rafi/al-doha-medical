-- AlterTable
ALTER TABLE "expenses" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "financial_charges" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "financial_payments" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "saudi_final_records" ADD COLUMN     "amount_paid" DECIMAL(12,2),
ADD COLUMN     "date_of_birth" DATE,
ADD COLUMN     "record_code" VARCHAR(60),
ADD COLUMN     "reference_name" VARCHAR(160);

-- CreateIndex
CREATE INDEX "saudi_final_records_record_code_idx" ON "saudi_final_records"("record_code");

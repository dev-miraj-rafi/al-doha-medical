-- CreateEnum
CREATE TYPE "ReportFormatCode" AS ENUM ('ONLINE_QR', 'ONLINE_SIGN', 'PRE_TEST', 'SINGLE_TEST', 'MONEY_RECEIPT');

-- CreateTable
CREATE TABLE "report_templates" (
    "id" UUID NOT NULL,
    "format_code" "ReportFormatCode" NOT NULL,
    "version" INTEGER NOT NULL,
    "paper_size" VARCHAR(20) NOT NULL DEFAULT 'A4',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issued_report_snapshots" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "format_code" "ReportFormatCode" NOT NULL,
    "template_id" UUID NOT NULL,
    "snapshot_version" INTEGER NOT NULL,
    "verification_token" VARCHAR(64) NOT NULL,
    "payload_json" JSONB NOT NULL,
    "issued_by" UUID,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_reason" VARCHAR(300),

    CONSTRAINT "issued_report_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "print_events" (
    "id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "printed_by" UUID,
    "printed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_reprint" BOOLEAN NOT NULL DEFAULT false,
    "reprint_reason" VARCHAR(300),

    CONSTRAINT "print_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_events" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "delivered_by" UUID,
    "delivered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_by_name" VARCHAR(160) NOT NULL,
    "receiver_phone" VARCHAR(40),
    "notes" VARCHAR(300),

    CONSTRAINT "delivery_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "report_templates_format_code_version_key" ON "report_templates"("format_code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "issued_report_snapshots_verification_token_key" ON "issued_report_snapshots"("verification_token");

-- CreateIndex
CREATE INDEX "issued_report_snapshots_case_id_idx" ON "issued_report_snapshots"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "issued_report_snapshots_case_id_format_code_snapshot_versio_key" ON "issued_report_snapshots"("case_id", "format_code", "snapshot_version");

-- CreateIndex
CREATE INDEX "print_events_snapshot_id_printed_at_idx" ON "print_events"("snapshot_id", "printed_at");

-- CreateIndex
CREATE INDEX "delivery_events_case_id_delivered_at_idx" ON "delivery_events"("case_id", "delivered_at" DESC);

-- AddForeignKey
ALTER TABLE "issued_report_snapshots" ADD CONSTRAINT "issued_report_snapshots_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "medical_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issued_report_snapshots" ADD CONSTRAINT "issued_report_snapshots_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "report_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issued_report_snapshots" ADD CONSTRAINT "issued_report_snapshots_issued_by_fkey" FOREIGN KEY ("issued_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_events" ADD CONSTRAINT "print_events_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "issued_report_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_events" ADD CONSTRAINT "print_events_printed_by_fkey" FOREIGN KEY ("printed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "medical_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_delivered_by_fkey" FOREIGN KEY ("delivered_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

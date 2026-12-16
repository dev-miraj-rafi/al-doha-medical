-- CreateEnum
CREATE TYPE "BridgeInstallationStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "BridgeDeviceType" AS ENUM ('SLK20R_FINGERPRINT', 'ZK_ATTENDANCE', 'PHOTO_FOLDER', 'XRAY_FOLDER');

-- CreateEnum
CREATE TYPE "BridgeDeviceStatus" AS ENUM ('ONLINE', 'OFFLINE', 'ERROR');

-- CreateEnum
CREATE TYPE "SyncOpType" AS ENUM ('FINGERPRINT_UPLOAD', 'PHOTO_UPLOAD', 'XRAY_UPLOAD', 'ATTENDANCE_BATCH');

-- CreateEnum
CREATE TYPE "SyncOpStatus" AS ENUM ('RECEIVED', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "attachment_versions" ADD COLUMN     "sync_operation_id" UUID;

-- CreateTable
CREATE TABLE "bridge_installations" (
    "id" UUID NOT NULL,
    "workstation_name" VARCHAR(100) NOT NULL,
    "machine_fingerprint" VARCHAR(160) NOT NULL,
    "bridge_version" VARCHAR(40) NOT NULL DEFAULT '0.0.0',
    "api_token_hash" CHAR(64) NOT NULL,
    "capture_secret" VARCHAR(128) NOT NULL,
    "watched_photo_dir" VARCHAR(260),
    "watched_xray_dir" VARCHAR(260),
    "status" "BridgeInstallationStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_heartbeat_at" TIMESTAMPTZ(6),
    "pending_queue_count" INTEGER NOT NULL DEFAULT 0,
    "slk20r_connected" BOOLEAN NOT NULL DEFAULT false,
    "last_error" VARCHAR(400),
    "registered_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bridge_installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bridge_devices" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "device_type" "BridgeDeviceType" NOT NULL,
    "device_model" VARCHAR(80),
    "serial_number" VARCHAR(80),
    "status" "BridgeDeviceStatus" NOT NULL DEFAULT 'OFFLINE',
    "last_seen_at" TIMESTAMPTZ(6),

    CONSTRAINT "bridge_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_operations" (
    "operation_id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "device_id" UUID,
    "op_type" "SyncOpType" NOT NULL,
    "case_id" UUID,
    "payload_sha256" CHAR(64) NOT NULL,
    "status" "SyncOpStatus" NOT NULL DEFAULT 'RECEIVED',
    "result_entity_id" UUID,
    "error_message" VARCHAR(400),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_operations_pkey" PRIMARY KEY ("operation_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bridge_installations_api_token_hash_key" ON "bridge_installations"("api_token_hash");

-- CreateIndex
CREATE INDEX "bridge_installations_status_idx" ON "bridge_installations"("status");

-- CreateIndex
CREATE INDEX "bridge_devices_installation_id_device_type_idx" ON "bridge_devices"("installation_id", "device_type");

-- CreateIndex
CREATE UNIQUE INDEX "bridge_devices_installation_id_device_type_key" ON "bridge_devices"("installation_id", "device_type");

-- CreateIndex
CREATE INDEX "sync_operations_installation_id_created_at_idx" ON "sync_operations"("installation_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "sync_operations_case_id_idx" ON "sync_operations"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "attachment_versions_sync_operation_id_key" ON "attachment_versions"("sync_operation_id");

-- AddForeignKey
ALTER TABLE "attachment_versions" ADD CONSTRAINT "attachment_versions_sync_operation_id_fkey" FOREIGN KEY ("sync_operation_id") REFERENCES "sync_operations"("operation_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bridge_installations" ADD CONSTRAINT "bridge_installations_registered_by_fkey" FOREIGN KEY ("registered_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bridge_devices" ADD CONSTRAINT "bridge_devices_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "bridge_installations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "bridge_installations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "bridge_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "medical_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

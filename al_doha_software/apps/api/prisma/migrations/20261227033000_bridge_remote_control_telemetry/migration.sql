-- Add remote control, backup folder, IP/host telemetry, and alerts columns to bridge_installations
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "host_name" VARCHAR(120);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "local_ip" VARCHAR(64);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "public_ip" VARCHAR(64);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "os_version" VARCHAR(120);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "watched_backup_dir" VARCHAR(260);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "watcher_paused" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "pending_scan_requested_at" TIMESTAMPTZ(6);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "last_processed_file" VARCHAR(260);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "last_processed_at" TIMESTAMPTZ(6);
ALTER TABLE "bridge_installations" ADD COLUMN IF NOT EXISTS "recent_alerts_json" JSONB;

-- Allow safely deleting old bridge_installations while preserving uploaded attachment_versions
ALTER TABLE "attachment_versions" DROP CONSTRAINT IF EXISTS "attachment_versions_sync_operation_id_fkey";
ALTER TABLE "attachment_versions" ADD CONSTRAINT "attachment_versions_sync_operation_id_fkey"
  FOREIGN KEY ("sync_operation_id") REFERENCES "sync_operations"("operation_id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "bridge_installations" DROP CONSTRAINT IF EXISTS "bridge_installations_registered_by_fkey";
ALTER TABLE "bridge_installations" ADD CONSTRAINT "bridge_installations_registered_by_fkey"
  FOREIGN KEY ("registered_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

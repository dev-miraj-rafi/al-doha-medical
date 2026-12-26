-- Add AES-256-GCM encrypted password vault column to users
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_vault" TEXT;

-- Make operational user-attribution foreign keys nullable with ON DELETE SET NULL
-- so Super Admin can permanently delete any non-self user while keeping 100% of medical, financial, HR, and audit records intact.

ALTER TABLE "financial_charges" DROP CONSTRAINT IF EXISTS "financial_charges_created_by_id_fkey";
ALTER TABLE "financial_charges" ALTER COLUMN "created_by_id" DROP NOT NULL;
ALTER TABLE "financial_charges" ADD CONSTRAINT "financial_charges_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financial_payments" DROP CONSTRAINT IF EXISTS "financial_payments_received_by_id_fkey";
ALTER TABLE "financial_payments" ALTER COLUMN "received_by_id" DROP NOT NULL;
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_received_by_id_fkey"
  FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "expenses" DROP CONSTRAINT IF EXISTS "expenses_recorded_by_id_fkey";
ALTER TABLE "expenses" ALTER COLUMN "recorded_by_id" DROP NOT NULL;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_recorded_by_id_fkey"
  FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "salary_structures" DROP CONSTRAINT IF EXISTS "salary_structures_created_by_id_fkey";
ALTER TABLE "salary_structures" ALTER COLUMN "created_by_id" DROP NOT NULL;
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "salary_advances" DROP CONSTRAINT IF EXISTS "salary_advances_approved_by_id_fkey";
ALTER TABLE "salary_advances" ALTER COLUMN "approved_by_id" DROP NOT NULL;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_approved_by_id_fkey"
  FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "advance_repayments" DROP CONSTRAINT IF EXISTS "advance_repayments_recorded_by_id_fkey";
ALTER TABLE "advance_repayments" ALTER COLUMN "recorded_by_id" DROP NOT NULL;
ALTER TABLE "advance_repayments" ADD CONSTRAINT "advance_repayments_recorded_by_id_fkey"
  FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "payroll_payments" DROP CONSTRAINT IF EXISTS "payroll_payments_recorded_by_id_fkey";
ALTER TABLE "payroll_payments" ALTER COLUMN "recorded_by_id" DROP NOT NULL;
ALTER TABLE "payroll_payments" ADD CONSTRAINT "payroll_payments_recorded_by_id_fkey"
  FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "attendance_corrections" DROP CONSTRAINT IF EXISTS "attendance_corrections_corrected_by_id_fkey";
ALTER TABLE "attendance_corrections" ALTER COLUMN "corrected_by_id" DROP NOT NULL;
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_corrected_by_id_fkey"
  FOREIGN KEY ("corrected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "saudi_final_records" DROP CONSTRAINT IF EXISTS "saudi_final_records_captured_by_id_fkey";
ALTER TABLE "saudi_final_records" ALTER COLUMN "captured_by_id" DROP NOT NULL;
ALTER TABLE "saudi_final_records" ADD CONSTRAINT "saudi_final_records_captured_by_id_fkey"
  FOREIGN KEY ("captured_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep audit_logs strictly append-only while allowing ONLY PostgreSQL's ON DELETE SET NULL cascade on actor_user_id after a user row is removed.
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.actor_user_id IS NOT NULL
     AND NEW.actor_user_id IS NULL
     AND NEW.id = OLD.id
     AND NEW.actor_role = OLD.actor_role
     AND NEW.event_type = OLD.event_type
     AND NEW.entity_type = OLD.entity_type
     AND NEW.entity_id = OLD.entity_id
     AND NEW.before_summary IS NOT DISTINCT FROM OLD.before_summary
     AND NEW.after_summary IS NOT DISTINCT FROM OLD.after_summary
     AND NEW.reason IS NOT DISTINCT FROM OLD.reason
     AND NEW.ip_address IS NOT DISTINCT FROM OLD.ip_address
     AND NEW.created_at = OLD.created_at
     AND NOT EXISTS (SELECT 1 FROM "users" WHERE "id" = OLD.actor_user_id)
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_logs is append-only: % is prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

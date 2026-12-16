# Document 4 — Database Design (PostgreSQL 16 + Prisma)

**Design Principles:** Strict ACID integrity, `UUIDv7` primary keys, `NUMERIC(12,2)` for all currency values, zero Base64 image blobs in DB, immutable report snapshots, reversal-only financial ledger, and `operation_id` idempotency for Windows Bridge syncs.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    ROLES ||--o{ ROLE_PERMISSIONS : has
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
    USERS ||--o{ SESSIONS : holds
    USERS ||--o{ PASSWORD_RESET_REQUESTS : requests

    PATIENTS ||--o{ PATIENT_PASSPORTS : owns
    PATIENTS ||--o{ MEDICAL_CASES : has_visits
    PATIENTS ||--o{ SAUDI_FINAL_RECORDS : links_optional

    COUNTRIES ||--o{ MEDICAL_CASES : destination
    AGENCIES ||--o{ MEDICAL_CASES : printed_agency
    REFERENCES ||--o{ MEDICAL_CASES : optional_reference
    AGENCIES ||--o{ REFERENCES : default_agency
    MEDICAL_TYPES ||--o{ MEDICAL_CASES : categorizes
    MEDICAL_TYPES ||--o{ MEDICAL_PRICE_HISTORY : effective_prices

    MEDICAL_CASES ||--|| MEDICAL_CASE_EXAMS : clinical_56_fields
    MEDICAL_CASES ||--o{ ATTACHMENTS : tracks
    ATTACHMENTS ||--o{ ATTACHMENT_VERSIONS : versions
    MEDICAL_CASES ||--o{ ISSUED_REPORT_SNAPSHOTS : issues
    REPORT_TEMPLATES ||--o{ ISSUED_REPORT_SNAPSHOTS : renders_with
    ISSUED_REPORT_SNAPSHOTS ||--o{ PRINT_EVENTS : logs
    MEDICAL_CASES ||--o{ DELIVERY_EVENTS : handovers

    REFERENCES ||--o{ FINANCIAL_CHARGES : billed_to
    MEDICAL_TYPES ||--o{ FINANCIAL_CHARGES : service_type
    REFERENCES ||--o{ FINANCIAL_PAYMENTS : pays
    FINANCIAL_PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : allocates
    FINANCIAL_CHARGES ||--o{ PAYMENT_ALLOCATIONS : settles
    DAILY_CLOSINGS ||--o{ FINANCIAL_PAYMENTS : reconciles
    DAILY_CLOSINGS ||--o{ EXPENSES : reconciles

    EMPLOYEES ||--o{ SALARY_STRUCTURES : history
    EMPLOYEES ||--o{ SALARY_ADVANCES : advances
    PAYROLL_CYCLES ||--o{ PAYROLL_ITEMS : contains
    EMPLOYEES ||--o{ PAYROLL_ITEMS : receives
    SALARY_ADVANCES ||--o{ ADVANCE_REPAYMENTS : settled_by
    PAYROLL_ITEMS ||--o{ ADVANCE_REPAYMENTS : deducts
    EMPLOYEES ||--o{ ATTENDANCE_DAILY : daily_status
    ATTENDANCE_DAILY ||--o{ ATTENDANCE_CORRECTIONS : audited_edits

    BRIDGE_INSTALLATIONS ||--o{ BRIDGE_DEVICES : connects
    BRIDGE_INSTALLATIONS ||--o{ SYNC_OPERATIONS : runs
    SYNC_OPERATIONS ||--o{ ATTACHMENT_VERSIONS : creates
```

---

## 2. Complete Table, Key, Index & Constraint Specification

### Group A — Users, RBAC, Sessions & System Configuration
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `roles` | `id` (UUID) | `code` (`RECEPTION_OPERATOR`, `IT_OPERATOR`, `MANAGEMENT`, `SUPER_ADMIN`), `name`, `is_system` | `UNIQUE(code)` |
| `permissions` | `id` (UUID) | `code`, `module`, `description` | `UNIQUE(code)` |
| `role_permissions` | `(role_id, permission_id)` | FK `role_id -> roles`, FK `permission_id -> permissions` | Composite PK |
| `users` | `id` (UUID) | `username`, `full_name`, `password_hash` (Argon2id), `role_id -> roles`, `status` (`ACTIVE`/`DISABLED`), `theme_preference` (`THEME_TEAL`/`THEME_BLUE`/`THEME_SAGE`, default `THEME_TEAL`), `failed_login_count INT`, `locked_until TIMESTAMPTZ`, `created_by -> users`, `created_at` | `UNIQUE(LOWER(username))` |
| `sessions` | `id` (UUID) | `user_id -> users`, `token_hash`, `ip_address`, `user_agent`, `last_active_at`, `expires_at`, `revoked_at` | `UNIQUE(token_hash)`, `INDEX(user_id, revoked_at)` |
| `password_reset_requests` | `id` (UUID) | `user_id -> users`, `status` (`PENDING`/`COMPLETED`/`REJECTED`), `requested_at`, `handled_by -> users`, `handled_at`, `note` | `INDEX(status, requested_at)` |
| `system_settings` | `key` (VARCHAR) | `value_json JSONB`, `updated_by -> users`, `updated_at` (stores House-82 letterhead config, active doctor signature key, office seal key, `PUBLIC_VERIFY_BASE_URL`) | PK `key` |

### Group B — Master Data
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `countries` | `id` (UUID) | `name`, `iso_code`, `is_active` | `UNIQUE(UPPER(TRIM(name)))` |
| `agencies` | `id` (UUID) | `name`, `rl_number`, `contact`, `address`, `is_active` | `UNIQUE(UPPER(TRIM(name)))` |
| `references` | `id` (UUID) | `name`, `office_name`, `phone`, `address`, `default_agency_id -> agencies (nullable)`, `opening_balance NUMERIC(12,2) DEFAULT 0`, `is_active` | `INDEX(name)`, `INDEX(is_active)` |
| `medical_types` | `id` (UUID) | `code`, `name`, `default_country_id -> countries (nullable)`, `is_active` | `UNIQUE(code)`, `UNIQUE(UPPER(TRIM(name)))` |
| `medical_price_history` | `id` (UUID) | `medical_type_id -> medical_types`, `unit_price NUMERIC(12,2) CHECK (unit_price >= 0)`, `effective_from DATE`, `effective_to DATE (nullable)`, `created_by -> users` | `INDEX(medical_type_id, effective_from DESC)` |

### Group C — Patients, Medical Cases (56 Fields) & File Metadata
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `patients` | `id` (UUID) | `patient_code` (`PAT-000001`), `full_name`, `father_name`, `mother_name`, `date_of_birth DATE`, `gender`, `marital_status`, `religion`, `nationality`, `primary_passport_no_norm`, `created_by -> users`, `created_at` | `UNIQUE(patient_code)`, `INDEX(primary_passport_no_norm, nationality)`, `INDEX(full_name)` |
| `patient_passports` | `id` (UUID) | `patient_id -> patients`, `passport_no_raw`, `passport_no_norm` (upper alphanumeric), `issue_date DATE`, `issue_place`, `nationality`, `is_current` | `UNIQUE(passport_no_norm, UPPER(nationality))` |
| `medical_cases` | `id` (UUID) | `reg_no` (manual, e.g. `F-26-2091`, `BR-26-530`), `patient_id -> patients`, `passport_id -> patient_passports`, `medical_type_id -> medical_types (nullable)`, `country_id -> countries`, `agency_id -> agencies (nullable)`, `reference_id -> references (nullable)`, `company_name`, `reg_date DATE`, `exam_date DATE`, `expiry_date DATE`, `age_years INT`, `medical_status` (`PENDING`/`FIT`/`UNFIT`/`HELD_UP`), `remarks`, `receipt_amount_text`, `receipt_paid_text`, `receipt_in_word`, `case_status` (`DRAFT`/`AWAITING_ATTACHMENTS`/`READY_FOR_REPORT`/`ISSUED`/`PRINTED`/`DELIVERED`/`REQUIRES_CORRECTION`/`CANCELLED`/`ARCHIVED`), `is_archived BOOLEAN`, `created_by -> users`, `created_at`, `updated_at` | **`UNIQUE(UPPER(TRIM(reg_no)))`** (powers instant duplicate ID check!), `INDEX(reg_date DESC)`, `INDEX(case_status)`, `INDEX(patient_id)`, `INDEX(country_id)` |
| `medical_case_exams` | `case_id` (UUID PK & FK) | `height_cm`, `weight_kg`, `bp`, `pulse_bpm`, `chest_xray_finding`, `urine_sugar`, `urine_albumin`, `malaria`, `microfilaria`, `blood_group`, `haemoglobin`, `rbs`, `s_bilirubin`, `sgpt`, `sgot`, `creatinine`, `hiv`, `hbsag`, `anti_hcv`, `vdrl`, `tpha`, `pregnancy`, `opiates`, `amphetamine`, `cannabinoids`, `leprosy`, `single_test_name`, `single_test_result`, `single_test_comments`, `medicines JSONB` (4 lines: `medicine`, `ecg`, `rbc`, `wbc`) | PK `case_id -> medical_cases` |
| `attachments` | `id` (UUID) | `case_id -> medical_cases`, `attachment_type` (`PHOTO`/`FINGERPRINT`/`XRAY`), `computed_status` (`MISSING`/`UPLOAD_PENDING`/`UPLOADED`/`VERIFIED`/`REJECTED`/`UPLOAD_FAILED`), `active_version_id -> attachment_versions (nullable)` | `UNIQUE(case_id, attachment_type)` |
| `attachment_versions` | `id` (UUID) | `attachment_id -> attachments`, `version_no INT`, `storage_provider` (`LOCAL_VPS`), `relative_storage_key` (e.g. `photos/2026/12/<case_uuid>/<ver_uuid>.jpg`), `mime_type`, `byte_size INT`, `sha256_hex CHAR(64)`, `width_px INT`, `height_px INT`, `source` (`WEB_UPLOAD`/`BRIDGE_SLK20R`/`BRIDGE_FOLDER`), `original_filename_sanitized`, `sync_operation_id -> sync_operations (nullable)`, `verification_status` (`UPLOADED`/`VERIFIED`/`REJECTED`), `verified_by -> users`, `verified_at`, `rejection_reason`, `uploaded_by -> users`, `created_at` | `UNIQUE(attachment_id, version_no)`, `UNIQUE(sync_operation_id)` where not null |
| `saudi_final_records` | `id` (UUID) | `patient_id -> patients (nullable)`, `passenger_name`, `passport_no_norm`, `reference_id -> references (nullable)`, `storage_provider` (`CLOUDFLARE_R2`), `storage_key` (NULL after 60-day purge), `sha256_hex`, `byte_size INT`, `captured_at TIMESTAMPTZ`, `captured_by -> users`, `status` (`ACTIVE`/`EXPORTED`/`PURGED`), `purged_at TIMESTAMPTZ`, `purge_audit_id BIGINT` | `INDEX(captured_at DESC)`, `INDEX(passport_no_norm)`, `INDEX(status, captured_at)` |

### Group D — Print Templates, Snapshots & Delivery
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `report_templates` | `id` (UUID) | `format_code` (`ONLINE_QR`/`ONLINE_SIGN`/`PRE_TEST`/`SINGLE_TEST`/`MONEY_RECEIPT`), `version INT`, `paper_size` (`A4`), `is_active`, `created_at` | `UNIQUE(format_code, version)` |
| `issued_report_snapshots` | `id` (UUID) | `case_id -> medical_cases`, `format_code`, `template_id -> report_templates`, `snapshot_version INT`, `verification_token VARCHAR(64)`, `payload_json JSONB` (frozen case + patient + exam + active `attachment_version_id`s + letterhead/sign/seal keys), `issued_by -> users`, `issued_at`, `is_revoked BOOLEAN`, `revoked_reason` | `UNIQUE(verification_token)`, `UNIQUE(case_id, format_code, snapshot_version)`, `INDEX(case_id)` |
| `print_events` | `id` (UUID) | `snapshot_id -> issued_report_snapshots`, `printed_by -> users`, `printed_at`, `is_reprint BOOLEAN`, `reprint_reason` | `INDEX(snapshot_id, printed_at)` |
| `delivery_events` | `id` (UUID) | `case_id -> medical_cases`, `delivered_by -> users`, `delivered_at`, `received_by_name`, `receiver_phone`, `notes` | `INDEX(case_id, delivered_at DESC)` |

### Group E — Accounts Financial Ledger (Independent of Reports, Reversal-Only)
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `daily_count_batches` | `id` (UUID) | `business_date DATE`, `notes`, `created_by -> users`, `created_at` | `UNIQUE(business_date)` |
| `financial_charges` | `id` (UUID) | `charge_no`, `business_date DATE`, `charge_source` (`DAILY_COUNT_MANUAL`/`OTHER_SELF_TEST`), `daily_count_batch_id -> daily_count_batches (nullable)`, `medical_type_id -> medical_types (nullable)`, `reference_id -> references (nullable)`, `quantity INT CHECK (quantity > 0)`, `unit_price NUMERIC(12,2)`, `total_amount NUMERIC(12,2)`, `description`, `notes`, `is_reversal BOOLEAN DEFAULT false`, `reverses_charge_id -> financial_charges (nullable)`, `created_by -> users`, `created_at` | `UNIQUE(charge_no)`, `UNIQUE(reverses_charge_id)` (prevents double reversal!), `INDEX(business_date)`, `INDEX(reference_id, business_date)` |
| `financial_payments` | `id` (UUID) | `receipt_no`, `payment_date DATE`, `collection_source` (`RECEPTION`/`DIRECT_REFERENCE`), `reference_id -> references (nullable)`, `payer_name`, `amount NUMERIC(12,2)`, `received_by -> users`, `description`, `is_reversal BOOLEAN DEFAULT false`, `reverses_payment_id -> financial_payments (nullable)`, `created_by -> users`, `created_at` | `UNIQUE(receipt_no)`, `UNIQUE(reverses_payment_id)`, `INDEX(payment_date)`, `INDEX(reference_id, payment_date)` |
| `payment_allocations` | `id` (UUID) | `payment_id -> financial_payments`, `charge_id -> financial_charges (nullable)`, `allocated_amount NUMERIC(12,2)` | `INDEX(payment_id)`, `INDEX(charge_id)` |
| `expenses` | `id` (UUID) | `expense_no`, `business_date DATE`, `category`, `amount NUMERIC(12,2)`, `description`, `payment_status` (`PAID`/`UNPAID`), `recorded_by -> users`, `notes`, `is_reversal BOOLEAN DEFAULT false`, `reverses_expense_id -> expenses (nullable)`, `created_at` | `UNIQUE(expense_no)`, `UNIQUE(reverses_expense_id)`, `INDEX(business_date)` |
| `daily_closings` | `id` (UUID) | `business_date DATE`, `opening_cash NUMERIC(12,2)`, `total_billings NUMERIC(12,2)`, `reception_cash NUMERIC(12,2)`, `reference_cash NUMERIC(12,2)`, `total_expenses_paid NUMERIC(12,2)`, `expected_cash NUMERIC(12,2)`, `actual_cash NUMERIC(12,2)`, `cash_difference NUMERIC(12,2)`, `total_reference_due_snapshot NUMERIC(12,2)`, `status` (`DRAFT`/`REVIEWED`/`CLOSED`), `closed_by -> users`, `closed_at`, `reopen_count INT`, `last_reopen_reason` | `UNIQUE(business_date)` |

**Financial Ledger Equations (Immutable Append-Only Accounting):**
- `Reference Current Due` = `references.opening_balance + SUM(financial_charges.total_amount) − SUM(financial_payments.amount)` (reversal rows store negated amounts so balances self-heal without losing original history).
- `Expected Cash (D)` = `Opening Cash (D) + Reception Cash (D) + Direct Reference Cash (D) − Paid Expenses (D)`.
- `Cash Difference (D)` = `Actual Physical Cash (D) − Expected Cash (D)`.

### Group F — HR, Payroll & Attendance (Present/Absent Only + Salary Advance)
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `employees` | `id` (UUID) | `employee_code`, `full_name`, `phone`, `address`, `designation`, `joining_date DATE`, `employment_status` (`ACTIVE`/`INACTIVE`/`TERMINATED`), `zk_device_user_id VARCHAR(32) (nullable)` | `UNIQUE(employee_code)`, `UNIQUE(zk_device_user_id)` where not null |
| `salary_structures` | `id` (UUID) | `employee_id -> employees`, `base_salary NUMERIC(12,2)`, `allowances_json JSONB`, `effective_from DATE`, `effective_to DATE (nullable)`, `created_by -> users` | `INDEX(employee_id, effective_from DESC)` |
| `salary_advances` | `id` (UUID) | `employee_id -> employees`, `advance_date DATE`, `principal_amount NUMERIC(12,2)`, `remaining_balance NUMERIC(12,2)`, `status` (`OPEN`/`PARTIALLY_SETTLED`/`SETTLED`), `notes`, `approved_by -> users` | `INDEX(employee_id, status)` |
| `advance_repayments` | `id` (UUID) | `advance_id -> salary_advances`, `payroll_item_id -> payroll_items (nullable)`, `repayment_date DATE`, `amount NUMERIC(12,2)`, `method` (`PAYROLL_DEDUCTION`/`CASH_RETURN`) | `UNIQUE(advance_id, payroll_item_id)` (prevents double deduction!) |
| `payroll_cycles` | `id` (UUID) | `year INT`, `month INT`, `status` (`DRAFT`/`APPROVED`/`CLOSED`), `approved_by -> users`, `approved_at` | `UNIQUE(year, month)` |
| `payroll_items` | `id` (UUID) | `cycle_id -> payroll_cycles`, `employee_id -> employees`, `total_present_days INT`, `base_salary_snap`, `allowances_snap`, `attendance_adjustment`, `advance_deduction`, `other_deductions`, `net_pay`, `paid_amount`, `remaining_payable`, `snapshot_json JSONB` | `UNIQUE(cycle_id, employee_id)` |
| `attendance_logs` | `id` (UUID) | `device_id -> bridge_devices`, `zk_device_user_id`, `employee_id -> employees (nullable)`, `punch_time TIMESTAMPTZ`, `device_event_id`, `sync_operation_id -> sync_operations` | `UNIQUE(device_id, zk_device_user_id, punch_time)` |
| `attendance_daily` | `id` (UUID) | `employee_id -> employees`, `work_date DATE`, `status` (`PRESENT`/`ABSENT`), `is_manually_corrected BOOLEAN` | `UNIQUE(employee_id, work_date)` |
| `attendance_corrections` | `id` (UUID) | `attendance_daily_id -> attendance_daily`, `before_status`, `after_status`, `reason`, `corrected_by -> users`, `corrected_at` | `INDEX(attendance_daily_id)` |

### Group G — Bridge, Sync Idempotency & Audit
| Table | PK | Columns & Foreign Keys | Unique & Performance Indexes |
| :--- | :--- | :--- | :--- |
| `bridge_installations` | `id` (UUID) | `workstation_name`, `machine_fingerprint`, `bridge_version`, `api_token_hash`, `watched_photo_dir`, `watched_xray_dir`, `status` (`ACTIVE`/`REVOKED`), `last_heartbeat_at`, `pending_queue_count`, `registered_by -> users` | `UNIQUE(api_token_hash)` |
| `bridge_devices` | `id` (UUID) | `installation_id -> bridge_installations`, `device_type` (`SLK20R_FINGERPRINT`/`ZK_ATTENDANCE`/`PHOTO_FOLDER`/`XRAY_FOLDER`), `device_model`, `serial_number`, `status`, `last_seen_at` | `INDEX(installation_id, device_type)` |
| `sync_operations` | `operation_id` (UUIDv7 PK) | `installation_id -> bridge_installations`, `device_id -> bridge_devices`, `op_type` (`FINGERPRINT_UPLOAD`/`PHOTO_UPLOAD`/`XRAY_UPLOAD`/`ATTENDANCE_BATCH`), `case_id (nullable)`, `payload_sha256 CHAR(64)`, `status` (`RECEIVED`/`COMPLETED`/`FAILED`), `result_entity_id`, `error_message`, `created_at` | PK `operation_id` (idempotency lock!) |
| `audit_logs` | `id` (BIGSERIAL) | `actor_user_id -> users (nullable)`, `actor_role`, `event_type`, `entity_type`, `entity_id`, `before_summary JSONB`, `after_summary JSONB`, `reason`, `ip_address`, `created_at` | `INDEX(created_at DESC)`, `INDEX(entity_type, entity_id)` |
| `application_errors` | `id` (BIGSERIAL) | `severity`, `source` (`API`/`WEB`/`BRIDGE`), `error_code`, `sanitized_message` (zero PII), `stack_trace`, `request_id`, `created_at` | `INDEX(created_at DESC)` |
| `backup_runs` | `id` (UUID) | `backup_type` (`NIGHTLY_FULL`), `db_size_bytes BIGINT`, `media_size_bytes BIGINT`, `r2_object_key`, `status` (`SUCCESS`/`FAILED`), `started_at`, `completed_at`, `error_message` | `INDEX(started_at DESC)` |

---

## 3. Duplicate Prevention & Sensitive Design Explanations

1. **Zero Base64 Images in DB:** Storing images in `/var/lib/aldoha/storage/` (and R2 for Saudi Final) keeps PostgreSQL small enough to fit cleanly in 2 GB VPS RAM and makes backups fast.
2. **Idempotent Bridge Sync vs. Intentional Overwrite:**
   - Network retry after internet drop sends the **same `operation_id`** → backend sees existing `sync_operations` row and returns HTTP 200 with the already-saved `attachment_version_id` (zero duplicates!).
   - Staff editing `F-26-2135.jpg` in Photoshop and saving over it produces a **different SHA-256** → Bridge generates a **new `operation_id`** → backend creates `version_no = N+1` and sets `active_version_id` to `vN+1`, preserving `vN` so old report snapshots never break.
3. **Instant Duplicate `REG. NO` Check:** `UNIQUE(UPPER(TRIM(reg_no)))` uses a functional index so `GET /api/cases/check-reg-no?regNo=F-26-2135` returns in **<2ms** as staff type into the form.

# Document 2 — Workflow Design (All 20 Workflows)

**Scope:** Complete operational, hardware, financial, HR, Saudi Final, and backup workflows showing exact cross-module interactions.

---

## High-Level System Workflow Map

```mermaid
flowchart LR
    A["1. Search / Check Duplicate"] --> B["2. Register Patient & Case (56 Fields + Live ID Check)"]
    B --> C["3A. Photo & X-Ray\n(Watched Folder / Web Upload)"]
    B --> D["3B. SLK20R Fingerprint\n(Dashboard -> Bridge -> VPS)"]
    C --> E["4. IT Verification (Uploaded -> Verified)"]
    D --> E
    B --> F["5. Print Any of 5 Blank-A4 Formats\n(Non-Blocking Status + Snapshot)"]
    E --> F
    F --> G["6. Explicit Delivery Handover"]
```

```mermaid
flowchart TD
    M1["Evening: Management Enters Daily Counts"] --> CHG["financial_charges (Billings)"]
    M2["Other / Self-Test Entries"] --> CHG
    C1["Cash: Reception / Direct Reference"] --> PAY["financial_payments (Cash In)"]
    E1["Daily Expenses"] --> CL["Daily Closing (Draft -> Reviewed -> Closed)"]
    CHG --> CL
    PAY --> CL
    CL -->|"Mistake Found"| REV["Authorized Reversal Entry"]
    REV --> CL
```

---

## Detailed Workflows (1–20)

### 1. Patient Registration
- **Actor:** Reception Operator / IT Operator / Management.
- **Steps:** Enter `Passport No` + `Nationality` → normalized duplicate person check runs → if new person, enter Personal & Passport info + Case fields (`REG. NO` triggers live duplicate ID check on input) → `REG. DATE` auto-sets `EXPIRY DATE = REG. DATE + 90 days` (editable) and `DOB + REG. DATE` auto-calculates `AGE` → Save as `Draft` or `Awaiting Attachments` → creates `patients`, `patient_passports`, `medical_cases`, `medical_case_exams`, and initial `attachments` metadata rows in one PostgreSQL transaction.
- **Module Interactions:** Duplicate Engine, Case Registry, Audit Logs.

### 2. Existing Patient Search
- **Actor:** Reception / IT / Management.
- **Steps:** Search by Passport No, Patient ID, `REG. NO`, or Name → open Patient Profile showing all past Medical Cases → click **"New Medical Case"** to reuse the persistent `patient_id` & `patient_passports` without duplicating the person record.
- **Module Interactions:** Patient Identity, Medical Cases, Saudi Final (links to same `patient_id`).

### 3. Medical Case Creation (and Edit)
- **Actor:** Reception / IT / Management.
- **Steps:** Enter unique manual `REG. NO` (instant check against `medical_cases.reg_no` shows green "Available" or red "Duplicate ID — already assigned to [Name]"), `REG. DATE`, Country, Agency, Medical Type, Lab/Exam/Single-Test/Receipt fields → on **Edit** of an existing case months later, changing `REG. DATE` automatically recalculates `AGE` from `DOB` relative to the new `REG. DATE`. Live Photo/Fingerprint/X-ray status badges display directly on the form (non-blocking per D-06).
- **Module Interactions:** Master Data, Attachment Status Calculator, Audit Logs.

### 4. Photo Scanning & Upload (Photoshop Folder + Web Single Upload/Overwrite)
- **Actor:** IT Staff + AL Doha Windows Bridge.
- **Steps:**
  - *Path A (Watched Folder):* IT scans photo, edits in Photoshop, saves as `<REG_NO>.jpg` (e.g., `F-26-2135.jpg` or `BR-26-530.jpg`) inside the admin-configured Photo watched folder → Bridge waits for file lock release, validates magic bytes, resizes/compresses to high-quality JPEG (`max 600×720 px`, q88–90, 4:4:4 chroma), computes SHA-256 + UUIDv7 `operation_id`, queues in SQLite outbox, uploads via HTTPS → VPS saves to `/var/lib/aldoha/storage/photos/...` and inserts `attachment_versions` (`status = UPLOADED`). Overwriting `<REG_NO>.jpg` with a modified image creates `version_no = N+1`.
  - *Path B (Web UI):* Staff uploads or replaces a single photo directly on Add/Edit Patient or Photo Management page; backend compresses identically and creates `vN+1`.
  - *Verification:* IT reviews photo on Photo Management page and marks **Verified** (`UPLOADED → VERIFIED`) or **Rejected**.
- **Module Interactions:** Windows Bridge, Local VPS Storage, Attachment Status, Audit Logs.

### 5. Fingerprint Capture (ZKTeco SLK20R via Dashboard & Bridge)
- **Actor:** Reception / IT Staff + AL Doha Bridge.
- **Steps:** Open Dashboard **"Capture Fingerprint"** (or patient's Fingerprint tab) → enter/search `REG. NO` or Patient ID and confirm Passenger Name & Passport → click **Start Capture** → Web App requests short-lived signed `capture_ticket` from backend and calls `http://127.0.0.1:47821/capture` → Bridge activates SLK20R via `ZKFPM_AcquireFingerprintImage` (**image-only, zero biometric template**), displays crisp grayscale preview → staff confirms → Bridge encodes lossless 8-bit grayscale PNG, writes to SQLite outbox (`operation_id` + SHA-256), uploads to VPS → VPS writes `/var/lib/aldoha/storage/fingerprints/...`, verifies SHA-256, returns `attachment_version_id` → Bridge marks synced and removes temporary local file → UI updates Fingerprint status immediately.
- **Module Interactions:** Windows Bridge, SLK20R SDK, VPS Storage, Report Print Engine.

### 6. X-Ray Upload (Photoshop Folder + Web Single Upload/Overwrite)
- **Actor:** IT Staff + AL Doha Windows Bridge.
- **Steps:** Same dual workflow as Photo using the admin-configured **X-Ray watched folder** (or X-Ray Management web upload). Bridge/backend validates magic bytes and compresses to high-quality grayscale JPEG (`max 1600×1600 px`, q88, ~150–280 KB) or stores validated PDF scan → saves to `/var/lib/aldoha/storage/xrays/...` → IT verifies (`UPLOADED → VERIFIED`).
- **Module Interactions:** Windows Bridge, VPS Storage, Attachment Status, Online Print Templates.

### 7. Report Readiness
- **Actor:** System State Machine.
- **Steps:** Backend tracks readiness state (`Draft → Awaiting Attachments → Ready for Report` once core fields + verified attachments + medical verdict are complete). **Per D-06**, readiness is an informational operational indicator — missing attachments never hard-block staff from opening print preview if urgent/test formats (like Single Test or Pre-Test) don't require all media.
- **Module Interactions:** Attachments, Case Lifecycle, Operational Dashboard KPIs.

### 8. Report Printing (5 Blank-A4 Formats, Zero Stored PDFs)
- **Actor:** Authorized Staff (IT / Reception / Management).
- **Steps:** Open Case → choose format (`Online QR`, `Online with Sign & Seal`, `Pre-Test`, `Single Test`, or `Money Receipt`) → backend captures/reuses an immutable `issued_report_snapshots` row (freezing all case/patient/exam values, active `attachment_version_id`s, active House-82 letterhead/doctor sign/seal assets, template version, and a cryptographic 256-bit `verification_token` for QR) → opens locked Blank-A4 Print View → loads images via authenticated Express streaming (`GET /api/attachments/versions/:versionId/content`) + renders inline SVG 1D Barcode & SVG QR Code → waits for all images to decode → triggers `window.print()` → records `print_events` (`status = PRINTED`). Zero PDF binaries saved.
- **Module Interactions:** Snapshot Store, VPS Storage Streaming, Print History, Audit Logs.

### 9. Report Delivery Confirmation
- **Actor:** Reception / IT / Management.
- **Steps:** Printing never auto-marks Delivered. When passenger/agent physically collects the report, authorized staff clicks **"Confirm Delivery"** → enters receiver name/phone/notes → backend inserts `delivery_events`, sets `case_status = DELIVERED`, updates Dashboard KPIs, and writes `audit_logs`.
- **Module Interactions:** Case Lifecycle, Operational Dashboard, Audit Logs.

### 10. Daily Accounting (Evening Manual Count Entry — Independent Department)
- **Actor:** Management (every evening, per D-07 & D-08).
- **Steps:** Open Daily Accounting for business date `D` → select Medical Type (pulls active effective-dated price from `medical_price_history`, never altering past days) → enter Reference-wise passenger counts (e.g., Korim: 10, Rahim: 5, Rakib: 15) + any variable-priced **Other / Self-Test** items → system computes line totals and posts immutable `financial_charges` rows → updates each Reference's Total Billings and Current Due.
- **Module Interactions:** Medical Prices, Reference Ledger, Daily Closing.

### 11. Reference Payment (Cash Collection)
- **Actor:** Management.
- **Steps:** Record cash payment received (`Reception` source or `Direct Reference` payment) → select Reference/Payer, Amount, Payment Date, Description, optional allocation → insert immutable `financial_payments` + `payment_allocations` → Reference `Current Due` drops only after confirmed ledger commit. Cash reported by a reference without physical handover is never recorded as received cash.
- **Module Interactions:** Reference Ledger, Daily Closing, Audit Logs.

### 12. Expense Entry
- **Actor:** Management.
- **Steps:** Enter expense (Effective Business Date, Category, Amount, Description, Payment Status `PAID`/`UNPAID`, Notes) → inserts `expenses` record. Authorized correction of effective business date logs before/after + reason in `audit_logs`.
- **Module Interactions:** Daily Closing, Financial Overviews, Audit Logs.

### 13. Daily Cash Closing
- **Actor:** Management.
- **Steps:** Select business date `D` → system calculates `Opening Cash + Reception Cash + Direct Reference Cash − Paid Expenses = Expected Cash` alongside Daily Billings and Total Reference Outstanding → Manager counts drawer and enters `Actual Physical Cash` → system records `Cash Difference` → Manager transitions `Draft → Reviewed → Closed`. Editing transactions on `<= D` is blocked; reopening requires authorized permission + mandatory audit reason.
- **Module Interactions:** Payments, Expenses, Audit Logs.

### 14. Transaction Reversal (Correction / Undo)
- **Actor:** Management / Super Admin.
- **Steps:** Select mistaken charge, payment, or expense → inspect original row → enter mandatory reason → confirm → backend inserts linked contra reversal entry (`is_reversal = true`, `reverses_*_id = original.id` with `UNIQUE` lock preventing double reversal) → recalculates Reference Due & Closing totals while keeping original + reversal rows permanently visible.
- **Module Interactions:** All Financial Ledgers, Audit Logs.

### 15. Payroll Processing (with Salary Advance)
- **Actor:** Management / Super Admin.
- **Steps:** Open Monthly Payroll Cycle → system loads active employees, active `salary_structures`, **Monthly Total Present Days** from `attendance_daily`, and open `salary_advances` → calculates Base + Allowances ± Approved Attendance Adjustments − Advance Deductions − Other Deductions = Net Pay → Management reviews, approves & closes cycle → writes immutable `payroll_items` snapshot + atomic `advance_repayments` (`UNIQUE(advance_id, payroll_item_id)` guarantees no advance is ever deducted twice) + payment history.
- **Module Interactions:** Employees, Salary Structures, Advances, Attendance, Audit Logs.

### 16. Attendance Synchronization (Present / Absent Only)
- **Actor:** AL Doha Bridge (Attendance PC) + Management.
- **Steps:** Once exact ZKTeco attendance model is confirmed (Phase 7B), Bridge syncs device event logs idempotently via `IAttendanceAdapter` → maps `zk_device_user_id → employee_id` → marks each employee **Present** or **Absent** per calendar date (no late/shift-time tracking per D-10) → computes **Monthly Total Present Days**. Manual corrections require reason and write `attendance_corrections` + `audit_logs`.
- **Module Interactions:** Windows Bridge, HR/Payroll, Audit Logs.

### 17. Saudi Final Photo Capture (Lightweight Feature on R2)
- **Actor:** Reception / IT / Management.
- **Steps:** Click **Capture Saudi Final Photo** on Dashboard → enter/search Passport No (links `patient_id` if existing patient found, otherwise captures **Passenger Name + Passport No + optional Reference** only — no medical form) → browser opens live webcam (`getUserMedia`) → preview → retake → confirm → backend compresses to high-quality color JPEG (q92–94, up to `1200×1600 px`) and uploads to **Cloudflare R2** (`saudi_final_records`).
- **Module Interactions:** Patient Identity (optional link), Cloudflare R2, 60-Day Retention Job.

### 18. Saudi Final Batch Export & 60-Day Image Purge
- **Actor:** Management + Nightly Retention Cron.
- **Steps:** Management filters Saudi Final List by date/search → selects multiple passengers → clicks **Export ZIP** → backend streams private R2 objects into a controlled ZIP (`<PassengerName>_<PassportNo>.jpg`) over authenticated HTTPS (zero public links) and logs export. Nightly cron checks `captured_at < NOW() - INTERVAL '60 days'`: permanently deletes ONLY the R2 photo file, sets `status = PURGED` and `storage_key = NULL`, keeps Passenger Name/Passport/Reference/dates permanently in PostgreSQL, and logs each purge in `audit_logs`.
- **Module Interactions:** Cloudflare R2, Audit Logs.

### 19. Windows Bridge Synchronization & Offline Recovery
- **Actor:** AL Doha Bridge Background Service.
- **Steps:** Every capture, watched-folder file, or attendance batch is persisted atomically in local SQLite (`bridge.db`) with UUIDv7 `operation_id` + SHA-256 → Upload Worker sends over TLS with DPAPI-protected Device API Token → on network outage or 5xx, retries with exponential backoff (`5s → 15s → 60s → 5m`) without losing data or creating duplicates → on HTTP 200/201/idempotent-replay with matching checksum, marks synced, cleans temporary local buffer, and updates 60s heartbeat telemetry.
- **Module Interactions:** Bridge Sync API, Attachments, Super Admin Health Panel.

### 20. Backup & Disaster Recovery
- **Actor:** Automated System Cron + Super Admin.
- **Steps:** Nightly `02:00 AM` job creates AES-256 encrypted PostgreSQL `pg_dump --format=custom` + incremental encrypted sync of `/var/lib/aldoha/storage/` → uploads to a dedicated **private Cloudflare R2 backup bucket** → pings internal backup health record shown on Super Admin Dashboard (alert if > 26h old). Quarterly restore test verifies DB + media restoration in staging.
- **Module Interactions:** PostgreSQL, VPS Private Disk, Cloudflare R2 Backup Bucket, Super Admin Health Monitor.

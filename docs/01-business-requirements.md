# Document 1 — Business Requirements Document (BRD)

**Project:** AL Doha Medical Report & Center Management System  
**Organization:** AL Doha Medical Center (House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213)  
**Stage:** Finalized Master Blueprint (Planning Only — Zero Code Written)  
**Verified Reference Inputs:** Master Blueprint (Parts 1–15), `origial_format/info.txt`, `origial_format/Form/feild_of_form.html` + Screenshots 1–3, all 5 print HTML/PDFs, and `E:\ZKFingerSDK_Windows_Standard\ZKFinger Standard SDK 5.3.0.33`.

---

## 1. Classification Legend

| Tag | Meaning |
| :--- | :--- |
| **`[Confirmed]`** | Explicitly specified in the Master Blueprint, `info.txt`, legacy reference files, or locked user decisions (D-01–D-12). |
| **`[Recommended]`** | Architect recommendation approved/retained to ensure data integrity, security, or operational reliability. |
| **`[Needs Clarification]`** | Deferred hardware/policy detail explicitly tracked in Document 10 (currently only ZKTeco attendance model sticker for Phase 7B). |
| **`[Future Phase]`** | Deferred beyond Release 1 while keeping Release 1 data contracts compatible. |

---

## 2. Product Portfolio & Scope

| ID | Scope Item | Status | Details |
| :--- | :--- | :--- | :--- |
| SC-01 | **Internal Medical Report & Center Management Web App** (Priority 1) | `[Confirmed]` | Centralized, clean, fast, secure web app for non-technical clinic staff. |
| SC-02 | **AL Doha Windows Bridge** (Windows Service + Tray + Installer) | `[Confirmed]` | Connects workstations to ZKTeco SLK20R fingerprint scanner, admin-configured Photo/X-ray watched folders, and ZKTeco attendance device. |
| SC-03 | **Public Report Verification Website** | `[Future Phase]` | Separate public web app verifying QR tokens via a restricted public API. |
| SC-04 | **Greenfield Launch (Zero Legacy Migration)** | `[Confirmed]` | `info.txt`: complete new system with zero old record migration. |
| SC-05 | **Five (5) Blank-A4 Print Formats** | `[Confirmed]` | (1) Online Report (QR), (2) Online Report with Sign & Seal, (3) Pre-Test Report, (4) Single Test / Check-up Report, (5) Money Receipt. |

---

## 3. Functional Requirements

### 3.1 Authentication, Roles & User Settings
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-AUTH-01 | Individual username + password accounts only; shared accounts prohibited; public self-registration disabled. | `[Confirmed]` | Part 2.3. |
| FR-AUTH-02 | Four roles: **Reception Operator**, **IT Operator**, **Management**, **Super Admin** (separating Reception & IT permissions per Part 2.1). | `[Confirmed]` | Backend RBAC enforced on every endpoint. |
| FR-AUTH-03 | Password reset requests submitted by users require Super Admin authorization & execution. | `[Confirmed]` | Part 2.1 & 10.1. |
| FR-AUTH-04 | Super Admin authenticates with **strong password only** (no MFA/TOTP), protected by Argon2id, progressive login rate limiting, lockout, and audit logging. | `[Confirmed]` | Decision **D-12**. |
| FR-AUTH-05 | Unified **Profile & Settings** menu identical for all users: own account info, in-app password reset request + history, and **3 daylight medical themes** (`Clinical Teal`, `MedCore Blue`, `Soft Sage Ivory`; color palette only, no dark mode for clinic staff). | `[Confirmed]` | Part 10.1 & 10.2 (Step 8). |
| FR-AUTH-06 | Dedicated Super Admin-only **Admin Control** console (`/admin-control/*`) with its own Cyber/SOC audit theme (`[data-admin-console="true"]`), unifying System Health/Security, Active Sessions & Force-Revoke, Account Unlock, Users & Resets, Master Data & Prices, Bridge & Sync, Branding/Signature/Seal/QR Config, Storage & Backups, Application Errors, and Read-Only Audit Logs. | `[Confirmed]` | Part 2.3 & 10.3 (Step 8). |

### 3.2 Operational Dashboard
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-DASH-01 | Display 7 KPIs: Today's Reports, This Month's Reports, Total Reports, Pending Reports, Completed/Delivered Reports, Attachments Pending, Device/Bridge Connection Status. | `[Confirmed]` | Part 3. |
| FR-DASH-02 | Strictly exclude financial figures, staff salaries, payroll, and HR information from the operational dashboard. | `[Confirmed]` | Part 3. |
| FR-DASH-03 | Role-filtered quick actions (Add New Patient, Search Patient, Capture Fingerprint, Capture Saudi Final Photo, Open Reports) and role-scoped System Health (App status, Bridge status, last sync, pending uploads, last backup, operational alerts). | `[Confirmed]` | Part 3. |

### 3.3 Patient Identity, Medical Case & 56-Field Unified Form
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-PAT-01 | Separate persistent **Patient** identity from visit-level **Medical Case** and immutable **Issued Report Snapshots** (`Patient → Medical Case → Issued Report Snapshots`). | `[Confirmed]` | Part 4.2. |
| FR-PAT-02 | Duplicate person warning using normalized `Passport No + Nationality` with authorized resolution (reuse existing patient for repeat medical cases vs. create new). | `[Confirmed]` | Part 4.2. |
| FR-PAT-03 | Single unified registration form preserving **all 56 legacy fields** (Section 5 below), organized cleanly into logical sections. No country-specific conditional form fields (`info.txt`). | `[Confirmed]` | Part 4.1 & `info.txt`. |
| FR-PAT-04 | Manual **`REG. NO`** entry supporting multiple clinic prefixes (e.g., `F-26-2135`, `BR-26-530`) with **instant live duplicate ID check on input** + strict DB `UNIQUE(reg_no)` constraint. | `[Confirmed]` | Decision **D-04** + User ID-check rule. |
| FR-PAT-05 | **Auto-Calculations on Form:** `EXPIRY DATE` auto-fills as `REG. DATE + 90 days` (editable); `AGE` auto-calculates from `DATE OF BIRTH` relative to `REG. DATE` (Report Date) and **automatically recalculates** when an existing patient/case is edited later and `REG. DATE` changes. | `[Confirmed]` | User auto-calculation specification. |
| FR-PAT-06 | Support Save as Draft, Validate Required Fields, Save Patient/Case, Edit Existing Record, Search Existing Patient. | `[Confirmed]` | Part 4.1. |
| FR-PAT-07 | Clean Master Data separating **Destination Country**, **Medical Type**, **Agency (RL)** (printed on reports), and **Reference/Broker** (Accounts ledger), with optional default Agency link on Reference. | `[Confirmed]` | Decision **D-05** (cleans legacy dropdown duplicates). |
| FR-PAT-08 | Main Report List with all 14 required columns (Patient Name, Passport No, Patient ID, Report/Case No, Destination Country, Medical Type, Reg Date, Report Date, Reference, Photo Status, Fingerprint Status, X-ray Status, Report Status, Delivery Status), multi-criteria search/filters, and row actions (View, Edit, Attachment Status, Print, Authorized Archive/Cancel). No permanent deletion. | `[Confirmed]` | Part 4.3. |
| FR-PAT-09 | Case status lifecycle: `Draft → Awaiting Attachments → Ready for Report → Issued → Printed → Delivered` + `Requires Correction`, `Cancelled`, `Archived`. | `[Confirmed]` | Part 4.8. |
| FR-PAT-10 | Explicit Delivery Confirmation (opening browser print dialog never auto-marks Delivered). | `[Confirmed]` | Part 4.8. |

### 3.4 Attachment & Biometric Management
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-ATT-01 | Attachment statuses (`Missing`, `Upload Pending`, `Uploaded`, `Verified`, `Rejected`, `Upload Failed`, or `Not Required`) computed strictly from verified file records (never manual toggle flags). | `[Confirmed]` | Part 4.4. |
| FR-ATT-02 | **Non-Blocking Attachment Status (D-06):** Missing attachments do **not** block staff from saving or printing; live Photo / Fingerprint / X-ray status badges are shown directly on the Add/Edit Patient form and Report List. | `[Confirmed]` | Decision **D-06**. |
| FR-ATT-03 | Dedicated pages for **Photo Management**, **Fingerprint Management**, and **X-ray Management** (search, ID, name, passport, status, date, upload/capture option, verification status). Default list hides sensitive images until authorized click-to-view. Explicit `Uploaded → Verified` gate (`Uploaded != Verified`). | `[Confirmed]` | Part 4.4. |
| FR-ATT-04 | **Photo & X-Ray Dual Intake:** (1) Admin-configured local watched folders synced continuously by AL Doha Bridge (Photoshop-edited files named by Medical ID like `F-26-2135.jpg` or `BR-26-530.jpg`, compressed on PC before upload, overwrite creates version `vN+1`), AND (2) single manual upload/overwrite inside the Web UI. | `[Confirmed]` | User upload workflow specification. |
| FR-ATT-05 | **Fingerprint Capture:** Capture via **ZKTeco SLK20R** from Dashboard/Fingerprint Management through AL Doha Bridge → lossless 8-bit grayscale PNG → idempotent upload → confirmed checksum before status update. **Zero biometric matching templates stored.** | `[Confirmed]` | Part 4.5 & `info.txt`. |
| FR-ATT-06 | **Eliminate manual Barcode & QR uploads:** Auto-generate Code 128 1D Barcode (from `REG. NO`) and QR Code (from unpredictable verification token). | `[Confirmed]` / `[Recommended]` | `info.txt` + removes legacy `clientbarcode.php` / `clientqrcode.php`. |

### 3.5 Report Printing & Template System (5 Blank-A4 Formats)
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-PRT-01 | Single patient/case entry feeds all **5 blank-A4 formats**: (1) Online Report (QR), (2) Online Report with Sign & Seal, (3) Pre-Test Report, (4) Single Test / Check-up Report, (5) Money Receipt. | `[Confirmed]` | Part 5 & `info.txt`. |
| FR-PRT-02 | Preserve exact legacy layout, margins, letterhead, fonts, field positions, photo/fingerprint/X-ray/QR/barcode/signature/seal placement, and wording — applying **D-01** (House-82 address on all 5), **D-02** (keep hardcoded exam values verbatim; fix literal `"Name"` → real Passenger Full Name), and **D-03** (keep `mg/dl`/`gm/dl` verbatim; keep `LEPROSY` on Online+Sign and absent on plain Online; fix spelling mistakes only). | `[Confirmed]` | Decisions **D-01, D-02, D-03**. |
| FR-PRT-03 | **No Permanent PDF Storage:** Persist immutable `issued_report_snapshots` (frozen JSON + template version + exact `attachment_version_id`s + `verification_token`) and render on demand; log every print event in `print_events`. | `[Confirmed]` | Part 5. |
| FR-PRT-04 | **Standalone Money Receipt (D-07):** Money Receipt uses the `AMOUNT`, `PAID`, and `IN WORD` fields on the patient/case form and can be printed optionally per passenger without creating or modifying Accounts ledger entries. | `[Confirmed]` | Decision **D-07**. |
| FR-PRT-05 | Auto-generated QR encodes `https://<configurable-domain>/verify/<256-bit-token>` exposing zero internal DB IDs or private attachments. | `[Confirmed]` | Part 5 & `info.txt`. |

### 3.6 Accounts Management (Independent Department)
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-ACC-01 | Super Admin manages Medical Types and effective-dated Prices; price updates never alter historical transactions. | `[Confirmed]` | Part 6.1. |
| FR-ACC-02 | **Evening Manual Daily Count Entry (D-08):** Management manually enters daily counts per Medical Type and Reference every evening (100% decoupled from medical report cases), plus variable-priced **Other / Self-Test** entries. | `[Confirmed]` | Decisions **D-07, D-08**. |
| FR-ACC-03 | Strict separation of Billings, Cash Received, Outstanding Due, Expenses, Expected Cash, Actual Physical Cash, Cash Difference. | `[Confirmed]` | Part 6.4. |
| FR-ACC-04 | Reference Management (Name, Office, Contact, Address, Agency, Status, Opening Balance, Medical Types processed, Passenger counts, Billings, Payments, Current Due, Date-wise History). | `[Confirmed]` | Part 6.5. |
| FR-ACC-05 | Cash-only collection (Reception source vs. Direct Reference Payment) into one centralized ledger; partial/multiple payments; due reduced only upon recorded receipt; reference-reported cash not counted as physical cash until received. | `[Confirmed]` | Part 6.6. |
| FR-ACC-06 | Daily Expense entry (Date, Category, Amount, Description, Payment Status, Recorded By, Notes) with authorized effective-date correction. | `[Confirmed]` | Part 6.7. |
| FR-ACC-07 | Daily Closing (`Draft → Reviewed → Closed`) reconciling Opening Cash + Cash Received − Paid Expenses = Expected Cash vs. Actual Cash → Cash Difference; reopening requires authorization + audit reason. | `[Confirmed]` | Part 6.8. |
| FR-ACC-08 | **Reversal-Only Corrections:** Zero hard deletion; mistaken transactions reversed via linked contra entries with mandatory reason and balance recalculation. | `[Confirmed]` | Part 6.9. |
| FR-ACC-09 | Daily, Monthly, Date-wise Historical, Six-Month Activity View (viewing window only, never auto-erased), and Total financial summaries. | `[Confirmed]` | Part 6.10. |

### 3.7 HR, Payroll & Attendance (Management-Only)
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-HR-01 | Employee directory (Employee ID, Name, Contact, Address, Designation, Joining Date, Salary Structure, Status, ZKTeco Device User ID mapping). | `[Confirmed]` | Part 7.1. |
| FR-HR-02 | Salary structures, salary change history, **Salary Advances** (guaranteed single deduction + partial settlement), deductions, and salary payment history. | `[Confirmed]` | Part 7.2, 7.3 & User confirmation. |
| FR-HR-03 | Monthly Payroll cycle calculating Base + Allowances ± Approved Adjustments − Advance Deductions − Other Deductions = Net Pay vs. Paid vs. Remaining Payable, saving an immutable **Payroll Snapshot** on approval/close. | `[Confirmed]` | Part 7.4. |
| FR-HR-04 | **Present / Absent Attendance Only (D-10):** ZKTeco attendance sync via Bridge + audited manual corrections tracking daily **Present vs. Absent** only → **Monthly Total Present Days** (no late-minute, early-exit, or shift-time tracking). Exact ZKTeco adapter plugged in after hardware model confirmation (**D-09**). | `[Confirmed]` / `[Needs Clarification]` | Decisions **D-09, D-10**. |

### 3.8 Saudi Final Management (Lightweight Photo Module on Cloudflare R2)
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-SF-01 | Lightweight standalone module (Name + Passport No + optional Reference + Live Photo — **no medical form**). Browser webcam capture (`getUserMedia`) → preview → retake → confirm → high-quality JPEG uploaded to **Cloudflare R2** (linked to existing patient if passport matches, avoiding duplicates). | `[Confirmed]` | Part 8.1, 9.8 & User clarification. |
| FR-SF-02 | Saudi Final List (Name, Passport, Patient ID if linked, Reference, Photo, Capture Date, Status) with search, date filter, manual add, view, multi-select, and **Batch ZIP Export** (`<Name>_<PassportNo>.jpg` inside ZIP only; zero public links). | `[Confirmed]` | Part 8.2, 8.3. |
| FR-SF-03 | **Rolling 60-Day Image Purge (D-11):** Nightly job permanently deletes ONLY Saudi Final photo files from Cloudflare R2 older than 60 days while **retaining all passenger data/metadata forever** and logging every deletion event. Never touches normal medical photos or fingerprints. | `[Confirmed]` | Decision **D-11**. |
| FR-SF-04 | Official WhatsApp Business API auto-send. | `[Future Phase]` | Part 8.3. |

### 3.9 AL Doha Windows Bridge
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-BRG-01 | Installed via `AL Doha Bridge` installer **only** on PCs needing local hardware or folder sync (Reception PC, IT PC, Attendance PC). | `[Confirmed]` | Part 9.1. |
| FR-BRG-02 | Modules: SLK20R Fingerprint Adapter (`ZKFinger Standard SDK 5.3.0.33`), Pluggable Attendance Adapter, Admin-Configured Photo/X-Ray Watched Folders, Pre-Upload Image Compressor, SQLite Offline Outbox, Idempotent HTTPS Uploader (`operation_id` + SHA-256), Loopback Signed-Ticket Listener (`127.0.0.1`), Health Heartbeat. | `[Confirmed]` | Part 9.2–9.7. |

### 3.10 Public Verification Website
| ID | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| FR-PUB-01 | Separate future public app verifying reports by unpredictable QR token (`GET /api/public/verify/:token`), never exposing internal DB IDs, attachments, or name/passport bulk search. | `[Future Phase]` | Part 13. |

---

## 4. Non-Functional Requirements

| ID | Category | Requirement | Status |
| :--- | :--- | :--- | :--- |
| NFR-01 | **Security** | HTTPS/TLS 1.2+ (Caddy), Argon2id password hashing, strict backend RBAC, login rate limiting + lockout, HttpOnly/SameSite server-backed sessions, CSRF/XSS/SQLi protection, zero secrets in code. | `[Confirmed]` |
| NFR-02 | **Storage & Privacy** | Hybrid private storage (VPS Private Disk for compressed report Photo/Fingerprint/X-Ray; Cloudflare R2 for Saudi Final 60-day photos & encrypted backups); zero Base64 in DB; zero public URLs; zero biometric templates; zero PII in debug logs. | `[Confirmed]` |
| NFR-03 | **Auditability** | Append-only `audit_logs` separate from `application_errors` covering all 13 event categories in Part 12. | `[Confirmed]` |
| NFR-04 | **VPS Efficiency** | Fit comfortably inside **1 vCPU / 2 GB RAM / 25 GB NVMe** (target ~650–850 MB total VPS RAM; no Docker; no headless Chromium on VPS; off-VPS static Vite build). | `[Confirmed]` |
| NFR-05 | **Offline Resilience** | Bridge local SQLite outbox queues captures/scans during internet drops and retries idempotently upon reconnect. | `[Confirmed]` |
| NFR-06 | **Backup & Recovery** | Nightly encrypted `pg_dump` + `/var/lib/aldoha/storage` sync to private Cloudflare R2 backup bucket; documented quarterly restore drills. | `[Confirmed]` |

---

## 5. Complete Legacy Form Audit (`feild_of_form.html` — All 56 Input Controls)

*Verified line-by-line from `origial_format/Form/feild_of_form.html` and Screenshots 1–3. Zero fields omitted; zero fields invented.*

| # | Legacy Label | Legacy `name` | Type / Options / Unit | Form Section | Printed In |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | `REG. NO :` | `serial` | Text (manual + live duplicate check) | 1. Case & Registration | All 5 + Auto 1D Barcode |
| 2 | `REG. DATE :` | `entrydate` | Date (`DD.MM.YYYY`) | 1. Case & Registration | All 5 |
| 3 | `EXPIRY DATE :` | `expirydate` | Date (`DD.MM.YYYY`, auto `REG. DATE + 90d`) | 1. Case & Registration | Online, Online+Sign |
| 4 | `COUNTRY NAME :` | `student_country` | Select (135 legacy dirty values → clean master table) | 1. Case & Registration | All 5 |
| 5 | `FULL NAME :` | `fname` | Text | 2. Personal Info | All 5 (incl. fixed `"Name"` sentence) |
| 6 | `FATHER'S NAME:` | `gfname` | Text | 2. Personal Info | Pre-Test, Single Test, Money Receipt |
| 7 | `MOTHER'S NAME :` | `mname` | Text | 2. Personal Info | Pre-Test |
| 8 | `DATE OF BIRTH :` | `dob` | Date (`DD.MM.YYYY`) | 2. Personal Info | Online, Online+Sign, Pre-Test, Receipt |
| 9 | `AGE :` | `gmname` | Number (`Yrs`, auto DOB vs `REG. DATE`) | 2. Personal Info | Online, Online+Sign, Single Test |
| 10 | `GENDER :` | `gender` | Select: `MALE`, `FEMALE` | 2. Personal Info | All 5 |
| 11 | `MARITAL STATUS :` | `merital` | Select: `UNMARRIED`, `MARRIED` | 2. Personal Info | Online, Online+Sign |
| 12 | `RELIGION :` | `rship` | Text | 2. Personal Info | Online, Online+Sign |
| 13 | `NATIONALITY :` | `nationality` | Text | 2. Personal Info | Online, Online+Sign |
| 14 | `PASSPORT NO :` | `passport` | Text | 3. Passport Info | All 5 |
| 15 | `ISSUE DATE :` | `issue` | Date (`DD.MM.YYYY`) | 3. Passport Info | Online, Online+Sign |
| 16 | `ISSUE PLACE :` | `lname` | Text | 3. Passport Info | Online, Online+Sign |
| 17 | `COMPANY :` | `tel` | Text | 4. Agency & Reference | Online, Online+Sign |
| 18 | `AGENCY :` | `student_agency` | Select (60 legacy values → clean master table) | 4. Agency & Reference | Online, Online+Sign, Pre-Test, Receipt |
| 19 | `HEIGHT :` | `gtel` | Number (`cm`) | 5. Physical & Vitals | Online, Online+Sign, Pre-Test |
| 20 | `WEIGHT :` | `expiry` | Number (`kg`) | 5. Physical & Vitals | Online, Online+Sign, Pre-Test |
| 21 | `B.P :` | `glname` | Text (`mm / Hg` → prints `mm of Hg`) | 5. Physical & Vitals | Online, Online+Sign, Pre-Test |
| 22 | `PULSE :` | `address` | Number (`bpm`) | 5. Physical & Vitals | Pre-Test |
| 23 | `CHEST XRAY :` | `xray` | Text | 5. Physical / Radiology | Online, Online+Sign, Pre-Test (`Chest P/A View`) |
| 24 | `SUGAR :` | `address1` | Text | 6. Lab — Routine | Online, Online+Sign |
| 25 | `ALBUMIN :` | `visatype` | Text | 6. Lab — Routine | Online, Online+Sign |
| 26 | `MALARIA :` | `degree1` | Text | 6. Lab — Blood CBC | Online, Online+Sign |
| 27 | `MICROFILARIA :` | `degree2` | Text | 6. Lab — Blood CBC | Online, Online+Sign |
| 28 | `BLOOD GROUP :` | `degree3` | Select: `"A" (+VE)` .. `"AB" (-VE)` | 6. Lab — Blood CBC | Online, Online+Sign, Pre-Test |
| 29 | `HAEMOGLOBIN :` | `degree4` | Number (Form/Pre-Test: `mg/dl`, Online: `gm/dl` kept per D-03) | 6. Lab — Biochem/CBC | Online, Online+Sign, Pre-Test |
| 30 | `R.B.S :` | `result1` | Number (`mmol/L`) | 6. Lab — Biochem | Online, Online+Sign, Pre-Test (`Sugar Random`) |
| 31 | `S. BILIRUBIN :` | `result2` | Number (`mg/dl`) | 6. Lab — Biochem | Online, Online+Sign, Pre-Test |
| 32 | `SGPT :` | `result3` | Number (`U/L`) | 6. Lab — Biochem | Online, Online+Sign |
| 33 | `SGOT :` | `result4` | Number (`U/L`) | 6. Lab — Biochem | Online, Online+Sign |
| 34 | `CREATININE :` | `year1` | Number (Form: `gm/dl`, Online: `mg/dl` kept per D-03) | 6. Lab — Biochem | Online, Online+Sign |
| 35 | `HIV I & HIV II :` | `year2` | Text | 6. Lab — Serology | Online, Online+Sign |
| 36 | `HBsAg :` | `year3` | Text | 6. Lab — Serology | Online, Online+Sign, Pre-Test |
| 37 | `ANTI HCV :` | `year4` | Text | 6. Lab — Serology | Online, Online+Sign |
| 38 | `VDRL :` | `vdrl` | Select: `NON-REACTIVE`, `REACTIVE` | 6. Lab — Serology | Online, Online+Sign, Pre-Test |
| 39 | `TPHA :` | `tpha` | Select: `NEGATIVE`, `POSITIVE` | 6. Lab — Serology | Online, Online+Sign, Pre-Test |
| 40 | `PREGNANCY :` | `pregnancy` | Select: `NOT APPLICABLE`, `NEGATIVE`, `POSITIVE` | 6. Lab — Serology | Online, Online+Sign, Pre-Test |
| 41 | `OPIATES :` | `opiates` | Select: `NEGATIVE`, `POSITIVE` | 6. Lab — Toxicology | Online, Online+Sign |
| 42 | `AMPHETAMINE :` | `amphetamine` | Select: `NEGATIVE`, `POSITIVE` | 6. Lab — Toxicology | Online, Online+Sign |
| 43 | `CANNABINOIDS :` | `cannabinoids` | Select: `NEGATIVE`, `POSITIVE` | 6. Lab — Toxicology | Online, Online+Sign |
| 44 | `LEPROSY :` | `leprosy` | Select: `Not Applicable`, `NEGATIVE`, `POSITIVE` | 6. Lab — Serology | Online+Sign ONLY (per D-03) |
| 45 | `STATUS :` | `status` | Select: `PENDING`, `FIT`, `UNFIT`, `HELD UP` | 7. Verdict | Online, Online+Sign, Pre-Test |
| 46 | `REMARKS :` | `remarks` | Text | 7. Verdict | Online, Online+Sign |
| 47 | `AMOUNT :` | `amount` | Text/Numeric (standalone per D-07) | 8. Standalone Receipt | Money Receipt |
| 48 | `PAID :` | `paid` | Text/Numeric (standalone per D-07) | 8. Standalone Receipt | Form / Receipt Info |
| 49 | `IN WORD :` | `inword` | Text (standalone per D-07) | 8. Standalone Receipt | Money Receipt |
| 50 | `TEST NAME :` | `testname` | Text | 9. Single Test | Single Test |
| 51 | `RESULT :` | `result` | Text | 9. Single Test | Single Test |
| 52 | `COMMENTS :` | `comments` | Text | 9. Single Test | Single Test |
| 53–56 | `MEDICINE :` (Lines 1–4) | `medicine`, `ecg`, `rbc`, `wbc` | 4 Text lines | 9. Single Test | Single Test |

*Additional New System Metadata Fields on Case:* `Medical Type` (for operational categorization) and `Reference` (optional, separated from printed `Agency`).

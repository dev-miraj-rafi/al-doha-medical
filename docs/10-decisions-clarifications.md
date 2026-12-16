# Document 10 — Finalized Decision Register & Remaining Item

All 12 architectural/business decisions and form behavior rules from the Master Blueprint audit are now **RESOLVED AND LOCKED** below. Only **1 hardware detail** (ZKTeco attendance device model sticker for Phase 7B) remains deferred.

---

## 1. Locked Decisions (D-01 through D-12 + Form Rules)

| ID | Topic | Final Locked Decision | Operational & Architectural Consequence |
| :--- | :--- | :--- | :--- |
| **D-01** | **Clinic Letterhead Address** | Unified across all 5 formats: **House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213** (configurable asset in Super Admin Settings, frozen per snapshot). | Eliminates House-82 vs. House-87 inconsistency across formats while preserving historical snapshots. |
| **D-02** | **Hardcoded Physical Exam & `"Name"` Bug** | Keep all legacy hardcoded physical exam lines (`Eye 6/6`, `Ear NAD`, `Heart NAD`, etc.) verbatim; **FIX** literal `"Name"` bug (`for Mr./Mrs. Name Who is FIT`) to print actual **Passenger Full Name**. | Fast staff workflow preserved; eliminates embarrassing `"Mr./Mrs. Name"` print defect. |
| **D-03** | **Units, `LEPROSY` Row & Typos** | Keep `mg/dl` / `gm/dl` units verbatim per format; keep `LEPROSY` present on **Online with Sign** and absent on plain **Online**; **fix spelling mistakes only** (`Marital`, `Psychiatric`, `pertaining`, `Bilirubin`, `VARICOSE VEINS`, `For the above`). | Exact continuity with existing reports with clean English spelling. |
| **D-04** | **`REG. NO` & Instant Duplicate ID Check** | Manual `REG. NO` entry supporting multiple prefixes (`F-26-2135`, `BR-26-530`, etc.) with **instant live duplicate check on input** + `UNIQUE(UPPER(TRIM(reg_no)))` in DB. | Prevents accidental duplicate Medical IDs across concurrent reception workstations. |
| **D-05** | **Agency vs. Reference Separation** | Separate **Agency** (printed on report) and **Reference** (Accounts ledger), with optional default Agency link on Reference. | Fixes legacy 60-item messy dropdown without breaking report display or Accounts dues. |
| **D-06** | **Attachment Status Policy** | **No blocking requirement** — show live Photo/Fingerprint/X-Ray status on Add/Edit Patient & Report List; staff can save/print flexibly. | Prevents bottlenecks during urgent/walk-in testing while keeping missing files visibly tracked. |
| **D-07** | **Accounts Independence & Money Receipt** | **Accounts is a separate department.** Keep `AMOUNT`, `PAID`, `IN WORD` on the medical form for optional standalone Money Receipt printing; printing a receipt never touches Accounts. | Preserves existing clinic receipt habits with zero interference to Accounts reconciliation. |
| **D-08** | **Daily Medical Count Entry** | Management manually enters daily counts every evening (decoupled from Medical Cases). | Matches clinic's exact evening closing routine cleanly. |
| **D-09** | **ZKTeco Attendance Device Model** | Build HR/Payroll core first (Phase 7A); plug in `IAttendanceAdapter` once clinic device model sticker is confirmed (Phase 7B). | **Zero blocker** for Phases 1–6 and 7A. |
| **D-10** | **Attendance Rules & Salary Advance** | Track **Present / Absent only per day** → **Monthly Total Present Days** (no late/shift-time tracking). **Keep Salary Advance** with guaranteed single deduction & partial settlement. | Clean, unambiguous payroll calculation without unapproved shift deductions. |
| **D-11** | **Saudi Final 60-Day Retention** | Lightweight separate feature (Name + Passport + optional Reference + webcam live photo on **Cloudflare R2**). Permanently delete ONLY the photo image after **60 days**, keeping passenger data/metadata forever. | Protects R2 free tier and privacy while maintaining a permanent passenger audit log. |
| **D-12** | **Hosting & Super Admin Auth** | **Spaceship Standard VPS (1 vCPU, 2 GB RAM, 25 GB NVMe, 1 TB)** with native Ubuntu 24.04 + Caddy + Static Vite + Modular Express/Prisma + PostgreSQL 16 + Hybrid VPS/R2 Storage. Super Admin uses **strong password only** (no MFA), hardened by Argon2id, rate limiting, lockout & audit logs. | Steady VPS RAM ~675–805 MB (<40% of 2 GB), 0% Chromium CPU spikes, 4+ years of compressed media on NVMe + nightly R2 off-site backup. |
| **D-13** | **Daylight Medical Themes & Separate Admin Control Console** | Replace dark theme with **3 daylight medical themes** (`THEME_TEAL` Clinical Teal, `THEME_BLUE` MedCore Blue, `THEME_SAGE` Soft Sage Ivory) inside unified **Profile & Settings** (same menu for all users + self-service password reset request). Super Admin has a totally separate **Admin Control** console (`/admin-control/*`) styled in a distinct **Cyber/SOC audit theme**. | Keeps clinic UI crisp and legible in daylight while giving Super Admin a dedicated security, audit, session, branding, and backup command center. |
| **AUTO** | **Expiry & Dynamic Age Calculation** | `EXPIRY DATE` auto-fills `REG. DATE + 90 days` (editable). `AGE` auto-calculates from `DOB` relative to `REG. DATE` (Report Date) and **recalculates automatically** if an existing record is edited later and `REG. DATE` changes. | Eliminates manual date math errors on both new registrations and future repeat edits. |

---

## 2. Single Deferred Hardware Item (Before Phase 7B Only)

| ID | Item Needed | When Needed | Action Required |
| :--- | :--- | :--- | :--- |
| **HW-01** | Exact **ZKTeco Attendance Machine Model & Connection** (e.g., `K40` / `uFace800` / `SpeedFace`, LAN IP vs USB) | Before **Phase 7B** | Read the model sticker on the clinic's ZKTeco attendance machine and note whether a LAN cable is connected. |

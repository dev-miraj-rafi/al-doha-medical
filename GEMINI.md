# AL DOHA MEDICAL CENTER — PROJECT WORKSPACE GUIDE (`GEMINI.md`)

**Project:** AL Doha Medical Report & Center Management System  
**Organization:** AL Doha Medical Center (House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213)  
**Stage:** Master Architecture Blueprint Locked (Incremental Phased Build — No One-Shot Generation)

---

## 1. Mandatory Reading Before Any Code or Edits

Every future session working in this workspace **MUST** read these files before planning or writing code:

1. `docs/01-business-requirements.md` — BRD & complete 56-field audit of the legacy form
2. `docs/02-workflow-design.md` — All 20 end-to-end business & technical workflows
3. `docs/03-architecture-design.md` — System topology & 1 vCPU / 2 GB RAM / 25 GB NVMe budget
4. `docs/04-database-design.md` — Complete PostgreSQL ERD, tables, keys, indexes, ledger & file metadata
5. `docs/05-permission-matrix.md` — Role-by-role permission matrix (Reception, IT, Management, Super Admin)
6. `docs/06-windows-bridge-plan.md` — .NET 8 C# Windows Bridge, SLK20R SDK (`5.3.0.33`), watched folders & outbox sync
7. `docs/07-print-template-strategy.md` — Exact specs for all 5 Blank-A4 print formats & immutable snapshots
8. `docs/08-security-recovery-plan.md` — Auth, RBAC, upload security, audit logs, R2 backups & recovery
9. `docs/09-development-roadmap.md` — Phased delivery roadmap (Phase 0 through Phase 8) & acceptance gates
10. `docs/10-decisions-clarifications.md` — All 12 locked business/technical decisions & deferred hardware item
11. `origial_format/` — Read-only reference HTML/CSS/PDFs & form screenshots (**NEVER modify, never commit to Git**)

---

## 2. Locked Production Tech Stack (Tuned for Spaceship Standard VPS)

- **Target VPS:** Spaceship Standard VPS (**1 vCPU, 2 GB RAM, 25 GB NVMe SSD, 1 TB Bandwidth**), Ubuntu 24.04 LTS + 2 GB swap.
- **No Docker & No Headless Chromium on VPS:** Services run natively via `systemd` + `Caddy` to keep total VPS RAM around ~650–850 MB. Never run `vite build` on the VPS; build static `dist/` off-VPS.
- **Frontend (`apps/web`):** React + TypeScript + Tailwind CSS + shadcn/ui + TanStack Query + React Hook Form + Zod + Vite (static bundle served by Caddy). Three daylight medical themes (`THEME_TEAL` Clinical Teal, `THEME_BLUE` MedCore Blue, `THEME_SAGE` Soft Sage Ivory — no dark theme for clinic staff; color tokens only, layout invariant) in unified **Profile & Settings** (identical for all roles), plus a totally separate Super Admin-only **Admin Control** console (`/admin-control/*`) styled with its own Cyber/SOC audit theme.
- **Backend (`apps/api`):** Modular Node.js (LTS) + Express + TypeScript + Zod + Prisma ORM.
- **Database:** PostgreSQL 16 (`shared_buffers = 384MB`, `max_connections = 50`, `NUMERIC(12,2)` for all money fields, `UUIDv7` keys).
- **Print Engine (5 Formats):** Locked Blank-A4 HTML/CSS Print View (`@page { size: A4 portrait; margin: 0; }`, `210mm × 297mm`) with inline SVG Code 128 Barcode + inline SVG QR Code, image-load completion guard, and `window.print()`. Zero permanent PDFs stored.
- **Hybrid Private Storage:**
  - **VPS Private Disk (`/var/lib/aldoha/storage/`, outside web root, zero public URLs):** Compressed Passenger Photos (JPEG q88–90, max `600×720 px`), SLK20R Fingerprints (lossless 8-bit grayscale PNG, zero biometric templates), and Chest X-Rays (grayscale JPEG q88, max `1600×1600 px`). Served only via authenticated Express streaming (`GET /api/attachments/versions/:versionId/content`).
  - **Cloudflare R2 (Private Bucket):** Saudi Final live webcam photos (high-quality color JPEG q92–94, up to `1200×1600 px`, permanently purged after 60 days while keeping passenger metadata forever) + nightly encrypted off-site backups (`pg_dump` + `/var/lib/aldoha/storage`).
- **Windows Bridge (`apps/windows-bridge`):** C# / .NET 8 (`win-x64`) Windows Service + Tray Companion + SQLite local outbox + `SixLabors.ImageSharp` + official `E:\ZKFingerSDK_Windows_Standard\ZKFinger Standard SDK 5.3.0.33\C#\lib\x64\libzkfpcsharp.dll` (`ZKFPM_AcquireFingerprintImage` image-only capture) + Inno Setup installer (`AL Doha Bridge`).

---

## 3. Non-Negotiable Business & Engineering Rules

1. **Greenfield Launch:** Zero legacy data migration; no country-specific form conditions.
2. **All 56 Legacy Form Fields Preserved:** Single unified registration/case form feeds all 5 Blank-A4 print formats (`Online QR`, `Online w/ Sign`, `Pre-Test`, `Single Test`, `Money Receipt`).
3. **Locked Clinical & Print Rules (D-01, D-02, D-03):**
   - Unified letterhead address across all 5 formats: **House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213**.
   - Keep legacy hardcoded physical exam findings verbatim in templates, **but fix** the literal `"Name"` bug (`for Mr./Mrs. Name Who is FIT` → print actual Passenger Full Name).
   - Keep legacy units verbatim (`mg/dl`, `gm/dl`), keep `LEPROSY` present on `Online with Sign` and absent on plain `Online`, and **fix spelling mistakes only**.
4. **Manual `REG. NO` with Instant Duplicate Check (D-04):** Multiple prefixes supported (e.g., `F-26-2135`, `BR-26-530`). Live duplicate check fires immediately on ID input, backed by `UNIQUE(reg_no)` in PostgreSQL.
5. **Form Auto-Calculations:**
   - `EXPIRY DATE` auto-fills as `REG. DATE + 90 days` (editable).
   - `AGE` auto-calculates from `DATE OF BIRTH` relative to `REG. DATE` (Report Date), and automatically recalculates whenever an existing record is edited and `REG. DATE` changes.
6. **Non-Blocking Attachment Status (D-06):** Never block actions or printing based on missing attachments; always compute attachment status (`Missing`, `Upload Pending`, `Uploaded`, `Verified`, `Rejected`, `Upload Failed`) strictly from verified file metadata and display it live on Add/Edit Patient and Report List screens.
7. **Accounts Department Independence (D-07, D-08):** Accounts is a completely separate department. Keep `AMOUNT`, `PAID`, and `IN WORD` on the medical form for standalone Money Receipt printing (does NOT touch Accounts). Management enters daily medical counts manually every evening.
8. **Immutable Financial Ledger & Reversals:** Never hard-delete financial transactions or medical records; financial corrections happen exclusively via linked Reversal entries with reason and audit log.
9. **HR & Attendance (D-09, D-10):** Attendance tracks **Present / Absent only per day** → Monthly Total Present Days (no late/shift-time tracking). **Keep Salary Advance** with single-deduction guarantee. Exact ZKTeco attendance model adapter (`IAttendanceAdapter`) plugs in once clinic hardware sticker model is confirmed.
10. **Security & Privacy (D-12 + Part 12):**
    - Super Admin uses **strong password-only login** (no MFA), hardened with Argon2id, login rate-limiting, lockout, session revocation, and audit logs.
    - Never store Base64 images in PostgreSQL, never store biometric templates, never expose public file URLs, never log patient PII in error/debug logs, and **never use real patient data in dev/test or commit `origial_format/` to Git** (must be in `.gitignore`).
11. **Incremental Development:** Follow `docs/09-development-roadmap.md` phase by phase. Every phase must pass automated tests and explicit acceptance criteria before moving to the next phase.

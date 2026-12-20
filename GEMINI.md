# AL DOHA MEDICAL CENTER — PROJECT WORKSPACE GUIDE (`GEMINI.md`)

**Project:** AL Doha Medical Report & Center Management System  
**Organization:** AL Doha Medical Center (House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213)  
**Stage:** Local Internal Application Complete (Phases 1–8 Overhaul Verified — Public Website Deferred)

---

## 1. Reference Documentation

1. `docs/01-business-requirements.md` — BRD & complete 56-field audit of the legacy form
2. `docs/02-workflow-design.md` — End-to-end business & technical workflows
3. `docs/03-architecture-design.md` — System topology & 1 vCPU / 2 GB RAM / 25 GB NVMe budget
4. `docs/04-database-design.md` — PostgreSQL schema & file metadata architecture
5. `docs/05-permission-matrix.md` — 3-role permission matrix (`IT Executive`, `Management`, `Super Admin`)
6. `docs/06-windows-bridge-plan.md` — .NET 8 C# Windows Bridge, SLK20R SDK (`5.3.0.33`), watched folders & outbox sync
7. `docs/07-print-template-strategy.md` — Exact specs for all 5 Blank-A4 print formats & immutable snapshots
8. `docs/08-security-recovery-plan.md` — Auth, RBAC, upload security, audit logs, R2 backups & recovery
9. `docs/09-development-roadmap.md` — Phased delivery roadmap & acceptance gates
10. `docs/10-decisions-clarifications.md` — Locked business/technical decisions
11. `origial_format/` — Read-only reference HTML/CSS/PDFs & form screenshots (**NEVER modify, never commit to Git**)

---

## 2. Production Tech Stack (Tuned for Spaceship Standard VPS)

- **Target VPS:** Spaceship Standard VPS (**1 vCPU, 2 GB RAM, 25 GB NVMe SSD, 1 TB Bandwidth**), Ubuntu 24.04 LTS + 2 GB swap.
- **No Docker & No Headless Chromium on VPS:** Services run natively via `systemd` + `Caddy`. Never run `vite build` on the VPS.
- **Frontend (`apps/web`):** React + TypeScript + Tailwind CSS + TanStack Query + Vite. Single daylight **Medical Blue** theme (zero theme switcher) with a fixed 7-item left sidebar (`Dashboard`, `Report`, `Saudi Final`, `Accounts`, `HR`, `Profile`, `Admin Control`) + mobile drawer, plus a separate Cyber/SOC Super Admin-only **Admin Control** console (`/admin-control/*`).
- **Backend (`apps/api`):** Modular Node.js (LTS) + Express + TypeScript + Zod + Prisma ORM.
- **Database:** PostgreSQL 16 (`NUMERIC(12,2)` for all money fields, `UUIDv7` keys, Asia/Dhaka `+06:00` date logic).
- **Print Engine (5 Formats):** Locked Blank-A4 HTML/CSS Print View (`@page { size: A4 portrait; margin: 0; }`, `210mm × 297mm`) with inline SVG Code 128 Barcode + inline SVG QR Code, image-load guard, and `window.print()`. Zero permanent PDFs stored.
- **Hybrid Private Storage:**
  - **VPS Private Disk (`al_doha_storage/vps_local/` in dev, `/var/lib/aldoha/storage/` in prod):** Compressed Passenger Photos (JPEG q88–90, max `600×720 px`), SLK20R Fingerprints (grayscale PNG capped `<= 55 KB`, zero biometric templates), and Chest X-Rays (grayscale JPEG q88, max `1600×1600 px`). Branding assets live in `vps_local/branding/` (developer-managed, never deleted).
  - **Cloudflare R2 (Private Bucket, `al_doha_storage/r2_local/` in dev):** Isolated Saudi Final live photos (color JPEG q92–94, max `1200×1600 px`, rolling **3-month calendar purge** deleting both DB row and image) + encrypted backups.
- **Windows Bridge (`apps/windows-bridge`):** C# / .NET 8 (`win-x64`) Windows Service + SQLite local outbox + `SixLabors.ImageSharp` + official `libzkfpcsharp.dll` (`5.3.0.33`, image-only capture) + strict Photo/X-Ray folder watcher controls.

---

## 3. Finalized Application Modules & Rules

1. **Strict 3 Roles:** `IT_EXECUTIVE` (`IT Executive`), `MANAGEMENT` (`Management`), `SUPER_ADMIN` (`Super Admin`).
2. **Dashboard:** 5 non-financial KPIs (Asia/Dhaka TZ), System Health (`AL Doha Windows Service` + `Database Connection` only), and **Live Fingerprint Capture Station** (manual `REG. NO` lookup → SLK20R preview → `Save` / `Recapture` / `Cancel`, fixed `<= 55 KB` PNG).
3. **Report Module:**
   - Responsive 6-column table (`ID` [manual `REG. NO` only], `Name`, `Passport`, `Report Date`, `Status` [`Pending` / `Delivered`], `Action` [`Edit` + `Print` format dropdown defaulting to `Online`]) + single-line filters (`Search`, `Status`, `Date`).
   - All 56 legacy fields preserved (no `Medical Type` / `Reference` / `Save as Draft`), single right-aligned `Save` button submitting on `Enter`. Attachment badges show `Done` / `Not Available` with `Change` option on Edit.
   - `Print` opens Blank-A4 preview in a new tab with **`Cancel` (left)** and **`Print` (right)**. Opening stays `Pending`; clicking **`Print`** records the print event and marks **`Delivered`**.
   - Unified letterhead: **House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213**.
4. **Saudi Final (100% Isolated):** Detached DB table (`saudi_final_records`, zero Patient/Reference FKs). `Name` / `Passport` / `View / Retake` / `Send` list + `Send All` by date (**mobile-only WhatsApp Web Share API**). Big **`Take Photo`** button → `/saudi-final/capture` centered camera box with **Framing Grid On/Off**, `Retake`, and `Save`. Rolling **3-month calendar deletion** removes both DB rows and R2 images once Month 4 finishes.
5. **Accounts (Simple 4-Tab):** `Overview`, `Add Accounts`, `Cash Collection`, `Expenses` with auto Asia/Dhaka date, cash-only via Reference, zero Daily Closing, strict positive-number validation, and full **Edit & Delete** with live recalculation across 3 lean tables (`financial_charges`, `financial_payments`, `expenses`).
6. **HR & Staff:** Color-accented employee cards showing Name, Role, Monthly Salary, Today `Present / Absent` + **Monthly Total Salary**. Clicking a card shows `This Month` / `Overall` attendance `%`, completed-month **`Give Salary`** (zero bonus, deducts open advances FIFO), and **`Give Advance`** + edit/delete history. **Two-way live sync** with Accounts Expenses. Adding/removing employees and changing salaries is **Super Admin-only** (`/admin-control/hr`).
7. **Profile:** Account details + personal **My Reports Created** (`Today`, `This Month`, `Total` in Dhaka TZ) + password reset request.
8. **Admin Control (Super Admin-only):** System Health/Security, Active Sessions, Users & Resets, Countries/Agencies/References/Medical Types & Prices, HR Staff & Salaries, Bridge & Sync, Storage & Backups, Application Errors, Audit Logs. **Zero** Clinic Info, Letterhead/Sign/Seal pad, or QR URL editing inside the app (developer-locked).
9. **Security & Repo Hygiene:** Argon2id, CSRF, rate-limiting/lockout, append-only `audit_logs`, no Base64 images in DB, no biometric templates, no public file URLs. Never commit `origial_format/`, `al_doha_storage/`, `.env`, or `users.txt`.

# Document 8 — Security, Audit & Disaster Recovery Plan

---

## 1. Access Security & Authentication

- **Password Hashing:** `Argon2id` (`memoryCost: 65536` / 64 MB, `timeCost: 3`, `parallelism: 1`).
- **Super Admin Protection (D-12):** Strong password-only login (no MFA/TOTP per client decision), requiring minimum 14+ character complexity, strict rate limiting (e.g., 5 failed attempts → progressive cooldown/lockout), login alert audit entry, and IP/User-Agent session tracking.
- **Sessions:** Server-backed `sessions` table with HttpOnly, Secure, `SameSite=Lax` cookies; idle expiry (30 min) + absolute expiry (10 hours). Disabling a user immediately revokes all active sessions.
- **Backend RBAC:** Express middleware validates session + role permissions on every route (never trust client role claims).
- **Web App Hardening:** Helmet security headers, strict Content Security Policy (CSP), CSRF double-submit/SameSite token protection, Zod schema validation on every payload, parameterized Prisma queries (zero raw SQL string concatenation).

---

## 2. File, Biometric & Log Protection

- **VPS Private Disk (`/var/lib/aldoha/storage/`):** Outside Caddy web root (`chmod 750`), opaque UUID directory/file names (zero passenger names or passport numbers in paths), served strictly via authenticated RBAC-checked Express streaming.
- **Upload Magic-Byte Validation:** Reject any file whose binary signature does not match valid JPEG/PNG/BMP/WEBP/TIFF/PDF regardless of extension; enforce strict byte-size caps; strip EXIF metadata via `sharp`.
- **Biometric Minimization:** ZKTeco SLK20R captures PNG image only (`ZKFPM_AcquireFingerprintImage`); **zero** biometric matching templates are extracted or stored.
- **Audit Logs vs. Error Logs:**
  - `audit_logs` is append-only (DB user granted `INSERT, SELECT` only — cannot `UPDATE` or `DELETE` audit rows) covering all 13 event categories: logins, user changes, patient/case edits, attachment uploads/verifications/replacements, prints, deliveries, financial charges/payments/expenses/closings/reversals, payroll approvals, attendance corrections, Saudi Final purges, and system settings.
  - `application_errors` & console logs apply a redaction filter stripping `password`, `passport_no`, `token`, `cookie`, and `full_name` so zero PII appears in debug logs.
- **Development Environment Rule:** `E:\Projects\al_doha_medical\origial_format\` **MUST be listed in `.gitignore`** and never committed to Git or seeded into dev/test databases. Use synthetic dummy data only in dev/tests.

---

## 3. Backup, Recovery & Monitoring (25 GB NVMe + Cloudflare R2)

| Asset | Backup Method & Frequency | Destination | Retention |
| :--- | :--- | :--- | :--- |
| **PostgreSQL 16 Database** | Nightly `02:00 AM` `pg_dump --format=custom` compressed & AES-256 encrypted (`age` / `openssl`) | Private **Cloudflare R2 Backup Bucket** | 14 daily + 8 weekly + 12 monthly |
| **VPS Private Media** (`/var/lib/aldoha/storage/`) | Nightly `rclone` incremental encrypted sync (`02:15 AM`) | Private **Cloudflare R2 Backup Bucket** | Mirrored + R2 bucket versioning |
| **Saudi Final Live Photos** | Already stored on **Cloudflare R2** (auto-purged at 60 days per D-11) | Cloudflare R2 (`saudi-final` bucket) | Rolling 60 days (metadata kept forever in DB) |

- **Monitoring:** Nightly cron writes status to `backup_runs`; Super Admin System Health Dashboard displays NVMe Disk %, RAM %, Bridge heartbeats, and raises a **red alert** if > 26 hours since last successful backup or if NVMe disk exceeds 80%.
- **Verified Restore Drill:** Test full DB + `/var/lib/aldoha/storage/` restore into a clean test server before production Go-Live and quarterly thereafter (RPO <= 24h, RTO <= 2h).

---

## 4. Incident Handling Runbook

1. **Terminated / Compromised Staff Account:** Super Admin disables user → all `sessions` rows immediately invalidated → inspect `audit_logs` for `actor_user_id`.
2. **Stolen Reception / IT PC:** Super Admin revokes the workstation's `bridge_installations` record → Bridge Device API Token fails immediately; DPAPI prevents copying token to another PC; `Temp\` has already wiped synced captures.
3. **VPS Disk Crash / Corruption:** Provision fresh Ubuntu 24.04 VPS → restore latest encrypted `pg_dump` + `rclone` media archive from Cloudflare R2 Backup Bucket → redeploy `api` and static `web/dist`.

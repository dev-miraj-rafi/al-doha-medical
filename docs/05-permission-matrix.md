# Document 5 — Role-by-Role Permission Matrix

**Enforcement Rule:** Every permission below is enforced on the **Node.js/Express backend API** via RBAC middleware before executing business logic. Frontend menu hiding is UX only.

*Legend:* `V` = View · `C` = Create · `E` = Edit · `Ver` = Verify (`Uploaded → Verified/Rejected`) · `P` = Print · `D` = Confirm Delivery · `App` = Approve / Close · `Rev` = Reverse / Reopen · `Arc` = Archive / Cancel · `Cfg` = Configure · `—` = **Forbidden (HTTP 403)**

| Module / Action | Reception Operator | IT Operator | Management | Super Admin |
| :--- | :---: | :---: | :---: | :---: |
| **Operational Dashboard (Non-Financial KPIs)** | V | V | V | V |
| **System Health, Backup & Application Errors** | Bridge Status Only | Bridge Status Only | V (Ops Health) | V + Cfg |
| **Patient Identity & Registration (56-Field Form)** | V, C, E | V, C, E | V, C, E | V, C, E |
| **Medical Cases & Main Report List (14 Columns)** | V, C, E | V, E | V, C, E, Arc | V, C, E, Arc |
| **Photo Management (Folder Sync + Web Upload)** | V (Status), C | V, C, E, Ver | V, C, E, Ver | V, C, E, Ver |
| **Fingerprint Management (SLK20R via Bridge)** | V, C (Capture) | V, C, Ver | V, C, Ver | V, C, Ver |
| **X-Ray Management (Folder Sync + Web Upload)** | V (Status Only) | V, C, E, Ver | V, C, E, Ver | V, C, E, Ver |
| **Print: Online (QR), Pre-Test, Single Test** | P (if authorized) | P | P | P |
| **Print: Online (with Authorized Sign & Seal)** | — | P (if authorized) | P | P |
| **Print: Standalone Money Receipt (D-07)** | P | P | P | P |
| **Report Delivery Confirmation** | D | D | D | D |
| **Saudi Final Live Webcam Capture** | C (if authorized) | C (if authorized) | V, C, E | V, C, E |
| **Saudi Final List & Batch ZIP Export** | — | — | V, Export | V, Export, Cfg |
| **Accounts: Evening Daily Count & Self-Test (D-08)** | — | — | V, C, E | V, C, E |
| **Accounts: Reference Management & Dues** | — | — | V, C, E | V, C, E |
| **Accounts: Cash Collection & Expenses** | — | — | V, C, E | V, C, E |
| **Accounts: Daily Closing (`Draft → Reviewed → Closed`)** | — | — | V, C, App | V, C, App |
| **Accounts: Reversals & Reopen Closed Day** | — | — | Rev (Audited) | Rev (Exceptional) |
| **HR: Employees, Salary Advances & Payroll** | — | — | V, C, E, App | V, C, E, App |
| **HR: Attendance (Present/Absent) & Corrections** | — | — | V, E (Reason) | V, E (Reason) |
| **Master Data: Countries & Agencies** | V | V | V | V, C, E, Cfg |
| **Master Data: Medical Types & Service Prices** | V (Name Only) | V (Name Only) | V | V, C, E, Cfg |
| **Master Data: Salary Structures & System Settings** | — | — | V (Salary) | V, C, E, Cfg |
| **User Accounts, Roles, Enable/Disable, Password Resets** | Own Profile + Reset Req | Own Profile + Reset Req | Own Profile + Reset Req | Full Control |
| **Profile & Settings (3 Daylight Medical Themes + Password Reset Request)** | Own Only | Own Only | Own Only | Own Only |
| **Admin Control Console (Separate Cyber/SOC Menu: Security, Sessions, Errors, Config, Backups)** | — | — | — | Full Control |
| **Audit Logs & Security Events** | — | — | V (Ops Scope) | Full V (Read-Only) |
| **Permanent Hard Delete of Records** | — | — | — | — *(Prohibited)* |

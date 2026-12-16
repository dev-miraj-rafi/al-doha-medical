# Document 6 — Windows Bridge Technical Plan (`AL Doha Bridge`)

**Target OS:** Windows 11 (x64)  
**Runtime:** C# / .NET 8 (`win-x64`) Windows Service + lightweight Tray Companion  
**Deployment Scope:** Installed **only** on PCs requiring local hardware or folder sync (Reception PC, IT PC, Attendance PC).

---

## 1. Verified Hardware & SDK Findings (`ZKFinger Standard SDK 5.3.0.33`)

Inspected directly at `E:\ZKFingerSDK_Windows_Standard\ZKFinger Standard SDK 5.3.0.33`:
- **Official .NET 64-bit Wrapper:** `C#\lib\x64\libzkfpcsharp.dll` (P/Invoke wrapper around native driver DLLs installed by `setup.exe`).
- **Zero-Template Image Capture API:** Verified in `c\libs\include\libzkfp.h`:
  - `ZKFPM_AcquireFingerprintImage(HANDLE hDevice, unsigned char* fpImage, unsigned int cbFPImage)` — captures the raw 8-bit grayscale fingerprint image **only**, without extracting or persisting biometric matching templates (satisfies Part 4.5 privacy minimization).
  - `ZKFPM_GetCaptureParamsEx(HANDLE hDevice, int* width, int* height, int* dpi)` — dynamically reads sensor dimensions (typically `300×400 px` at 500 DPI on SLK20R).
- **Encoding Pipeline:** Raw 8-bit grayscale buffer → gentle contrast normalization → **lossless 8-bit grayscale PNG** (`SixLabors.ImageSharp`, compression level 9, ~35–65 KB) → SHA-256 hash. Never compress fingerprints with lossy JPEG.

---

## 2. Internal Component Architecture

| Component | Responsibility |
| :--- | :--- |
| **1. `ALDoha.Bridge.Service`** | `BackgroundService` Windows Service hosting SQLite outbox, upload worker, watched folders, attendance scheduler, and local loopback listener. |
| **2. `ALDoha.Bridge.Tray`** | System tray indicator (Green/Amber/Red status, pending queue count, failed folder alerts, manual "Retry Sync" trigger). |
| **3. Fingerprint Adapter** | Wraps `libzkfpcsharp.dll` (`Init → OpenDevice → AcquireFingerprintImage → CloseDevice → Terminate`), handles USB unplug/replug recovery and single-flight capture locking. |
| **4. Attendance Adapter (`IAttendanceAdapter`)** | Pluggable interface synced on schedule; exact ZKTeco Pull (TCP 4370) or ADMS Push implementation plugged in during Phase 7B once the clinic machine model sticker is confirmed (**D-09**). |
| **5. Admin-Configured Watched Folder Intake** | Uses `FileSystemWatcher` + periodic sweep **only** on the admin-configured Photo and X-Ray folder paths (never scans arbitrary PC directories). |
| **6. Pre-Upload Image Compressor** | Validates magic bytes and resizes/compresses valid images **on the PC before uploading** using `SixLabors.ImageSharp` (cuts upload size ~50× and keeps 1-core VPS CPU idle). |
| **7. SQLite Local Outbox (`bridge.db`)** | Persists pending operations safely during internet dropouts with exponential retry (`5s → 15s → 60s → 5m`). |
| **8. Duplicate Prevention Engine** | Generates UUIDv7 `operation_id` + `SHA-256` per capture/file; skips unchanged re-saves and sends `Idempotency-Key` on every upload. |
| **9. Health & Version Telemetry** | Sends 60s HTTPS heartbeat (`bridge_version`, `slk20r_connected`, `attendance_connected`, `pending_count`, `last_error`) to Super Admin Health Dashboard. |

---

## 3. Admin-Configured Watched Folders (Photoshop → Bridge → VPS Flow)

Staff scan photos or X-rays, edit them in Photoshop, and save directly by Medical ID (e.g., `F-26-2135.jpg`, `BR-26-530.png`) into the admin-configured Photo or X-Ray folder.

### Internal Bridge Staging Directory (`C:\ProgramData\ALDoha\Bridge\`)
```text
C:\ProgramData\ALDoha\Bridge\
├── bridge.db                  ← SQLite queue, file hash history & device settings
├── Outbox\                    ← Compressed images awaiting server confirmation
├── Failed\
│   ├── InvalidFormat\         ← Non-images (.psd, .pdf in photo folder, .docx, corrupt)
│   └── Unmatched\             ← Filenames whose Reg. No. didn't match DB within 24h
├── Temp\                      ← Ephemeral SLK20R buffers (deleted after sync)
└── Logs\                      ← Rolling local diagnostic logs (zero patient PII)
```
*(The admin-configured Photo & X-Ray folders themselves remain clean workspace folders mapped in `bridge.db`.)*

### Image Format, Quality Targets & Edge-Case Rules

| Media Type | Target Format & Quality | Max Dimensions | Expected Size |
| :--- | :--- | :---: | :---: |
| **Passenger Photo** | **JPEG** (sRGB, 4:4:4 chroma, Quality 88–90) | `600 × 720 px` | ~50–90 KB |
| **Fingerprint (SLK20R)** | **PNG** (Lossless 8-bit grayscale, Level 9) | Native (~`300 × 400 px`) | ~35–65 KB |
| **Chest X-Ray** | **JPEG** (Grayscale, Quality 88) | `1600 × 1600 px` | ~150–280 KB |

**Edge-Case Handling in Watched Folders:**
1. **Photoshop Save Debounce:** Waits up to 1.5s + verifies exclusive read lock so half-written Photoshop saves are never read prematurely.
2. **Other Valid Image Formats (`.png`, `.bmp`, `.webp`, `.tif`/`.tiff`):** Verified via file **magic bytes** → automatically converted & compressed to the target Photo JPEG / X-Ray JPEG format before upload.
3. **Wrong / Unsupported Format (`.psd`, `.docx`, `.txt`, `.exe`, 0-byte corrupt):** **Blocked locally (never uploaded)** → moved to `Failed\InvalidFormat\` + Tray & Web alert naming the rejected file.
4. **Medical ID Extraction & Unmatched IDs:** Filename stem is normalized (`f-26-2135 .JPG` → `F-26-2135`). If `REG. NO` is not yet saved in PostgreSQL (e.g., scanned before Reception finished typing), Bridge holds it in Outbox and retries every 2 minutes; if still unmatched after 24 hours, moves to `Failed\Unmatched\` with clear Tray alert.
5. **Overwrite of Existing File (`F-26-2135.jpg`):**
   - If SHA-256 matches the previously synced hash → ignored (no duplicate upload).
   - If SHA-256 changed → compressed & uploaded with a new `operation_id` → VPS creates `version_no = N+1` and makes it active while preserving `v1..vN` for historical snapshot reprints.

---

## 4. Security Architecture

- **Loopback-Only Local Listener:** Binds strictly to `127.0.0.1:47821` (never `0.0.0.0` / LAN). Strict CORS allow-lists ONLY the production clinic web origin.
- **Signed Capture Tickets:** Web app requests a short-lived (60s) HMAC-signed `capture_ticket` (`case_id`, `reg_no`, `user_id`, `installation_id`) from the VPS before invoking `/capture` on `127.0.0.1:47821`.
- **DPAPI Credential Protection:** The Bridge's outbound Device API Token is encrypted on disk using Windows DPAPI (`ProtectedData.Protect`, `LocalMachine` scope) — never stored in plaintext config files.

---

## 5. Mandatory Windows 11 Hardware Test Checklist (Phase 0)

Must be verified on **your home SLK20R** and **clinic Windows 11 Reception PC** before production Bridge coding:
1. Install `ZKFinger Standard SDK 5.3.0.33\setup.exe` on Windows 11 x64 and verify driver loads cleanly with **Core Isolation / Memory Integrity (HVCI)** enabled.
2. Confirm whether `x64\libzkfpcsharp.dll` + `ZKFPM_AcquireFingerprintImage` succeeds inside **Session 0 (Windows Service)**; if USB HID/driver requires an interactive desktop session, host the SLK20R capture module inside the logged-in `ALDoha.Bridge.Tray` process communicating via named pipe with `ALDoha.Bridge.Service`.
3. Inspect captured PNG ridge contrast, DPI, and crispness inside the `86×84` box on a printed Blank-A4 Online Report.
4. Verify USB unplug/replug recovery and Windows USB Selective Suspend behavior.
5. Force internet disconnect mid-upload → verify SQLite Outbox persistence, zero duplicates on reconnect, and clean `Temp\` removal after checksum confirmation.

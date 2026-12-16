# Document 7 — Print Template Strategy (All 5 Blank-A4 Formats)

**Paper & Engine:** All 5 formats print on **Blank A4 Portrait** (`210mm × 297mm`) using a **Locked HTML/CSS Print View** (`@page { size: A4 portrait; margin: 0; }`) rendered by the clinic browser (`window.print()`) directly from immutable server snapshots — **0 MB VPS RAM, zero permanent PDF files stored**.

---

## 1. Exact Specification of the 5 Approved Formats (Audited from `origial_format/`)

| Attribute | 1. Online Report (QR) (`view_stud`) | 2. Online w/ Sign (`view_stud1`) | 3. Pre-Test (`view_stud_pretest`) | 4. Single Test (`view_stud_prescription`) | 5. Money Receipt (`view_stud_invoice`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Paper Size** | Blank A4 | Blank A4 | Blank A4 | Blank A4 | Blank A4 |
| **Letterhead (D-01)** | **Unified House-82 Address** (`726×142` banner) | **Unified House-82 Address** (`726×142` banner) | **Unified House-82 Address** (`726×142` banner) | **Unified House-82 Address** (`726×142` banner) | **Unified House-82 Address** (`600×100` banner) |
| **Title Box** | `MEDICAL REPORT` (`16px`) | `MEDICAL REPORT` (`16px`) | `MEDICAL EXAMINATION REPORT` (`18px` bold) + Boxed `COUNTRY` (`18px`) | `MEDICAL CHECK-UP REPORT` (`18px` bold) | `Money Receipt` (`18px` bold) |
| **Body Font** | Helvetica/Arial `9–10px` | Helvetica/Arial `9–10px` | Verdana `12px` | Verdana `12px` | Verdana `12px` |
| **Auto 1D Barcode** | Code 128 (`200×20` SVG) under `REG. NO.` | Code 128 (`200×20` SVG) under `REG. NO.` | None | None | None |
| **Auto QR Code** | QR (`90×90` SVG) top-right | QR (`90×90` SVG) top-right | None | None | None |
| **Passenger Photo** | `120×140` right of bio grid | `100×120` right of bio grid | `120×140` bordered left of bio grid | None | `100×116` bordered right inside `2px` box |
| **Fingerprint PNG** | `86×84` centered inside bio grid | `86×84` centered inside bio grid | None | None | None |
| **Chest X-Ray** | `110×100` bottom-right | `110×100` bottom-right | None | None | None |
| **`LEPROSY` Row (D-03)** | **Absent** | **Present** (below Cannabinoids) | None | None | None |
| **Signature & Seal** | Dotted line + `Doctor's Signature` | `doctorsign.png` (`190×80`) + `officeseal.png` (`100×70`) | Underlined `Doctor's Signature` | Underlined `Doctor's Signature` | Underlined `Authorized Signature` |
| **Clinical Units (D-03)** | Hb `gm/dl`, Creatinine `mg/dl` | Hb `gm/dl`, Creatinine `mg/dl` | Hb `mg/dl` | N/A | N/A |
| **Hardcoded Exam & Name Fix (D-02)** | Hardcoded physical exam rows kept verbatim; certification prints real **Passenger Full Name** (not literal `"Name"`) | Hardcoded physical exam rows kept verbatim; certification prints real **Passenger Full Name** | Hardcoded physical exam rows (`Heart NAD`, `Liver NORMAL`, etc.) kept verbatim; Boxed `STATUS` (`FIT`) | Certified narrative + `SL. NO. / Test Name / Result` table + `Comments:` + 4-line `Medicines:` | Standalone receipt fields (`Amount /=`, `In Word`, `Agency`, `DOB`, `Sex`) — decoupled from Accounts (D-07) |

### Spelling Corrections Applied (D-03 — Only Typos Fixed, Layout/Wording Preserved)
- `Marrital Status` → `Marital Status`
- `Psycriatric` → `Psychiatric`
- `company many need partaining` → `company may need pertaining`
- `per-tinent` → `pertinent`
- `S.BILLIRUBIN` / `S. Billirubin` → `S. BILIRUBIN` / `S. Bilirubin`
- `VARICOSEVEINS` → `VARICOSE VEINS`
- `Fot the above mentioned tests` → `For the above mentioned tests`

---

## 2. Unified Snapshot Data Contract (`IssuedReportSnapshotV1`)

All 5 templates read from one centralized case record and lock an immutable `JSONB` snapshot on issuance:
```json
{
  "schema_version": 1,
  "branding": {
    "letterhead_key": "branding/house82_letterhead_v1.png",
    "doctor_sign_key": "branding/doctorsign_v1.png",
    "office_seal_key": "branding/officeseal_v1.png"
  },
  "case": {
    "reg_no": "F-26-2091",
    "reg_date": "28.11.2026",
    "expiry_date": "27.02.2027",
    "country": "MALAYSIA",
    "company": "",
    "agency": "",
    "medical_status": "FIT",
    "remarks": "FIT FOR WORK",
    "receipt": { "amount": "", "paid": "", "in_word": "" }
  },
  "patient": {
    "full_name": "PASSENGER NAME",
    "father_name": "FATHER NAME",
    "mother_name": "MOTHER NAME",
    "passport_no": "A00000000",
    "dob": "20.01.2006",
    "age_years": 20,
    "gender": "MALE",
    "marital_status": "UNMARRIED",
    "religion": "ISLAM",
    "nationality": "BANGLADESHI",
    "issue_date": "05.07.2026",
    "issue_place": "DHAKA"
  },
  "vitals_and_lab": {
    "height_cm": "165", "weight_kg": "44", "bp": "115/75", "pulse_bpm": "77",
    "chest_xray": "NORMAL", "sugar": "NIL", "albumin": "NIL",
    "malaria": "NEGATIVE", "microfilaria": "NEGATIVE", "blood_group": "\"B\" (+VE)",
    "haemoglobin": "13.4", "rbs": "6.7", "s_bilirubin": "0.66",
    "sgpt": "35", "sgot": "30", "creatinine": "0.80",
    "hiv": "NEGATIVE", "hbsag": "NEGATIVE", "anti_hcv": "NEGATIVE",
    "vdrl": "NON-REACTIVE", "tpha": "NEGATIVE", "pregnancy": "NOT APPLICABLE",
    "opiates": "NEGATIVE", "amphetamine": "NEGATIVE", "cannabinoids": "NEGATIVE",
    "leprosy": "Not Applicable"
  },
  "single_test": {
    "test_name": "", "result": "", "comments": "", "medicines": ["", "", "", ""]
  },
  "media_versions": {
    "photo_version_id": "<uuid-or-null>",
    "fingerprint_version_id": "<uuid-or-null>",
    "xray_version_id": "<uuid-or-null>"
  },
  "verification": {
    "token": "<256-bit-random-base64url>",
    "qr_url": "https://<PUBLIC_VERIFY_BASE_URL>/verify/<token>"
  }
}
```

---

## 3. Authenticated Media Streaming, Image-Load Guard & Historical Reproduction

1. **How Images Render on A4 Print Without Public URLs:**
   - The Print View loads each locked `attachment_version_id` via `GET /api/attachments/versions/:versionId/content` (authenticated by staff HttpOnly cookie + RBAC check, streamed directly from `/var/lib/aldoha/storage/` in <2ms with `Cache-Control: private, no-store`).
   - 1D Barcode (Code 128 from `reg_no`) and QR Code (`qr_url`) render as **inline SVGs** (`bwip-js` / `qrcode`) — razor sharp at any printer DPI.
   - **Image-Load Guard:** The Print button/auto-print waits until `Promise.all(imgs.map(img => img.decode()))` resolves so a slow connection never prints a blank photo/fingerprint box.
   - **Zero Permanent PDFs & Exact Historical Reprints:** Because `attachment_versions` and `report_templates` are immutable and append-only (overwrites create `vN+1`, never mutating `vN`), reprinting a 2-year-old snapshot loads the exact historical JSON, template version, letterhead, signature, and image versions — reproducing the report bit-for-bit without storing PDF files.
   - Every print/reprint logs to `print_events`.

---

## 4. QR Verification & Future Public Website API Contract

- **QR Content:** `https://<PUBLIC_VERIFY_BASE_URL>/verify/<256-bit-token>` (`PUBLIC_VERIFY_BASE_URL` configurable in Super Admin Settings once domain is purchased).
- **Public Verification API (`GET /api/public/verify/:token`):**
  - Rate-limited by IP.
  - Returns **only** minimal verification status: `status` (`VALID`/`EXPIRED`/`REVOKED`/`NOT_FOUND`), `reg_no`, `patient_name`, `passport_no`, `destination_country`, `medical_status`, `reg_date`, `expiry_date`, `center_name`.
  - **Never** returns internal database IDs, photo/fingerprint/X-ray URLs, phone numbers, or financial data, and **never** allows searching all reports by name/passport alone.

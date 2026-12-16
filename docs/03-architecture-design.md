# Document 3 — Architecture Design

**Target Hosting:** Spaceship Standard VPS (**1 vCPU Core, 2 GB RAM, 25 GB NVMe SSD, 1 TB Bandwidth**)  
**Design Goal:** Zero RAM/CPU bloat, true ACID data integrity, ultra-fast clinic UX, and clean modular boundaries.

---

## 1. Architecture Option Comparison

| Criterion | Option A: **Native Modular Monolith + Static Vite + Hybrid VPS/R2** *(Selected)* | Option B: Docker + NestJS + Server Chromium PDF | Option C: Microservices (Multi-Container) |
| :--- | :--- | :--- | :--- |
| **VPS RAM Usage** | **~650–850 MB / 2,048 MB (~40%)** | ~1,400–1,900 MB (OOM risk on concurrent print!) | > 3,000 MB (impossible on 2 GB VPS) |
| **VPS NVMe Usage** | **~8 GB OS/DB + ~3.4 GB/yr compressed media** | ~14+ GB with Docker layers + Chromium | > 25 GB |
| **CPU Pressure (1 vCPU)** | **Very Low** (Bridge compresses on PC; clinic browser renders A4 print) | **High** (Chromium spikes CPU to 100% per print) | Very High |
| **ACID & Ledger Safety** | **100% PostgreSQL ACID transactions** | Good | Complex distributed transactions |
| **Maintainability** | **Highest** (clean TypeScript modules, zero Docker/DevOps overhead) | Medium | Poor for single-clinic team |

---

## 2. Recommended System Topology

```mermaid
flowchart TB
    subgraph Clinic["AL Doha Clinic Workstations (Windows 11)"]
        BR["Staff Browser (Chrome/Edge)\nStatic React App + Locked A4 Print View"]
        CAM["USB Webcam\n(Saudi Final getUserMedia)"]
        BRIDGE["AL Doha Windows Bridge\n(.NET 8 Windows Service + Tray + SQLite Outbox)"]
        SLK["ZKTeco SLK20R\n(USB Fingerprint via libzkfpcsharp.dll)"]
        ATT["ZKTeco Attendance Device\n(Pluggable IAttendanceAdapter)"]
        F1["Admin Photo Watched Folder\n(Photoshop -> <REG_NO>.jpg)"]
        F2["Admin X-Ray Watched Folder\n(Photoshop -> <REG_NO>.jpg)"]
    end

    subgraph VPS["Spaceship Standard VPS (1 vCPU / 2 GB RAM / 25 GB NVMe / Ubuntu 24.04)"]
        CADDY["Caddy Web Server (~25 MB)\nAuto HTTPS + Static dist/ + /api Proxy"]
        API["Node.js + Express + TS API (~90 MB)\nModular Monolith + Prisma ORM (~60 MB)"]
        PG[("PostgreSQL 16 (~350 MB)\nACID DB + Ledger + Snapshots + Audit")]
        VDISK[("Private VPS Disk\n/var/lib/aldoha/storage/\n(Photo, Fingerprint PNG, X-Ray)")]
    end

    subgraph R2["Cloudflare R2 (Private Buckets)"]
        R2SF[("Saudi Final Bucket\nHigh-Res JPEG, 60-Day Purge")]
        R2BK[("Encrypted Backup Bucket\nNightly pg_dump + VPS Storage Sync")]
    end

    subgraph Future["Future Phase"]
        PUB["Public QR Verification Website\n(GET /api/public/verify/:token)"]
    end

    CAM --> BR
    BR -->|"HTTPS"| CADDY
    BR <-->|"127.0.0.1:47821\nSigned Capture Ticket"| BRIDGE
    SLK --> BRIDGE
    ATT --> BRIDGE
    F1 --> BRIDGE
    F2 --> BRIDGE
    BRIDGE -->|"Pre-Compressed Outbound HTTPS\n(Idempotent operation_id + SHA-256)"| CADDY

    CADDY --> API
    API --> PG
    API --> VDISK
    API -->|"S3 SDK"| R2SF
    VPS -.->|"Nightly Encrypted Cron"| R2BK
    PUB -.->|"HTTPS"| CADDY
```

---

## 3. Exact VPS Resource Budget (1 vCPU / 2 GB RAM / 25 GB NVMe)

| Layer | Technology Choice | RAM Footprint | Why Safe on 2 GB / 1 vCPU |
| :--- | :--- | :---: | :--- |
| **OS + Safety Swap** | Ubuntu 24.04 LTS + **2 GB NVMe Swapfile** | ~220 MB | Swap cushions unexpected traffic bursts cleanly. |
| **Web Server & TLS** | **Caddy** (`systemd`) | ~25 MB | Zero-config Let's Encrypt HTTPS + Gzip/Zstd + serves static React `dist/`. |
| **Frontend** | **React + TypeScript + Tailwind CSS + shadcn/ui + Vite** | **0 MB** | Built into static HTML/JS/CSS **on dev PC / CI** (never build Vite on the 2 GB VPS!). |
| **Backend API** | **Node.js 22 LTS + Express + TypeScript + Zod + Prisma** | ~130–160 MB | Clean module folders (`auth`, `users`, `master-data`, `patients`, `cases`, `attachments`, `printing`, `accounts`, `hr`, `saudi-final`, `bridge`, `audit`, `public-verify`). Upload concurrency capped at 2 so `sharp` never spikes RAM. |
| **Database** | **PostgreSQL 16** | ~300–400 MB | Tuned config: `shared_buffers = 384MB`, `effective_cache_size = 1GB`, `work_mem = 4MB`, `max_connections = 50`. |
| **Print Engine** | **Locked Blank-A4 HTML/CSS Print View** (`window.print()`) | **0 MB on VPS** | Eliminates 500 MB Playwright/Chromium RAM killer! Inline SVG Barcode (`bwip-js`) + QR (`qrcode`) + image-load guard. |
| **Private Media Storage** | **Hybrid:** VPS Disk (`/var/lib/aldoha/storage`) + Cloudflare R2 | ~3.4 GB/year | Photo (~70 KB) + Fingerprint PNG (~50 KB) + X-Ray (~200 KB) ≈ 340 KB/case → ~10,000 cases/yr = 3.4 GB (4+ yrs fit in ~15 GB free NVMe). Saudi Final (60-day churn) + backups stay on R2 free tier (10 GB). |
| **TOTAL STEADY STATE** | | **~675–805 MB** | **~1.2 GB RAM headroom left free!** |

---

## 4. Backend Modular Monolith Folder Structure

```text
al_doha_medical/
├── GEMINI.md
├── docs/                            # Master Blueprint Docs 01-10
├── origial_format/                  # Read-only legacy files (.gitignore'd!)
├── packages/
│   └── shared/                      # Shared Zod schemas, enums, 56-field DTOs, age/expiry helpers
├── apps/
│   ├── web/                         # React + Vite + Tailwind + shadcn/ui
│   ├── api/                         # Express + TypeScript + Prisma modular monolith
│   │   └── src/modules/
│   │       ├── auth/
│   │       ├── users/
│   │       ├── master-data/
│   │       ├── patients/
│   │       ├── cases/
│   │       ├── attachments/
│   │       ├── printing/
│   │       ├── accounts/
│   │       ├── hr-payroll/
│   │       ├── saudi-final/
│   │       ├── bridge-sync/
│   │       ├── audit/
│   │       └── public-verify/
│   └── windows-bridge/              # C# .NET 8 (win-x64) Service + Tray + Inno Setup
```

---

## 5. Hybrid Storage Design Rationale

1. **Why Photo, Fingerprint & X-Ray live on VPS Private Disk (`/var/lib/aldoha/storage/`):**
   - Pre-compressed to high quality (**~340 KB total per full Online case**), fitting 4+ years of growth on 25 GB NVMe while giving **instant (<2ms) local streaming** when printing reports and zero external S3 latency.
   - Protected by nightly encrypted sync to Cloudflare R2 backup bucket.
2. **Why Saudi Final Live Photos live on Cloudflare R2:**
   - Saudi Final is a separate, high-churn temporary webcam photo module (Name + Passport + Photo, ~200–450 KB each, purged every 60 days). Keeping it on R2 prevents daily SSD write/delete churn on the VPS NVMe and easily stays within R2's 10 GB free tier.

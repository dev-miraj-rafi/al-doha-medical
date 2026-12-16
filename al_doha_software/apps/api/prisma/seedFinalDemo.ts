import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import argon2 from "argon2";
import sharp from "sharp";
import { PrismaClient, Prisma, RoleCode } from "@prisma/client";
import {
  calculateAgeAtRegDate,
  calculateExpiryDate,
  formatDateDDMMYYYY,
  generateUuidV7,
  normalizePassportNo,
  type IssuedReportSnapshotV1,
} from "@aldoha/shared";
import { env } from "../src/config/env.js";
import { processAttachmentBuffer, processSaudiFinalPhotoBuffer } from "../src/lib/imageProcessor.js";
import { LocalDiskStorageProvider } from "../src/lib/storage.js";
import { seedCoreData } from "./seed.js";

const prisma = new PrismaClient();
const storage = new LocalDiskStorageProvider(env.storageVpsLocalDir, env.storageR2LocalDir);

function toUtcDate(isoYmd: string): Date {
  return new Date(`${isoYmd}T00:00:00.000Z`);
}

function daysAgoIso(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function hashPass(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

async function nextSeqCode(seqName: string, prefix: string, pad: number): Promise<string> {
  const rows = await prisma.$queryRawUnsafe<Array<{ seq: bigint }>>(
    `SELECT nextval('${seqName}') AS seq`
  );
  const seqNum = Number(rows[0]!.seq);
  return `${prefix}-${String(seqNum).padStart(pad, "0")}`;
}

async function makeSyntheticPhoto(initials: string, bgHex: string, large = false): Promise<Buffer> {
  const w = large ? 900 : 480;
  const h = large ? 1200 : 600;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <rect width="${w}" height="${h}" fill="${bgHex}"/>
      <circle cx="${w / 2}" cy="${Math.round(h * 0.36)}" r="${Math.round(w * 0.18)}" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/>
      <path d="M ${Math.round(w * 0.18)} ${Math.round(h * 0.88)} C ${Math.round(w * 0.18)} ${Math.round(h * 0.6)}, ${Math.round(w * 0.82)} ${Math.round(h * 0.6)}, ${Math.round(w * 0.82)} ${Math.round(h * 0.88)} Z" fill="#94a3b8" stroke="#475569" stroke-width="4"/>
      <text x="${w / 2}" y="${Math.round(h * 0.94)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${Math.round(w * 0.08)}" font-weight="bold" fill="#334155">${initials}</text>
    </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

async function makeSyntheticFingerprint(): Promise<Buffer> {
  const rings = Array.from({ length: 11 }, (_, idx) => {
    const rx = 20 + idx * 9;
    const ry = 30 + idx * 12;
    return `<ellipse cx="150" cy="200" rx="${rx}" ry="${ry}" fill="none" stroke="#1e293b" stroke-width="2.2" stroke-dasharray="14 4"/>`;
  }).join("");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400">
      <rect width="300" height="400" fill="#f8fafc"/>
      ${rings}
      <text x="150" y="382" text-anchor="middle" font-family="monospace" font-size="11" fill="#64748b">SYNTHETIC SLK20R SAMPLE</text>
    </svg>`;
  return sharp(Buffer.from(svg)).grayscale().png({ compressionLevel: 9 }).toBuffer();
}

async function makeSyntheticXray(): Promise<Buffer> {
  const ribs = [0, 1, 2, 3, 4, 5]
    .map((i) => {
      const y = 210 + i * 48;
      return `
        <path d="M 390 ${y} Q 250 ${y + 18} 205 ${y + 52}" fill="none" stroke="#cbd5e1" stroke-width="11" stroke-linecap="round" opacity="0.65"/>
        <path d="M 410 ${y} Q 550 ${y + 18} 595 ${y + 52}" fill="none" stroke="#cbd5e1" stroke-width="11" stroke-linecap="round" opacity="0.65"/>`;
    })
    .join("");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
      <rect width="800" height="800" fill="#0f172a"/>
      <ellipse cx="400" cy="400" rx="230" ry="270" fill="#1e293b" stroke="#475569" stroke-width="4"/>
      <rect x="388" y="135" width="24" height="510" rx="8" fill="#94a3b8" opacity="0.7"/>
      ${ribs}
      <text x="400" y="755" text-anchor="middle" font-family="monospace" font-size="18" fill="#94a3b8">PA CHEST VIEW — SAMPLE</text>
    </svg>`;
  return sharp(Buffer.from(svg)).grayscale().jpeg({ quality: 88 }).toBuffer();
}

const PASSENGERS_25 = [
  { name: "MD. TANVIR HASAN", father: "MD. RAFIQUL ISLAM", mother: "AMENA BEGUM", dob: "1994-03-14", gender: "MALE", marital: "UNMARRIED", passport: "A08451201", issuePlace: "DHAKA", country: "SAUDI ARABIA", medType: "Online Medical", agencyIdx: 0, refIdx: 0, bg: '"B" (+VE)', regOffset: 0, attMode: "VERIFIED_DELIVERED", medicalStatus: "FIT", remarks: "FIT FOR EMPLOYMENT", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "MD. KAMRUL ISLAM", father: "MD. ABDUL HAMID", mother: "RAHELA KHATUN", dob: "1991-07-22", gender: "MALE", marital: "MARRIED", passport: "A08451202", issuePlace: "CUMILLA", country: "SAUDI ARABIA", medType: "Online Medical", agencyIdx: 1, refIdx: 1, bg: '"O" (+VE)', regOffset: 0, attMode: "VERIFIED_PRINTED", medicalStatus: "FIT", remarks: "FIT FOR WORK", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "FARHANA AKTER", father: "MD. SHAMSUL HAQUE", mother: "HASINA BEGUM", dob: "1997-11-05", gender: "FEMALE", marital: "UNMARRIED", passport: "EB0492801", issuePlace: "DHAKA", country: "MALAYSIA", medType: "Test Medical", agencyIdx: 2, refIdx: 2, bg: '"A" (+VE)', regOffset: 0, attMode: "READY", medicalStatus: "FIT", remarks: "FIT FOR WORK", amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
  { name: "MD. RAKIBUL ISLAM", father: "MD. NURUL ISLAM", mother: "SALMA BEGUM", dob: "1996-01-19", gender: "MALE", marital: "UNMARRIED", passport: "A08451203", issuePlace: "CHATTOGRAM", country: "QATAR", medType: "Advance Test", agencyIdx: 0, refIdx: 0, bg: '"B" (+VE)', regOffset: 0, attMode: "UPLOADED_PENDING", medicalStatus: "FIT", remarks: "FIT", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "SUMON AHMED", father: "LATE MONIR HOSSAIN", mother: "JAHANARA BEGUM", dob: "1989-08-30", gender: "MALE", marital: "MARRIED", passport: "A08451204", issuePlace: "SYLHET", country: "OMAN", medType: "Online Medical", agencyIdx: 3, refIdx: 3, bg: '"O" (+VE)', regOffset: 0, attMode: "MISSING_ALL", medicalStatus: "PENDING", remarks: "PENDING X-RAY & FINGERPRINT", amount: "800", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "MD. JAHIDUL HASAN", father: "MD. ABUL KASHEM", mother: "ROKEYA BEGUM", dob: "1995-04-11", gender: "MALE", marital: "UNMARRIED", passport: "A08451205", issuePlace: "BOGURA", country: "SAUDI ARABIA", medType: "Saudi Final", agencyIdx: 1, refIdx: 1, bg: '"AB" (+VE)', regOffset: 1, attMode: "VERIFIED_DELIVERED", medicalStatus: "FIT", remarks: "FIT FOR SAUDI ARABIA", amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
  { name: "NAZMUL HUDA", father: "MD. FAZLUR RAHMAN", mother: "MOMTAZ BEGUM", dob: "1992-09-25", gender: "MALE", marital: "MARRIED", passport: "EB0492802", issuePlace: "NOAKHALI", country: "U.A.E", medType: "Online Medical", agencyIdx: 2, refIdx: 2, bg: '"B" (+VE)', regOffset: 1, attMode: "VERIFIED_ISSUED", medicalStatus: "FIT", remarks: "FIT FOR WORK", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "SHARMIN SULTANA", father: "MD. DELOWAR HOSSAIN", mother: "PARVIN AKTER", dob: "1998-02-14", gender: "FEMALE", marital: "UNMARRIED", passport: "A08451206", issuePlace: "DHAKA", country: "JORDAN", medType: "Jordan", agencyIdx: 4, refIdx: 4, bg: '"O" (+VE)', regOffset: 1, attMode: "READY", medicalStatus: "FIT", remarks: "FIT FOR GARMENTS WORK", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "MD. SOHEL RANA", father: "MD. ALAUDDIN MIAH", mother: "SUFIA BEGUM", dob: "1993-06-08", gender: "MALE", marital: "MARRIED", passport: "A08451207", issuePlace: "DHAKA", country: "KUWAIT", medType: "Test Medical", agencyIdx: 0, refIdx: 0, bg: '"A" (+VE)', regOffset: 1, attMode: "VERIFIED_DELIVERED", medicalStatus: "FIT", remarks: "FIT", amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
  { name: "ARIFUL ISLAM", father: "MD. MOTIUR RAHMAN", mother: "REHANA PARVIN", dob: "1999-12-01", gender: "MALE", marital: "UNMARRIED", passport: "A08451208", issuePlace: "CUMILLA", country: "SAUDI ARABIA", medType: "Online Medical", agencyIdx: 1, refIdx: 2, bg: '"B" (+VE)', regOffset: 2, attMode: "UPLOADED_PENDING", medicalStatus: "PENDING", remarks: "AWAITING VERIFICATION", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "MD. MAHMUDUL HASAN", father: "MD. SHAHIDULLAH", mother: "KULSUM BEGUM", dob: "1990-05-17", gender: "MALE", marital: "MARRIED", passport: "EB0492803", issuePlace: "CHATTOGRAM", country: "MALAYSIA", medType: "Advance Test", agencyIdx: 3, refIdx: 1, bg: '"O" (+VE)', regOffset: 2, attMode: "READY", medicalStatus: "FIT", remarks: "FIT", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "RUBEL MIAH", father: "MD. ABDUS SALAM", mother: "SHAHIDA BEGUM", dob: "1996-10-21", gender: "MALE", marital: "UNMARRIED", passport: "A08451209", issuePlace: "SYLHET", country: "SAUDI ARABIA", medType: "Online Medical", agencyIdx: 2, refIdx: 0, bg: '"A" (+VE)', regOffset: 2, attMode: "VERIFIED_PRINTED", medicalStatus: "FIT", remarks: "FIT FOR EMPLOYMENT", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "MD. TARIQUL ISLAM", father: "MD. ANOWAR HOSSAIN", mother: "NASIMA KHATUN", dob: "1988-03-04", gender: "MALE", marital: "MARRIED", passport: "A08451210", issuePlace: "DHAKA", country: "QATAR", medType: "Test Medical", agencyIdx: 4, refIdx: 3, bg: '"B" (+VE)', regOffset: 3, attMode: "READY", medicalStatus: "FIT", remarks: "SINGLE TEST NORMAL", singleTest: { name: "CHEST X-RAY (PA VIEW)", result: "CLEAR / NORMAL", comments: "NO ACTIVE PULMONARY LESION" }, amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
  { name: "JANNATUL FERDOUS", father: "MD. HABIBUR RAHMAN", mother: "MONOARA BEGUM", dob: "1997-07-09", gender: "FEMALE", marital: "UNMARRIED", passport: "EB0492804", issuePlace: "DHAKA", country: "JORDAN", medType: "Jordan", agencyIdx: 4, refIdx: 4, bg: '"O" (+VE)', regOffset: 3, attMode: "VERIFIED_DELIVERED", medicalStatus: "FIT", remarks: "FIT", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "MD. ASHRAFUL ALAM", father: "MD. SIRAJUL ISLAM", mother: "HALIMA BEGUM", dob: "1994-11-28", gender: "MALE", marital: "MARRIED", passport: "A08451211", issuePlace: "BOGURA", country: "OMAN", medType: "Online Medical", agencyIdx: 0, refIdx: 5, bg: '"AB" (+VE)', regOffset: 3, attMode: "MISSING_ALL", medicalStatus: "PENDING", remarks: "AWAITING SCANS", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "MEHEDI HASAN", father: "MD. AZIZUL HAQUE", mother: "FARIDA YASMIN", dob: "2000-01-15", gender: "MALE", marital: "UNMARRIED", passport: "A08451212", issuePlace: "CUMILLA", country: "SAUDI ARABIA", medType: "Saudi Final", agencyIdx: 1, refIdx: 1, bg: '"B" (+VE)', regOffset: 4, attMode: "VERIFIED_ISSUED", medicalStatus: "FIT", remarks: "FIT", amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
  { name: "MD. SABUJ HOSSAIN", father: "MD. ROSTOM ALI", mother: "JOHURA BEGUM", dob: "1993-08-12", gender: "MALE", marital: "MARRIED", passport: "EB0492805", issuePlace: "NOAKHALI", country: "U.A.E", medType: "Online Medical", agencyIdx: 2, refIdx: 2, bg: '"O" (+VE)', regOffset: 4, attMode: "READY", medicalStatus: "FIT", remarks: "FIT FOR WORK", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "MONIR HOSSAIN", father: "MD. SHAMSUDDIN", mother: "MAHMUDA BEGUM", dob: "1991-12-19", gender: "MALE", marital: "MARRIED", passport: "A08451213", issuePlace: "DHAKA", country: "MALAYSIA", medType: "Advance Test", agencyIdx: 3, refIdx: 0, bg: '"A" (+VE)', regOffset: 5, attMode: "VERIFIED_DELIVERED", medicalStatus: "FIT", remarks: "FIT FOR EMPLOYMENT", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "MD. MASUD RANA", father: "MD. YOUSUF ALI", mother: "ANWARA BEGUM", dob: "1995-09-03", gender: "MALE", marital: "UNMARRIED", passport: "A08451214", issuePlace: "CHATTOGRAM", country: "SAUDI ARABIA", medType: "Online Medical", agencyIdx: 0, refIdx: 2, bg: '"B" (+VE)', regOffset: 5, attMode: "UPLOADED_PENDING", medicalStatus: "HELD_UP", remarks: "REPEAT RBS ADVISED", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "IMRAN KHAN", father: "MD. HARUN UR RASHID", mother: "SHIRINA AKTER", dob: "1998-04-27", gender: "MALE", marital: "UNMARRIED", passport: "EB0492806", issuePlace: "DHAKA", country: "BAHRAIN", medType: "Test Medical", agencyIdx: 5, refIdx: 5, bg: '"O" (+VE)', regOffset: 6, attMode: "READY", medicalStatus: "FIT", remarks: "FIT", singleTest: { name: "HBsAg SCREENING", result: "NEGATIVE", comments: "CLEAR" }, amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
  { name: "MD. SHAHIN ALAM", father: "MD. FAZLUL KARIM", mother: "FATEMA BEGUM", dob: "1992-02-08", gender: "MALE", marital: "MARRIED", passport: "A08451215", issuePlace: "DHAKA", country: "SAUDI ARABIA", medType: "Online Medical", agencyIdx: 1, refIdx: 1, bg: '"B" (+VE)', regOffset: 6, attMode: "VERIFIED_DELIVERED", medicalStatus: "FIT", remarks: "FIT FOR EMPLOYMENT", amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "NASRIN AKTER", father: "MD. ZAKIR HOSSAIN", mother: "SAJEDA BEGUM", dob: "1999-06-30", gender: "FEMALE", marital: "UNMARRIED", passport: "A08451216", issuePlace: "CUMILLA", country: "JORDAN", medType: "Jordan", agencyIdx: 4, refIdx: 4, bg: '"A" (+VE)', regOffset: 7, attMode: "READY", medicalStatus: "FIT", remarks: "FIT FOR WORK", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "MD. LITON HOSSAIN", father: "MD. ABUL HOSSAIN", mother: "ROSHONARA BEGUM", dob: "1990-10-14", gender: "MALE", marital: "MARRIED", passport: "EB0492807", issuePlace: "SYLHET", country: "QATAR", medType: "Advance Test", agencyIdx: 2, refIdx: 3, bg: '"O" (+VE)', regOffset: 7, attMode: "MISSING_ALL", medicalStatus: "PENDING", remarks: "NEW CASE REGISTRATION", amount: "500", paid: "500", inWord: "FIVE HUNDRED TAKA ONLY" },
  { name: "SAIFUL ISLAM", father: "MD. KHALILUR RAHMAN", mother: "TAHMINA BEGUM", dob: "1996-05-23", gender: "MALE", marital: "UNMARRIED", passport: "A08451217", issuePlace: "DHAKA", country: "KUWAIT", medType: "Online Medical", agencyIdx: 3, refIdx: 0, bg: '"B" (+VE)', regOffset: 8, attMode: "VERIFIED_PRINTED", medicalStatus: "FIT", remarks: "FIT", singleTest: { name: "SERUM CREATININE", result: "0.90 gm/dl", comments: "WITHIN NORMAL RANGE" }, amount: "800", paid: "800", inWord: "EIGHT HUNDRED TAKA ONLY" },
  { name: "MD. FARUK HOSSAIN", father: "MD. MOSHARRAF HOSSAIN", mother: "NURJAHAN BEGUM", dob: "1993-01-06", gender: "MALE", marital: "MARRIED", passport: "A08451218", issuePlace: "NOAKHALI", country: "SAUDI ARABIA", medType: "Saudi Final", agencyIdx: 0, refIdx: 1, bg: '"O" (+VE)', regOffset: 9, attMode: "READY", medicalStatus: "FIT", remarks: "FIT FOR SAUDI FINAL", amount: "400", paid: "400", inWord: "FOUR HUNDRED TAKA ONLY" },
] as const;

async function ensureBrandingPreserved(): Promise<void> {
  const brandingDir = path.join(env.storageVpsLocalDir, "branding");
  await fs.mkdir(brandingDir, { recursive: true });
  for (const fname of ["house82_letterhead_v1.jpg", "doctorsign_v1.png", "officeseal_v1.png"]) {
    const fpath = path.join(brandingDir, fname);
    try {
      const st = await fs.stat(fpath);
      if (st.size > 0) continue;
    } catch {
      // missing -> generate clean placeholder only as fallback
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="160"><rect width="800" height="160" fill="#ffffff"/><text x="400" y="75" text-anchor="middle" font-family="Arial" font-size="26" font-weight="bold" fill="#0f766e">AL DOHA MEDICAL CENTER</text><text x="400" y="110" text-anchor="middle" font-family="Arial" font-size="14" fill="#334155">House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213</text></svg>`;
    const buf = fname.endsWith(".jpg")
      ? await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer()
      : await sharp(Buffer.from(svg)).png().toBuffer();
    await fs.writeFile(fpath, buf);
  }
}

async function cleanWipeDevSystem(): Promise<void> {
  console.log("Phase A: Wiping all data from aldoha_dev & clearing local temporary media...");

  await prisma.$executeRawUnsafe(`ALTER TABLE audit_logs DISABLE TRIGGER trg_audit_logs_append_only`);
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      audit_logs,
      saudi_final_records,
      attendance_corrections,
      attendance_daily,
      attendance_logs,
      payroll_payments,
      advance_repayments,
      payroll_items,
      payroll_cycles,
      salary_advances,
      salary_structures,
      employees,
      daily_closings,
      expenses,
      payment_allocations,
      financial_payments,
      financial_charges,
      daily_count_batches,
      delivery_events,
      print_events,
      issued_report_snapshots,
      report_templates,
      sync_operations,
      bridge_devices,
      bridge_installations,
      attachment_versions,
      attachments,
      medical_case_exams,
      medical_cases,
      patient_passports,
      patients,
      sessions,
      password_reset_requests,
      medical_price_history,
      medical_types,
      "references",
      agencies,
      countries,
      users,
      role_permissions,
      permissions,
      roles,
      system_settings,
      application_errors,
      backup_runs
    RESTART IDENTITY CASCADE
  `);
  await prisma.$executeRawUnsafe(`ALTER TABLE audit_logs ENABLE TRIGGER trg_audit_logs_append_only`);

  await prisma.$executeRawUnsafe(`ALTER SEQUENCE patient_code_seq RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE charge_no_seq RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE payment_no_seq RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE expense_no_seq RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE employee_code_seq RESTART WITH 1`);

  // Clean local storage directories while preserving vps_local/branding/
  const cleanDirs = [
    path.join(env.storageVpsLocalDir, "photos"),
    path.join(env.storageVpsLocalDir, "fingerprints"),
    path.join(env.storageVpsLocalDir, "xrays"),
    path.join(env.storageR2LocalDir, "saudi_final"),
    path.join(env.storageR2LocalDir, "backups"),
  ];
  for (const dir of cleanDirs) {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
  }
  await ensureBrandingPreserved();

  const [pCnt, cCnt, fCnt, eCnt, sCnt] = await Promise.all([
    prisma.patient.count(),
    prisma.medicalCase.count(),
    prisma.financialCharge.count(),
    prisma.employee.count(),
    prisma.saudiFinalRecord.count(),
  ]);
  if (pCnt + cCnt + fCnt + eCnt + sCnt !== 0) {
    throw new Error("Clean wipe assertion failed: residual rows remain!");
  }
  console.log("Phase A verified: Database & media directories are 100% clean.");
}

async function seedFinalDemoDataset(): Promise<void> {
  console.log("Phase B: Populating clean final demo dataset into aldoha_dev...");

  // 1. Seed Roles, Permissions, Settings, Report Templates & Super Admin
  await seedCoreData(prisma);

  await prisma.systemSetting.upsert({
    where: { key: "saudi_final_retention" },
    update: { valueJson: { days: 60 } },
    create: { key: "saudi_final_retention", valueJson: { days: 60 } },
  });

  // 2. Create Management, Reception Staff, and IT Staff users
  const roles = await prisma.role.findMany();
  const roleIdMap = new Map<RoleCode, string>(roles.map((r) => [r.code, r.id]));

  const superAdmin = await prisma.user.findFirstOrThrow({
    where: { role: { code: "SUPER_ADMIN" } },
  });

  const staffUsersSpec: Array<{
    username: string;
    fullName: string;
    roleCode: RoleCode;
    password: string;
    theme: "THEME_TEAL" | "THEME_BLUE" | "THEME_SAGE";
  }> = [
    {
      username: "manager",
      fullName: "Md. Mahbubur Rahman",
      roleCode: "MANAGEMENT",
      password: "AlDoha@Mgr2026!",
      theme: "THEME_BLUE",
    },
    {
      username: "reception",
      fullName: "Nusrat Jahan",
      roleCode: "RECEPTION_OPERATOR",
      password: "AlDoha@Staff2026!",
      theme: "THEME_TEAL",
    },
    {
      username: "itstaff",
      fullName: "Tanvir Ahmed",
      roleCode: "IT_OPERATOR",
      password: "AlDoha@Staff2026!",
      theme: "THEME_SAGE",
    },
  ];

  const createdUsers = new Map<string, string>();
  for (const u of staffUsersSpec) {
    const row = await prisma.user.create({
      data: {
        id: generateUuidV7(),
        username: u.username,
        fullName: u.fullName,
        passwordHash: await hashPass(u.password),
        roleId: roleIdMap.get(u.roleCode)!,
        status: "ACTIVE",
        themePreference: u.theme,
        createdById: superAdmin.id,
      },
    });
    createdUsers.set(u.username, row.id);
  }

  const receptionId = createdUsers.get("reception")!;
  const itId = createdUsers.get("itstaff")!;

  // 3. Enrich Master Data cleanly (wipe core sample master data & load clinic master data)
  await prisma.medicalPriceHistory.deleteMany();
  await prisma.medicalType.deleteMany();
  await prisma.reference.deleteMany();
  await prisma.agency.deleteMany();
  await prisma.country.deleteMany();

  const countriesSpec = [
    { name: "SAUDI ARABIA", isoCode: "SA" },
    { name: "MALAYSIA", isoCode: "MY" },
    { name: "QATAR", isoCode: "QA" },
    { name: "OMAN", isoCode: "OM" },
    { name: "U.A.E", isoCode: "AE" },
    { name: "KUWAIT", isoCode: "KW" },
    { name: "JORDAN", isoCode: "JO" },
    { name: "BAHRAIN", isoCode: "BH" },
  ];
  const countryByName = new Map<string, string>();
  for (const c of countriesSpec) {
    const row = await prisma.country.create({
      data: { id: generateUuidV7(), name: c.name, isoCode: c.isoCode, isActive: true },
    });
    countryByName.set(c.name, row.id);
  }

  const agenciesSpec = [
    { name: "AL-FALAH OVERSEAS", rlNumber: "RL-1428", contact: "01711-223344", address: "Naya Paltan, Dhaka" },
    { name: "BENGAL HORIZON INTL", rlNumber: "RL-0984", contact: "01712-334455", address: "Kakrail, Dhaka" },
    { name: "GULF STAR MANPOWER", rlNumber: "RL-1652", contact: "01819-445566", address: "Fakirapool, Dhaka" },
    { name: "PADMA GLOBAL RECRUITING", rlNumber: "RL-1190", contact: "01911-556677", address: "Banani, Dhaka" },
    { name: "DARUS SALAM TRAVELS", rlNumber: "RL-0875", contact: "01715-667788", address: "Motijheel, Dhaka" },
    { name: "SELF / DIRECT", rlNumber: null, contact: null, address: "Walk-In Counter" },
  ];
  const agencyRows = [];
  for (const a of agenciesSpec) {
    agencyRows.push(
      await prisma.agency.create({
        data: { id: generateUuidV7(), ...a, isActive: true },
      })
    );
  }

  const refsSpec = [
    { name: "Md. Korim Uddin", officeName: "Korim Overseas Desk", phone: "01711-889900", agencyIdx: 0 },
    { name: "Abdur Rahim", officeName: "Rahim Recruiting Point", phone: "01811-776655", agencyIdx: 1 },
    { name: "Rakib Hasan", officeName: "Rakib Travels", phone: "01912-665544", agencyIdx: 2 },
    { name: "Shahjahan Miah", officeName: "Sylhet Link Desk", phone: "01718-554433", agencyIdx: 3 },
    { name: "Monirul Islam", officeName: "Comilla Manpower Desk", phone: "01716-443322", agencyIdx: 4 },
    { name: "Direct Counter", officeName: "AL Doha Front Desk", phone: "01700-112233", agencyIdx: 5 },
  ];
  const refRows = [];
  for (const r of refsSpec) {
    refRows.push(
      await prisma.reference.create({
        data: {
          id: generateUuidV7(),
          name: r.name,
          officeName: r.officeName,
          phone: r.phone,
          defaultAgencyId: agencyRows[r.agencyIdx]!.id,
          openingBalance: 0,
          isActive: true,
        },
      })
    );
  }

  const medTypesSpec = [
    { code: "TEST_MEDICAL", name: "Test Medical", price: "400.00" },
    { code: "ADVANCE_TEST", name: "Advance Test", price: "500.00" },
    { code: "ONLINE_MEDICAL", name: "Online Medical", price: "800.00" },
    { code: "SAUDI_FINAL", name: "Saudi Final", price: "400.00" },
    { code: "JORDAN", name: "Jordan", price: "500.00" },
  ];
  const medTypeByName = new Map<string, string>();
  const effectiveFrom = new Date("2026-01-01T00:00:00.000Z");
  for (const mt of medTypesSpec) {
    const row = await prisma.medicalType.create({
      data: { id: generateUuidV7(), code: mt.code, name: mt.name, isActive: true },
    });
    await prisma.medicalPriceHistory.create({
      data: {
        id: generateUuidV7(),
        medicalTypeId: row.id,
        unitPrice: mt.price,
        effectiveFrom,
        createdById: superAdmin.id,
      },
    });
    medTypeByName.set(mt.name, row.id);
  }

  // Prepare reusable processed fingerprint & xray sample buffers (saved per case key)
  const rawFingerprintPng = await makeSyntheticFingerprint();
  const rawXrayJpg = await makeSyntheticXray();
  const templates = await prisma.reportTemplate.findMany({ where: { isActive: true } });
  const tplByCode = new Map(templates.map((t) => [t.formatCode, t.id]));

  // 4. Create 25 Realistic Bangladeshi Patients & Medical Cases
  const saudiLinkedPatients: Array<{ id: string; name: string; passport: string; refId: string }> = [];
  const bgPalette = ["#e2e8f0", "#dbeafe", "#dcfce7", "#fef3c7", "#f1f5f9"];

  for (let i = 0; i < PASSENGERS_25.length; i += 1) {
    const p = PASSENGERS_25[i]!;
    const regDateIso = daysAgoIso(p.regOffset);
    const expiryDateIso = calculateExpiryDate(regDateIso);
    const ageYears = calculateAgeAtRegDate(p.dob, regDateIso);
    const prefix = i < 19 ? `F-26-${2101 + i}` : `BR-26-${501 + (i - 19)}`;

    const patientId = generateUuidV7();
    const passportId = generateUuidV7();
    const caseId = generateUuidV7();
    const patientCode = await nextSeqCode("patient_code_seq", "PAT", 6);
    const passportNorm = normalizePassportNo(p.passport);

    await prisma.patient.create({
      data: {
        id: patientId,
        patientCode,
        fullName: p.name,
        fatherName: p.father,
        motherName: p.mother,
        dateOfBirth: toUtcDate(p.dob),
        gender: p.gender,
        maritalStatus: p.marital,
        religion: "ISLAM",
        nationality: "BANGLADESHI",
        primaryPassportNoNorm: passportNorm,
        createdById: receptionId,
      },
    });

    await prisma.patientPassport.create({
      data: {
        id: passportId,
        patientId,
        passportNoRaw: p.passport,
        passportNoNorm: passportNorm,
        issueDate: toUtcDate("2024-06-15"),
        issuePlace: p.issuePlace,
        nationality: "BANGLADESHI",
        isCurrent: true,
      },
    });

    const initialCaseStatus =
      p.attMode === "VERIFIED_DELIVERED"
        ? "DELIVERED"
        : p.attMode === "VERIFIED_PRINTED"
          ? "PRINTED"
          : p.attMode === "VERIFIED_ISSUED"
            ? "ISSUED"
            : p.attMode === "READY"
              ? "READY_FOR_REPORT"
              : "AWAITING_ATTACHMENTS";

    const countryId = countryByName.get(p.country)!;
    const medTypeId = medTypeByName.get(p.medType)!;
    const agency = agencyRows[p.agencyIdx]!;
    const ref = refRows[p.refIdx]!;

    await prisma.medicalCase.create({
      data: {
        id: caseId,
        regNo: prefix,
        patientId,
        passportId,
        medicalTypeId: medTypeId,
        countryId,
        agencyId: agency.id,
        referenceId: ref.id,
        companyName: "AL-ARABIA CONTRACTING CO.",
        regDate: toUtcDate(regDateIso),
        examDate: toUtcDate(regDateIso),
        expiryDate: toUtcDate(expiryDateIso),
        ageYears,
        medicalStatus: p.medicalStatus,
        remarks: p.remarks,
        receiptAmountText: p.amount,
        receiptPaidText: p.paid,
        receiptInWord: p.inWord,
        caseStatus: initialCaseStatus,
        isArchived: false,
        createdById: receptionId,
      },
    });

    const singleTest = "singleTest" in p ? p.singleTest : undefined;
    await prisma.medicalCaseExam.create({
      data: {
        caseId,
        heightCm: String(163 + (i % 12)),
        weightKg: String(55 + (i % 18)),
        bp: `${115 + (i % 3) * 5}/80`,
        pulseBpm: String(72 + (i % 9)),
        chestXrayFinding: p.attMode === "MISSING_ALL" ? "PENDING" : "NORMAL",
        urineSugar: "NIL",
        urineAlbumin: "NIL",
        malaria: "NEGATIVE",
        microfilaria: "NEGATIVE",
        bloodGroup: p.bg,
        haemoglobin: (13.2 + (i % 15) * 0.1).toFixed(1),
        rbs: (5.2 + (i % 9) * 0.1).toFixed(1),
        sBilirubin: "0.70",
        sgpt: String(24 + (i % 11)),
        sgot: String(22 + (i % 9)),
        creatinine: "0.85",
        hiv: "NEGATIVE",
        hbsag: "NEGATIVE",
        antiHcv: "NEGATIVE",
        vdrl: "NON-REACTIVE",
        tpha: "NEGATIVE",
        pregnancy: p.gender === "FEMALE" ? "NEGATIVE" : "NOT APPLICABLE",
        opiates: "NEGATIVE",
        amphetamine: "NEGATIVE",
        cannabinoids: "NEGATIVE",
        leprosy: p.country === "MALAYSIA" ? "NEGATIVE" : "Not Applicable",
        singleTestName: singleTest?.name ?? null,
        singleTestResult: singleTest?.result ?? null,
        singleTestComments: singleTest?.comments ?? null,
        medicines: ["", "", "", ""],
      },
    });

    // Attachments
    const attPhotoId = generateUuidV7();
    const attFingerId = generateUuidV7();
    const attXrayId = generateUuidV7();
    let photoVerId: string | null = null;
    let fingerVerId: string | null = null;
    let xrayVerId: string | null = null;

    if (p.attMode === "MISSING_ALL") {
      await prisma.attachment.createMany({
        data: [
          { id: attPhotoId, caseId, attachmentType: "PHOTO", computedStatus: "MISSING" },
          { id: attFingerId, caseId, attachmentType: "FINGERPRINT", computedStatus: "MISSING" },
          { id: attXrayId, caseId, attachmentType: "XRAY", computedStatus: "MISSING" },
        ],
      });
    } else {
      const targetVerStatus = p.attMode === "UPLOADED_PENDING" ? "UPLOADED" : "VERIFIED";
      const yyyy = regDateIso.slice(0, 4);
      const mm = regDateIso.slice(5, 7);

      const initials = p.name
        .split(/\s+/)
        .filter((w) => w !== "MD.")
        .slice(0, 2)
        .map((w) => w[0] ?? "A")
        .join("");

      const rawPhoto = await makeSyntheticPhoto(`${initials} · ${prefix}`, bgPalette[i % bgPalette.length]!);
      const procPhoto = await processAttachmentBuffer("PHOTO", rawPhoto);
      const procFinger = await processAttachmentBuffer("FINGERPRINT", rawFingerprintPng);
      const procXray = await processAttachmentBuffer("XRAY", rawXrayJpg);

      const itemsToCreate: Array<{
        attId: string;
        type: "PHOTO" | "FINGERPRINT" | "XRAY";
        proc: Awaited<ReturnType<typeof processAttachmentBuffer>>;
        folder: string;
        source: "WEB_UPLOAD" | "BRIDGE_SLK20R" | "BRIDGE_FOLDER";
      }> = [
        { attId: attPhotoId, type: "PHOTO", proc: procPhoto, folder: "photos", source: "WEB_UPLOAD" },
        { attId: attFingerId, type: "FINGERPRINT", proc: procFinger, folder: "fingerprints", source: "BRIDGE_SLK20R" },
        { attId: attXrayId, type: "XRAY", proc: procXray, folder: "xrays", source: "BRIDGE_FOLDER" },
      ];

      for (const item of itemsToCreate) {
        await prisma.attachment.create({
          data: {
            id: item.attId,
            caseId,
            attachmentType: item.type,
            computedStatus: targetVerStatus,
          },
        });
        const verId = generateUuidV7();
        const key = `${item.folder}/${yyyy}/${mm}/${caseId}/${verId}.${item.proc.ext}`;
        await storage.putObject("vps_private", key, item.proc.buffer);
        await prisma.attachmentVersion.create({
          data: {
            id: verId,
            attachmentId: item.attId,
            versionNo: 1,
            storageProvider: "LOCAL_VPS",
            relativeStorageKey: key,
            mimeType: item.proc.mimeType,
            byteSize: item.proc.byteSize,
            sha256Hex: item.proc.sha256Hex,
            widthPx: item.proc.widthPx,
            heightPx: item.proc.heightPx,
            source: item.source,
            originalFilenameSanitized: `${prefix}_${item.type.toLowerCase()}.${item.proc.ext}`,
            verificationStatus: targetVerStatus,
            uploadedById: item.type === "PHOTO" ? receptionId : itId,
            verifiedById: targetVerStatus === "VERIFIED" ? itId : null,
            verifiedAt: targetVerStatus === "VERIFIED" ? new Date() : null,
          },
        });
        await prisma.attachment.update({
          where: { id: item.attId },
          data: { activeVersionId: verId },
        });
        if (item.type === "PHOTO") photoVerId = verId;
        if (item.type === "FINGERPRINT") fingerVerId = verId;
        if (item.type === "XRAY") xrayVerId = verId;
      }
    }

    // Issue report snapshots / print events / delivery events on ISSUED / PRINTED / DELIVERED cases
    if (
      p.attMode === "VERIFIED_ISSUED" ||
      p.attMode === "VERIFIED_PRINTED" ||
      p.attMode === "VERIFIED_DELIVERED"
    ) {
      const token = crypto.randomBytes(32).toString("base64url");
      const snapId = generateUuidV7();
      const formatCode = i % 3 === 0 ? "ONLINE_SIGN" : "ONLINE_QR";
      const payload: IssuedReportSnapshotV1 = {
        schema_version: 1,
        branding: {
          letterhead_key: "house82_letterhead_v1.jpg",
          doctor_sign_key: "doctorsign_v1.png",
          office_seal_key: "officeseal_v1.png",
          clinic_name: "AL DOHA MEDICAL CENTER",
          clinic_address:
            "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213",
        },
        case: {
          reg_no: prefix,
          reg_date: formatDateDDMMYYYY(regDateIso),
          exam_date: formatDateDDMMYYYY(regDateIso),
          expiry_date: formatDateDDMMYYYY(expiryDateIso),
          country: p.country,
          company: "AL-ARABIA CONTRACTING CO.",
          agency: agency.name,
          medical_status: p.medicalStatus,
          remarks: p.remarks,
          receipt: { amount: p.amount, paid: p.paid, in_word: p.inWord },
        },
        patient: {
          full_name: p.name,
          father_name: p.father,
          mother_name: p.mother,
          passport_no: p.passport,
          dob: formatDateDDMMYYYY(p.dob),
          age_years: ageYears,
          gender: p.gender,
          marital_status: p.marital,
          religion: "ISLAM",
          nationality: "BANGLADESHI",
          issue_date: "15/06/2024",
          issue_place: p.issuePlace,
        },
        vitals_and_lab: {
          height_cm: String(163 + (i % 12)),
          weight_kg: String(55 + (i % 18)),
          bp: `${115 + (i % 3) * 5}/80`,
          pulse_bpm: String(72 + (i % 9)),
          chest_xray: "NORMAL",
          sugar: "NIL",
          albumin: "NIL",
          malaria: "NEGATIVE",
          microfilaria: "NEGATIVE",
          blood_group: p.bg,
          haemoglobin: (13.2 + (i % 15) * 0.1).toFixed(1),
          rbs: (5.2 + (i % 9) * 0.1).toFixed(1),
          s_bilirubin: "0.70",
          sgpt: String(24 + (i % 11)),
          sgot: String(22 + (i % 9)),
          creatinine: "0.85",
          hiv: "NEGATIVE",
          hbsag: "NEGATIVE",
          anti_hcv: "NEGATIVE",
          vdrl: "NON-REACTIVE",
          tpha: "NEGATIVE",
          pregnancy: p.gender === "FEMALE" ? "NEGATIVE" : "NOT APPLICABLE",
          opiates: "NEGATIVE",
          amphetamine: "NEGATIVE",
          cannabinoids: "NEGATIVE",
          leprosy: p.country === "MALAYSIA" ? "NEGATIVE" : "Not Applicable",
        },
        single_test: {
          test_name: singleTest?.name ?? "",
          result: singleTest?.result ?? "",
          comments: singleTest?.comments ?? "",
          medicines: ["", "", "", ""],
        },
        media_versions: {
          photo_version_id: photoVerId,
          fingerprint_version_id: fingerVerId,
          xray_version_id: xrayVerId,
        },
        verification: {
          token,
          qr_url: `https://verify.aldohamedical.example/verify/${token}`,
        },
      };

      await prisma.issuedReportSnapshot.create({
        data: {
          id: snapId,
          caseId,
          formatCode,
          templateId: tplByCode.get(formatCode)!,
          snapshotVersion: 1,
          verificationToken: token,
          payloadJson: payload as unknown as Prisma.InputJsonValue,
          issuedById: itId,
        },
      });

      if (p.attMode === "VERIFIED_PRINTED" || p.attMode === "VERIFIED_DELIVERED") {
        await prisma.printEvent.create({
          data: {
            id: generateUuidV7(),
            snapshotId: snapId,
            printedById: receptionId,
            isReprint: false,
          },
        });
      }

      if (p.attMode === "VERIFIED_DELIVERED") {
        await prisma.deliveryEvent.create({
          data: {
            id: generateUuidV7(),
            caseId,
            deliveredById: receptionId,
            receivedByName: `${p.name} (Self)`,
            receiverPhone: "01711-000999",
          },
        });
      }
    }

    if (p.country === "SAUDI ARABIA" && saudiLinkedPatients.length < 3) {
      saudiLinkedPatients.push({ id: patientId, name: p.name, passport: p.passport, refId: ref.id });
    }
  }

  // 5. Create 4 HR Employees with Effective Salary Structures & Sample Present/Absent Attendance
  const hrEmployeesSpec = [
    {
      fullName: "Md. Rezaul Karim",
      phone: "01711-405060",
      address: "Mohakhali, Dhaka",
      designation: "Senior Lab Technologist",
      joiningDate: "2024-03-01",
      zkDeviceUserId: "ZK-101",
      baseSalary: 24000,
      allowances: [{ name: "Conveyance & Lab Allowance", amount: 3000 }],
    },
    {
      fullName: "Nusrat Jahan",
      phone: "01712-506070",
      address: "Banani, Dhaka",
      designation: "Reception Executive",
      joiningDate: "2024-09-15",
      zkDeviceUserId: "ZK-102",
      baseSalary: 16000,
      allowances: [{ name: "Conveyance", amount: 2000 }],
    },
    {
      fullName: "Sabbir Hossain",
      phone: "01815-607080",
      address: "Mirpur-10, Dhaka",
      designation: "Radiology & X-Ray Technician",
      joiningDate: "2025-01-10",
      zkDeviceUserId: "ZK-103",
      baseSalary: 20000,
      allowances: [{ name: "Radiation Risk Allowance", amount: 2500 }],
    },
    {
      fullName: "Abdul Malek",
      phone: "01914-708090",
      address: "Korail, Banani, Dhaka",
      designation: "Office Support Staff",
      joiningDate: "2025-04-01",
      zkDeviceUserId: "ZK-104",
      baseSalary: 12000,
      allowances: [{ name: "Food Allowance", amount: 1500 }],
    },
  ];

  for (let idx = 0; idx < hrEmployeesSpec.length; idx += 1) {
    const e = hrEmployeesSpec[idx]!;
    const empId = generateUuidV7();
    const employeeCode = await nextSeqCode("employee_code_seq", "EMP", 4);

    await prisma.employee.create({
      data: {
        id: empId,
        employeeCode,
        fullName: e.fullName,
        phone: e.phone,
        address: e.address,
        designation: e.designation,
        joiningDate: toUtcDate(e.joiningDate),
        employmentStatus: "ACTIVE",
        zkDeviceUserId: e.zkDeviceUserId,
      },
    });

    const allowancesTotal = e.allowances.reduce((acc, a) => acc + a.amount, 0);
    await prisma.salaryStructure.create({
      data: {
        id: generateUuidV7(),
        employeeId: empId,
        baseSalary: e.baseSalary,
        allowancesJson: e.allowances,
        allowancesTotal,
        effectiveFrom: toUtcDate("2026-01-01"),
        createdById: superAdmin.id,
      },
    });

    // Seed last 7 calendar days Present/Absent attendance (zero payroll / accounts side-effects)
    for (let d = 0; d < 7; d += 1) {
      const workDate = toUtcDate(daysAgoIso(d));
      const isAbsent = (idx === 2 && d === 2) || (idx === 3 && d === 4);
      await prisma.attendanceDaily.create({
        data: {
          id: generateUuidV7(),
          employeeId: empId,
          workDate,
          status: isAbsent ? "ABSENT" : "PRESENT",
          isManuallyCorrected: false,
        },
      });
    }
  }

  // 6. Create 6 Saudi Final Records (3 linked to patients + 3 standalone, zero accounts impact)
  const saudiSpec = [
    {
      patientId: saudiLinkedPatients[0]!.id,
      name: saudiLinkedPatients[0]!.name,
      passport: saudiLinkedPatients[0]!.passport,
      refId: saudiLinkedPatients[0]!.refId,
      status: "ACTIVE" as const,
      notes: "Saudi Final webcam portrait verified",
      daysAgo: 0,
    },
    {
      patientId: saudiLinkedPatients[1]!.id,
      name: saudiLinkedPatients[1]!.name,
      passport: saudiLinkedPatients[1]!.passport,
      refId: saudiLinkedPatients[1]!.refId,
      status: "ACTIVE" as const,
      notes: "Linked to active medical case",
      daysAgo: 1,
    },
    {
      patientId: saudiLinkedPatients[2]!.id,
      name: saudiLinkedPatients[2]!.name,
      passport: saudiLinkedPatients[2]!.passport,
      refId: saudiLinkedPatients[2]!.refId,
      status: "EXPORTED" as const,
      notes: "Included in WhatsApp batch export",
      daysAgo: 3,
    },
    {
      patientId: null,
      name: "MD. HABIBUR RAHMAN",
      passport: "A09887101",
      refId: refRows[0]!.id,
      status: "ACTIVE" as const,
      notes: "Standalone Saudi Final walk-in capture",
      daysAgo: 0,
    },
    {
      patientId: null,
      name: "ALAMGIR HOSSAIN",
      passport: "EB0554321",
      refId: refRows[1]!.id,
      status: "ACTIVE" as const,
      notes: "Standalone Saudi Final capture",
      daysAgo: 2,
    },
    {
      patientId: null,
      name: "MD. RASEL MIAH",
      passport: "A09887102",
      refId: refRows[2]!.id,
      status: "EXPORTED" as const,
      notes: "Standalone batch exported",
      daysAgo: 5,
    },
  ];

  for (let idx = 0; idx < saudiSpec.length; idx += 1) {
    const sf = saudiSpec[idx]!;
    const sfId = generateUuidV7();
    const capturedAt = new Date(Date.now() - sf.daysAgo * 24 * 60 * 60 * 1000);
    const yyyy = capturedAt.toISOString().slice(0, 4);
    const mm = capturedAt.toISOString().slice(5, 7);
    const storageKey = `${yyyy}/${mm}/${sfId}.jpg`;

    const initials = sf.name
      .split(/\s+/)
      .filter((w) => w !== "MD.")
      .slice(0, 2)
      .map((w) => w[0] ?? "S")
      .join("");
    const rawPortrait = await makeSyntheticPhoto(`SF: ${initials}`, bgPalette[idx % bgPalette.length]!, true);
    const procPortrait = await processSaudiFinalPhotoBuffer(rawPortrait);
    await storage.putObject("r2_saudi_final", storageKey, procPortrait.buffer);

    await prisma.saudiFinalRecord.create({
      data: {
        id: sfId,
        patientId: sf.patientId,
        passengerName: sf.name,
        passportNoRaw: sf.passport,
        passportNoNorm: normalizePassportNo(sf.passport),
        referenceId: sf.refId,
        notes: sf.notes,
        storageProvider: "CLOUDFLARE_R2",
        storageKey,
        mimeType: procPortrait.mimeType,
        sha256Hex: procPortrait.sha256Hex,
        byteSize: procPortrait.byteSize,
        widthPx: procPortrait.widthPx,
        heightPx: procPortrait.heightPx,
        capturedAt,
        capturedById: receptionId,
        status: sf.status,
        lastExportedAt: sf.status === "EXPORTED" ? capturedAt : null,
      },
    });
  }

  // 7. Strict Final Dataset Assertions (Confirm 0 Accounts rows + exact counts)
  const summary = {
    users: await prisma.user.count(),
    patients: await prisma.patient.count(),
    medicalCases: await prisma.medicalCase.count(),
    employees: await prisma.employee.count(),
    saudiFinalRecords: await prisma.saudiFinalRecord.count(),
    dailyCountBatches: await prisma.dailyCountBatch.count(),
    financialCharges: await prisma.financialCharge.count(),
    financialPayments: await prisma.financialPayment.count(),
    paymentAllocations: await prisma.paymentAllocation.count(),
    expenses: await prisma.expense.count(),
    dailyClosings: await prisma.dailyClosing.count(),
  };

  if (
    summary.users !== 4 ||
    summary.patients !== 25 ||
    summary.medicalCases !== 25 ||
    summary.employees !== 4 ||
    summary.saudiFinalRecords !== 6 ||
    summary.dailyCountBatches !== 0 ||
    summary.financialCharges !== 0 ||
    summary.financialPayments !== 0 ||
    summary.paymentAllocations !== 0 ||
    summary.expenses !== 0 ||
    summary.dailyClosings !== 0
  ) {
    throw new Error(`Final seed verification mismatch: ${JSON.stringify(summary)}`);
  }

  console.log("Phase B verified! Exact summary:", JSON.stringify(summary));
}

async function main() {
  await cleanWipeDevSystem();
  await seedFinalDemoDataset();
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Final demo seed failed:", err);
    await prisma.$disconnect();
    process.exit(1);
  });

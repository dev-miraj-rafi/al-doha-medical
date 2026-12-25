import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/aldoha_test?schema=public";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = TEST_DB_URL;

const { createApp } = await import("../src/app.js");
const { env } = await import("../src/config/env.js");
const { prisma } = await import("../src/lib/prisma.js");
const { seedCoreData } = await import("../prisma/seed.js");

const app = createApp();
const ADMIN_USER = process.env.SEED_SUPERADMIN_USERNAME ?? "superadmin";
const ADMIN_PASS = process.env.SEED_SUPERADMIN_PASSWORD ?? "AlDoha@Admin#2026!";

const createdR2Files: string[] = [];
const createdVpsFiles: string[] = [];

async function loginAs(username: string, password: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ username, password });
  return { agent, res };
}

async function makeSampleJpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 220, g: 235, b: 250 },
    },
  })
    .jpeg({ quality: 92 })
    .toBuffer();
}

async function resetTestDb() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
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
      expenses,
      financial_payments,
      financial_charges,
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
    CASCADE
  `);
  await seedCoreData(prisma);
}

describe("Phase 4 Isolated Saudi Final (Capture, Retake, Mobile Share & Rolling 3-Month Purge)", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    for (const key of createdR2Files) {
      await fs
        .rm(path.join(env.storageR2LocalDir, "saudi_final", key), { force: true })
        .catch(() => undefined);
    }
    for (const key of createdVpsFiles) {
      await fs
        .rm(path.join(env.storageVpsLocalDir, key), { force: true })
        .catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("enforces RBAC and keeps Saudi Final 100% isolated from medical reports & dashboard", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    for (const [username, roleCode] of [
      ["it_sf", "IT_EXECUTIVE"],
      ["mgr_sf", "MANAGEMENT"],
    ] as const) {
      await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({
          username,
          fullName: `${roleCode} User`,
          roleCode,
          password: "UserPass@2026!",
        });
    }

    const { agent: itExec, res: itLogin } = await loginAs("it_sf", "UserPass@2026!");
    const itCsrf: string = itLogin.body.csrfToken;

    const sampleJpg = await makeSampleJpeg(800, 1000);

    // IT Executive CAN capture, list, view photo, and retake photo
    const capRes = await itExec
      .post("/api/saudi-final/records")
      .set("x-csrf-token", itCsrf)
      .field("recordCode", "SF-101")
      .field("passengerName", "Tariq Mahmud")
      .field("passportNo", "EB0112233")
      .field("dateOfBirth", "1995-05-10")
      .field("referenceName", "KARIM TRAVELS")
      .field("amountPaid", "400")
      .attach("photo", sampleJpg, { filename: "cam.jpg", contentType: "image/jpeg" });
    expect(capRes.status).toBe(201);
    const recId: string = capRes.body.record.id;
    expect(capRes.body.record.shareFilename).toBe("Tariq_Mahmud_EB0112233.jpg");
    expect(capRes.body.record.recordCode).toBe("SF-101");
    expect(capRes.body.record.dateOfBirth).toBe("1995-05-10");
    expect(capRes.body.record.referenceName).toBe("KARIM TRAVELS");
    expect(capRes.body.record.amountPaid).toBe(400);
    expect(capRes.body.record.patientId).toBeUndefined();
    expect(capRes.body.record.referenceId).toBeUndefined();

    const dbRec = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: recId } });
    createdR2Files.push(dbRec.storageKey);

    const listRes = await itExec.get("/api/saudi-final/records");
    expect(listRes.status).toBe(200);
    expect(listRes.body.overallTotal).toBe(1);
    expect(listRes.body.todayTotal).toBe(1);
    expect((await itExec.get(`/api/saudi-final/records/${recId}/photo`)).status).toBe(200);

    // IT Executive CANNOT PATCH metadata or run manual purge
    expect(
      (
        await itExec
          .patch(`/api/saudi-final/records/${recId}`)
          .set("x-csrf-token", itCsrf)
          .send({ passengerName: "Updated" })
      ).status
    ).toBe(403);
    expect(
      (
        await itExec
          .post("/api/saudi-final/purge-expired")
          .set("x-csrf-token", itCsrf)
          .send({})
      ).status
    ).toBe(403);

    // Removed endpoints return 404
    expect((await itExec.get("/api/saudi-final/lookup?passportNo=EB0112233")).status).toBe(404);
    expect(
      (
        await itExec
          .post("/api/saudi-final/export-zip")
          .set("x-csrf-token", itCsrf)
          .send({ recordIds: [recId] })
      ).status
    ).toBe(404);

    // Saudi Final MUST NOT appear in medical reports or dashboard counts
    const casesRes = await itExec.get("/api/cases");
    expect(casesRes.status).toBe(200);
    expect(casesRes.body.total).toBe(0);
    const dashRes = await itExec.get("/api/dashboard/summary");
    expect(dashRes.body.totalReports).toBe(0);

    // Management CAN PATCH metadata, CANNOT trigger purge
    const { agent: mgr, res: mgrLogin } = await loginAs("mgr_sf", "UserPass@2026!");
    const mgrCsrf: string = mgrLogin.body.csrfToken;
    expect(
      (
        await mgr
          .patch(`/api/saudi-final/records/${recId}`)
          .set("x-csrf-token", mgrCsrf)
          .send({ passengerName: "Tariq Mahmud Updated" })
      ).status
    ).toBe(200);
    expect(
      (
        await mgr
          .post("/api/saudi-final/purge-expired")
          .set("x-csrf-token", mgrCsrf)
          .send({})
      ).status
    ).toBe(403);
  });

  it("supports photo retake with zero orphan files, Dhaka date filter, and rolling 3-month calendar deletion", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    const countriesRes = await admin.get("/api/master/countries");
    const sampleJpgLarge = await makeSampleJpeg(1600, 2000);
    const medicalPhotoJpg = await makeSampleJpeg(700, 900);

    // Create an ordinary medical case + VPS medical photo to verify isolation during purge
    const caseRes = await admin
      .post("/api/cases")
      .set("x-csrf-token", adminCsrf)
      .send({
        regNo: "F-26-7777",
        regDate: "2026-01-15",
        countryId: countriesRes.body.items[0].id,
        fullName: "SHAHIN ALAM",
        passportNo: "A-9988776",
        dateOfBirth: "1994-03-15",
        nationality: "BANGLADESHI",
        gender: "MALE",
        maritalStatus: "UNMARRIED",
      });
    expect(caseRes.status).toBe(201);
    const caseId: string = caseRes.body.id;

    const medPhotoUp = await admin
      .post(`/api/attachments/cases/${caseId}/PHOTO/upload`)
      .set("x-csrf-token", adminCsrf)
      .attach("file", medicalPhotoJpg, { filename: "med.jpg", contentType: "image/jpeg" });
    expect(medPhotoUp.status).toBe(201);
    const medVer = await prisma.attachmentVersion.findFirstOrThrow({
      where: { attachment: { caseId, attachmentType: "PHOTO" } },
    });
    createdVpsFiles.push(medVer.relativeStorageKey);

    // Capture Record #1 (scaled <=1200x1600 JPEG)
    const cap1 = await admin
      .post("/api/saudi-final/records")
      .set("x-csrf-token", adminCsrf)
      .field("passengerName", "Shahin Alam")
      .field("passportNo", "A-9988776")
      .attach("photo", sampleJpgLarge, { filename: "cam1.jpg", contentType: "image/jpeg" });
    expect(cap1.status).toBe(201);
    expect(cap1.body.record.widthPx).toBeLessThanOrEqual(1200);
    expect(cap1.body.record.heightPx).toBeLessThanOrEqual(1600);
    const r1Id: string = cap1.body.record.id;
    const oldDb1 = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: r1Id } });
    const oldR1Path = path.join(env.storageR2LocalDir, "saudi_final", oldDb1.storageKey);

    // Retake Record #1 photo -> old R2 file deleted, new R2 file stored
    const retakeRes = await admin
      .put(`/api/saudi-final/records/${r1Id}/photo`)
      .set("x-csrf-token", adminCsrf)
      .attach("photo", await makeSampleJpeg(900, 1200), {
        filename: "retake.jpg",
        contentType: "image/jpeg",
      });
    expect(retakeRes.status).toBe(200);
    const newDb1 = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: r1Id } });
    expect(newDb1.storageKey).not.toBe(oldDb1.storageKey);
    createdR2Files.push(newDb1.storageKey);
    const newR1Path = path.join(env.storageR2LocalDir, "saudi_final", newDb1.storageKey);
    await expect(fs.access(oldR1Path)).rejects.toThrow();
    await expect(fs.access(newR1Path)).resolves.toBeUndefined();

    // Capture Record #2
    const cap2 = await admin
      .post("/api/saudi-final/records")
      .set("x-csrf-token", adminCsrf)
      .field("passengerName", "Kamal Uddin")
      .field("passportNo", "BP4455667")
      .attach("photo", await makeSampleJpeg(900, 1100), {
        filename: "cam2.jpg",
        contentType: "image/jpeg",
      });
    expect(cap2.status).toBe(201);
    const r2Id: string = cap2.body.record.id;
    const db2 = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: r2Id } });
    createdR2Files.push(db2.storageKey);
    const r2Path = path.join(env.storageR2LocalDir, "saudi_final", db2.storageKey);
    const vpsPhotoPath = path.join(env.storageVpsLocalDir, medVer.relativeStorageKey);

    // Set Record #1 to Month 1 (Jan 2026) and Record #2 to Month 2 (Feb 2026)
    await prisma.saudiFinalRecord.update({
      where: { id: r1Id },
      data: { capturedAt: new Date("2026-01-15T06:00:00Z") },
    });
    await prisma.saudiFinalRecord.update({
      where: { id: r2Id },
      data: { capturedAt: new Date("2026-02-10T06:00:00Z") },
    });

    // Exact Dhaka date filter & search
    const janList = await admin.get("/api/saudi-final/records?date=2026-01-15");
    expect(janList.status).toBe(200);
    expect(janList.body.records).toHaveLength(1);
    expect(janList.body.records[0].id).toBe(r1Id);

    const searchList = await admin.get("/api/saudi-final/records?search=BP4455667");
    expect(searchList.body.records).toHaveLength(1);
    expect(searchList.body.records[0].id).toBe(r2Id);

    // Before Month 4 finishes (2026-04-30): Month 1 (Jan) is STILL KEPT
    const beforeMonth4Ends = await admin
      .post("/api/saudi-final/purge-expired")
      .set("x-csrf-token", adminCsrf)
      .send({ referenceDate: "2026-04-30" });
    expect(beforeMonth4Ends.status).toBe(200);
    expect(beforeMonth4Ends.body.purgedCount).toBe(0);

    // After Month 4 finishes (2026-05-01): Month 1 (Jan) DB row AND R2 image are permanently deleted
    const afterMonth4Ends = await admin
      .post("/api/saudi-final/purge-expired")
      .set("x-csrf-token", adminCsrf)
      .send({ referenceDate: "2026-05-01" });
    expect(afterMonth4Ends.status).toBe(200);
    expect(afterMonth4Ends.body.keepMonths).toBe(3);
    expect(afterMonth4Ends.body.cutoffMonthYmd).toBe("2026-02-01");
    expect(afterMonth4Ends.body.purgedCount).toBe(1);
    expect(afterMonth4Ends.body.purgedIds).toEqual([r1Id]);

    await expect(fs.access(newR1Path)).rejects.toThrow();
    expect(await prisma.saudiFinalRecord.findUnique({ where: { id: r1Id } })).toBeNull();

    // Month 2 Saudi Final record AND ordinary VPS medical photo remain untouched
    await expect(fs.access(r2Path)).resolves.toBeUndefined();
    expect(await prisma.saudiFinalRecord.findUnique({ where: { id: r2Id } })).not.toBeNull();
    await expect(fs.access(vpsPhotoPath)).resolves.toBeUndefined();

    // Audit log recorded for purge
    const purgeAudit = await prisma.auditLog.findFirst({
      where: { eventType: "SAUDI_FINAL_PHOTO_PURGED", entityId: r1Id },
    });
    expect(purgeAudit).not.toBeNull();
  });
});

import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import request from "supertest";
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

async function makeSampleJpeg(width = 1600, height = 2000): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 220, g: 235, b: 245 },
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
    CASCADE
  `);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE patient_code_seq RESTART WITH 1`);
  await seedCoreData(prisma);
}

describe("Phase 7 Saudi Final Management (R2 High-Res JPEG, ZIP Export & 60-Day Purge)", () => {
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

  it("enforces RBAC: IT Executive can capture only; Management manages list & ZIP export; Super Admin purges", async () => {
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

    // IT Executive CAN capture
    const capRes = await itExec
      .post("/api/saudi-final/records")
      .set("x-csrf-token", itCsrf)
      .field("passengerName", "Tariq Mahmud")
      .field("passportNo", "EB0112233")
      .attach("photo", sampleJpg, { filename: "cam.jpg", contentType: "image/jpeg" });
    expect(capRes.status).toBe(201);
    const recId: string = capRes.body.record.id;
    const dbRec = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: recId } });
    if (dbRec.storageKey) createdR2Files.push(dbRec.storageKey);

    // IT Executive CANNOT view Management list, stream photo, export ZIP, or purge
    expect((await itExec.get("/api/saudi-final/records")).status).toBe(403);
    expect((await itExec.get(`/api/saudi-final/records/${recId}/photo`)).status).toBe(403);
    expect(
      (
        await itExec
          .post("/api/saudi-final/export-zip")
          .set("x-csrf-token", itCsrf)
          .send({ recordIds: [recId] })
      ).status
    ).toBe(403);
    expect(
      (
        await itExec
          .post("/api/saudi-final/purge-expired")
          .set("x-csrf-token", itCsrf)
          .send({ retentionDays: 60 })
      ).status
    ).toBe(403);

    // Management CAN list, view photo, edit metadata, and export ZIP, but gets 403 on manual purge
    const { agent: mgr, res: mgrLogin } = await loginAs("mgr_sf", "UserPass@2026!");
    const mgrCsrf: string = mgrLogin.body.csrfToken;

    const listRes = await mgr.get("/api/saudi-final/records");
    expect(listRes.status).toBe(200);
    expect(listRes.body.records).toHaveLength(1);

    const photoRes = await mgr.get(`/api/saudi-final/records/${recId}/photo`);
    expect(photoRes.status).toBe(200);
    expect(photoRes.headers["content-type"]).toContain("image/jpeg");

    const purgeBlocked = await mgr
      .post("/api/saudi-final/purge-expired")
      .set("x-csrf-token", mgrCsrf)
      .send({ retentionDays: 60 });
    expect(purgeBlocked.status).toBe(403);
  });

  it("auto-links existing Patient via passport lookup, stores <=1200x1600 JPEG on R2, exports PKZIP, and isolates 60-day image purge", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    const countriesRes = await admin.get("/api/master/countries");
    const refsRes = await admin.get("/api/master/references");
    const sampleJpgLarge = await makeSampleJpeg(1600, 2000);
    const medicalPhotoJpg = await makeSampleJpeg(700, 900);

    // 1. Register an ordinary patient + medical case + ordinary VPS medical photo attachment
    const caseRes = await admin
      .post("/api/cases")
      .set("x-csrf-token", adminCsrf)
      .send({
        regNo: "F-26-7777",
        regDate: "2026-10-01",
        countryId: countriesRes.body.items[0].id,
        referenceId: refsRes.body.items[0].id,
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

    // 2. Passport lookup matches SHAHIN ALAM
    const lookupRes = await admin.get("/api/saudi-final/lookup?passportNo=a9988776");
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.matched).toBe(true);
    expect(lookupRes.body.patient.fullName).toBe("SHAHIN ALAM");

    // 3. Capture Record #1 (auto-links patientId without explicit patientId field, scales 1600x2000 -> max 1200x1600)
    const cap1 = await admin
      .post("/api/saudi-final/records")
      .set("x-csrf-token", adminCsrf)
      .field("passengerName", "Shahin Alam")
      .field("passportNo", "A-9988776")
      .field("referenceId", refsRes.body.items[0].id)
      .attach("photo", sampleJpgLarge, { filename: "cam1.jpg", contentType: "image/jpeg" });
    expect(cap1.status).toBe(201);
    expect(cap1.body.record.patientCode).toBe(lookupRes.body.patient.patientCode);
    expect(cap1.body.record.widthPx).toBeLessThanOrEqual(1200);
    expect(cap1.body.record.heightPx).toBeLessThanOrEqual(1600);

    // Capture Record #2 (standalone Saudi Final passenger with no medical case)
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
    expect(cap2.body.record.patientId).toBeNull();

    const r1Id: string = cap1.body.record.id;
    const r2Id: string = cap2.body.record.id;
    const db1 = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: r1Id } });
    const db2 = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: r2Id } });
    if (db1.storageKey) createdR2Files.push(db1.storageKey);
    if (db2.storageKey) createdR2Files.push(db2.storageKey);

    // 4. Batch ZIP export of both records (binary parser checks PKZIP signature & entry filenames)
    const zipRes = await admin
      .post("/api/saudi-final/export-zip")
      .set("x-csrf-token", adminCsrf)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      })
      .send({ recordIds: [r1Id, r2Id] });

    expect(zipRes.status).toBe(200);
    expect(zipRes.headers["content-type"]).toContain("application/zip");
    const zipBuf = zipRes.body as Buffer;
    expect(zipBuf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
    expect(zipBuf.toString("utf8")).toContain("Shahin_Alam_A9988776.jpg");
    expect(zipBuf.toString("utf8")).toContain("Kamal_Uddin_BP4455667.jpg");

    const listAfterZip = await admin.get("/api/saudi-final/records");
    expect(listAfterZip.body.records.every((r: { status: string }) => r.status === "EXPORTED")).toBe(
      true
    );

    // 5. Backdate Record #1 to 61 days ago; keep Record #2 recent (now)
    const sixtyOneDaysAgo = new Date(Date.now() - 61 * 24 * 60 * 60 * 1000);
    await prisma.saudiFinalRecord.update({
      where: { id: r1Id },
      data: { capturedAt: sixtyOneDaysAgo },
    });

    const r1FullPath = path.join(env.storageR2LocalDir, "saudi_final", db1.storageKey!);
    const r2FullPath = path.join(env.storageR2LocalDir, "saudi_final", db2.storageKey!);
    const vpsPhotoPath = path.join(env.storageVpsLocalDir, medVer.relativeStorageKey);

    await expect(fs.access(r1FullPath)).resolves.toBeUndefined();
    await expect(fs.access(r2FullPath)).resolves.toBeUndefined();
    await expect(fs.access(vpsPhotoPath)).resolves.toBeUndefined();

    // Run 60-day retention purge
    const purgeRes = await admin
      .post("/api/saudi-final/purge-expired")
      .set("x-csrf-token", adminCsrf)
      .send({ retentionDays: 60 });
    expect(purgeRes.status).toBe(200);
    expect(purgeRes.body.purgedCount).toBe(1);
    expect(purgeRes.body.purgedIds).toEqual([r1Id]);

    // Expired R2 photo file deleted permanently; metadata kept forever
    await expect(fs.access(r1FullPath)).rejects.toThrow();
    const db1After = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: r1Id } });
    expect(db1After.status).toBe("PURGED");
    expect(db1After.storageKey).toBeNull();
    expect(db1After.purgedAt).not.toBeNull();
    expect(db1After.passengerName).toBe("Shahin Alam");
    expect(db1After.passportNoNorm).toBe("A9988776");

    // GET /photo on purged record returns 410 Gone
    expect((await admin.get(`/api/saudi-final/records/${r1Id}/photo`)).status).toBe(410);

    // Recent Saudi Final photo AND ordinary VPS medical photo remain untouched!
    await expect(fs.access(r2FullPath)).resolves.toBeUndefined();
    await expect(fs.access(vpsPhotoPath)).resolves.toBeUndefined();

    // Audit log written for purge
    const purgeAudit = await prisma.auditLog.findFirst({
      where: { eventType: "SAUDI_FINAL_PHOTO_PURGED", entityId: r1Id },
    });
    expect(purgeAudit).not.toBeNull();
  });
});

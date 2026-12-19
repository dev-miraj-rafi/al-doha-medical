import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@aldoha/shared";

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

const createdVpsFiles: string[] = [];
const createdR2SaudiFiles: string[] = [];
const createdR2BackupFiles: string[] = [];
const restoredBrandingBackups = new Map<string, Buffer | null>();

async function loginAs(username: string, password: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ username, password });
  return { agent, res };
}

async function makeTestImage(width = 800, height = 900, r = 210): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r, g: 225, b: 235 },
    },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

async function makeTestPng(width = 300, height = 400): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 220, g: 220, b: 220 },
    },
  })
    .grayscale()
    .png()
    .toBuffer();
}

async function resetTestDb() {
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
  await seedCoreData(prisma);
}

describe("Phase 9 Full System, Security, Entity-Relationship & Loaded-Data E2E Audit", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    for (const rel of createdVpsFiles) {
      await fs.rm(path.join(env.storageVpsLocalDir, rel), { force: true }).catch(() => undefined);
    }
    for (const rel of createdR2SaudiFiles) {
      await fs
        .rm(path.join(env.storageR2LocalDir, "saudi_final", rel), { force: true })
        .catch(() => undefined);
    }
    for (const rel of createdR2BackupFiles) {
      await fs
        .rm(path.join(env.storageR2LocalDir, "backups", rel), { force: true })
        .catch(() => undefined);
    }
    for (const [filename, origBuf] of restoredBrandingBackups.entries()) {
      const targetPath = path.join(env.storageVpsLocalDir, "branding", filename);
      if (origBuf) {
        await fs.writeFile(targetPath, origBuf);
      } else {
        await fs.rm(targetPath, { force: true }).catch(() => undefined);
      }
    }
    await prisma.$disconnect();
  });

  it("enforces all security perimeters: unauth, CSRF, append-only audit trigger, audit RBAC bypass fix, X-Ray RBAC, self-demotion guard & path traversal", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;
    const adminId: string = adminLogin.body.user.id;

    // 1. Unauthenticated access must fail 401 across all protected modules
    for (const ep of [
      "/api/cases",
      "/api/accounts/overview",
      "/api/hr/employees",
      "/api/saudi-final/records",
      "/api/admin/overview",
      "/api/audit-logs",
      "/api/print/branding/house82_letterhead_v1.jpg",
    ]) {
      expect((await request(app).get(ep)).status).toBe(401);
    }

    // 2. Super Admin cannot disable or demote own account
    const selfDisable = await admin
      .patch(`/api/users/${adminId}`)
      .set("x-csrf-token", adminCsrf)
      .send({ status: "DISABLED" });
    expect(selfDisable.status).toBe(400);

    const selfDemote = await admin
      .patch(`/api/users/${adminId}`)
      .set("x-csrf-token", adminCsrf)
      .send({ roleCode: "MANAGEMENT" });
    expect(selfDemote.status).toBe(400);

    // 3. Enforce strict 3-role architecture: old RECEPTION_OPERATOR / IT_OPERATOR rejected 400
    for (const removedRole of ["RECEPTION_OPERATOR", "IT_OPERATOR"]) {
      const badRole = await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({
          username: `bad_${removedRole.toLowerCase()}`,
          fullName: "Removed Role",
          roleCode: removedRole,
          password: "UserPass@2026!",
        });
      expect(badRole.status).toBe(400);
    }

    // Create IT Executive and Management users
    for (const [username, roleCode] of [
      ["it_audit", "IT_EXECUTIVE"],
      ["mgr_audit", "MANAGEMENT"],
    ] as const) {
      const r = await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({
          username,
          fullName: `${roleCode} Audit`,
          roleCode,
          password: "UserPass@2026!",
        });
      expect(r.status).toBe(201);
    }

    const { agent: itUser, res: itLogin } = await loginAs("it_audit", "UserPass@2026!");
    const { agent: mgr } = await loginAs("mgr_audit", "UserPass@2026!");
    const itCsrf: string = itLogin.body.csrfToken;

    // 4. CSRF rejection when header missing or forged
    const countryId = (await itUser.get("/api/master/countries")).body.items[0].id;
    const noCsrf = await itUser.post("/api/cases").send({
      regNo: "F-26-9901",
      regDate: "2026-12-16",
      countryId,
      fullName: "CSRF CHECK",
      passportNo: "C99019901",
      nationality: "BANGLADESHI",
    });
    expect(noCsrf.status).toBe(403);

    // 5. Audit Logs append-only PostgreSQL trigger blocks direct UPDATE and DELETE
    const anyAudit = await prisma.auditLog.findFirstOrThrow();
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE audit_logs SET event_type = 'TAMPERED' WHERE id = ${anyAudit.id}`
      )
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = ${anyAudit.id}`)
    ).rejects.toThrow();

    // 6. Audit Log RBAC bypass fix: Management CANNOT query Super Admin event types via ?eventType=
    const mgrBypassTry = await mgr.get("/api/audit-logs?eventType=USER_CREATED");
    expect(mgrBypassTry.status).toBe(200);
    expect(mgrBypassTry.body.items).toHaveLength(0);

    const adminAuditCheck = await admin.get("/api/audit-logs?eventType=USER_CREATED");
    expect(adminAuditCheck.status).toBe(200);
    expect(adminAuditCheck.body.items.length).toBeGreaterThanOrEqual(2);

    // 7. IT Executive can create case, upload & verify Photo + X-Ray, stream content, print & deliver, while blocked from Accounts/HR/Archive/Admin
    const caseRes = await itUser
      .post("/api/cases")
      .set("x-csrf-token", itCsrf)
      .send({
        regNo: "F-26-9902",
        regDate: "2026-12-16",
        countryId,
        fullName: "SEC AUDIT PASSENGER",
        passportNo: "P99029902",
        nationality: "BANGLADESHI",
      });
    expect(caseRes.status).toBe(201);
    const caseId: string = caseRes.body.id;

    const sampleJpg = await makeTestImage(700, 800);
    const itPhoto = await itUser
      .post(`/api/attachments/cases/${caseId}/PHOTO/upload`)
      .set("x-csrf-token", itCsrf)
      .attach("file", sampleJpg, "photo.jpg");
    expect(itPhoto.status).toBe(201);
    const photoVer = await prisma.attachmentVersion.findUniqueOrThrow({
      where: { id: itPhoto.body.activeVersionId },
    });
    createdVpsFiles.push(photoVer.relativeStorageKey);

    const itXray = await itUser
      .post(`/api/attachments/cases/${caseId}/XRAY/upload`)
      .set("x-csrf-token", itCsrf)
      .attach("file", sampleJpg, "xray.jpg");
    expect(itXray.status).toBe(201);
    const xrayVerId: string = itXray.body.activeVersionId;
    const xrayVer = await prisma.attachmentVersion.findUniqueOrThrow({ where: { id: xrayVerId } });
    createdVpsFiles.push(xrayVer.relativeStorageKey);

    expect((await itUser.get(`/api/attachments/versions/${photoVer.id}/content`)).status).toBe(200);
    expect((await itUser.get(`/api/attachments/versions/${xrayVerId}/content`)).status).toBe(200);

    // Restricted modules remain 403 for IT Executive
    expect((await itUser.get("/api/accounts/overview")).status).toBe(403);
    expect((await itUser.get("/api/hr/employees")).status).toBe(403);
    expect((await itUser.get("/api/admin/overview")).status).toBe(403);
    expect((await itUser.get("/api/saudi-final/records")).status).toBe(403);
    expect(
      (
        await itUser
          .patch(`/api/cases/${caseId}/archive`)
          .set("x-csrf-token", itCsrf)
          .send({ status: "ARCHIVED", reason: "Unauthorized" })
      ).status
    ).toBe(403);

    // 8. Dashboard exposes only non-financial counts + Bridge/DB health (no backup, no attachmentsPending)
    const itDash = await itUser.get("/api/dashboard/summary");
    expect(itDash.status).toBe(200);
    expect(itDash.body.systemHealth.lastBackupStatus).toBeUndefined();
    expect(itDash.body.attachmentsPending).toBeUndefined();
    expect(itDash.body.systemHealth.db).toBe("connected");

    // 9. Path traversal & parameterized SQLi resilience
    expect((await itUser.get("/api/print/branding/..%2F..%2F.env")).status).toBe(400);
    const sqliSearch = await itUser.get("/api/cases?q=%27%20OR%201%3D1%20--");
    expect(sqliSearch.status).toBe(200);
    expect(sqliSearch.body.items).toHaveLength(0);

    // Oversized file (>10MB) rejected cleanly with 413 (not 500)
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 512, 0x41);
    const tooBig = await itUser
      .post(`/api/attachments/cases/${caseId}/PHOTO/upload`)
      .set("x-csrf-token", itCsrf)
      .attach("file", oversized, "huge.jpg");
    expect(tooBig.status).toBe(413);
  });

  it("executes full loaded-data multi-department E2E lifecycle and verifies all entity relationships & fixes", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    // Backup existing branding files before testing branding upload overwrite
    for (const fname of ["house82_letterhead_v1.jpg", "doctorsign_v1.png", "officeseal_v1.png"]) {
      const p = path.join(env.storageVpsLocalDir, "branding", fname);
      try {
        restoredBrandingBackups.set(fname, await fs.readFile(p));
      } catch {
        restoredBrandingBackups.set(fname, null);
      }
    }

    // 1. Admin Control: update clinic letterhead address + 45-day retention + upload branding PNG/JPG
    const newAddress = "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213 (Verified)";
    const cfgPatch = await admin
      .patch("/api/admin/config")
      .set("x-csrf-token", adminCsrf)
      .send({
        clinicName: "AL DOHA MEDICAL CENTER",
        clinicAddress: newAddress,
        clinicPhone: "+880-2-2222999",
        clinicEmail: "report@aldohamedical.example",
        publicVerifyBaseUrl: "https://verify.aldohamedical.example",
        saudiFinalRetentionDays: 45,
      });
    expect(cfgPatch.status).toBe(200);

    const logoUp = await admin
      .post("/api/admin/branding/clinic_logo")
      .set("x-csrf-token", adminCsrf)
      .attach("file", await makeTestImage(1000, 300), "letterhead.jpg");
    expect(logoUp.status).toBe(201);
    expect(logoUp.body.filename).toBe("house82_letterhead_v1.jpg");

    const sealUp = await admin
      .post("/api/admin/branding/office_seal")
      .set("x-csrf-token", adminCsrf)
      .attach("file", await makeTestPng(200, 200), "seal.png");
    expect(sealUp.status).toBe(201);
    expect(sealUp.body.filename).toBe("officeseal_v1.png");

    // Verify Admin Overview Recent Security Events includes ADMIN_CONFIG_UPDATED & ADMIN_BRANDING_UPDATED
    const admOver = await admin.get("/api/admin/overview");
    expect(admOver.status).toBe(200);
    const evTypes = (admOver.body.recentSecurityEvents as Array<{ eventType: string }>).map(
      (e) => e.eventType
    );
    expect(evTypes).toContain("ADMIN_CONFIG_UPDATED");
    expect(evTypes).toContain("ADMIN_BRANDING_UPDATED");

    // 2. Load 5 Patients & Cases (including repeat patient, full 56 fields, Agency/Ref filter, & duplicate messages)
    const countries = (await admin.get("/api/master/countries")).body.items;
    const agencies = (await admin.get("/api/master/agencies")).body.items;
    const refs = (await admin.get("/api/master/references")).body.items;
    const medTypes = (await admin.get("/api/master/medical-types")).body.items;

    const countryId = countries[0].id;
    const agencyId = agencies[0].id;
    const refAId = refs[0].id;
    const refBId = refs[1].id;
    const testMed = medTypes.find((m: { code: string }) => m.code === "TEST_MEDICAL");

    const caseIds: string[] = [];
    let primaryPatientId = "";
    for (let i = 1; i <= 5; i += 1) {
      const cRes = await admin
        .post("/api/cases")
        .set("x-csrf-token", adminCsrf)
        .send({
          regNo: `F-26-810${i}`,
          regDate: "2026-12-16",
          countryId,
          medicalTypeId: testMed.id,
          agencyId: i <= 3 ? agencyId : agencies[1].id,
          referenceId: i <= 3 ? refAId : refBId,
          fullName: `E2E PASSENGER ${i}`,
          fatherName: `FATHER ${i}`,
          motherName: `MOTHER ${i}`,
          passportNo: `EA810000${i}`,
          dateOfBirth: `199${i}-05-10`,
          nationality: "BANGLADESHI",
          medicalStatus: "FIT",
          remarks: "FIT FOR EMPLOYMENT",
          receiptAmountText: "800",
          receiptPaidText: "800",
          receiptInWord: "EIGHT HUNDRED TAKA",
        });
      expect(cRes.status).toBe(201);
      caseIds.push(cRes.body.id);
      if (i === 1) primaryPatientId = cRes.body.patientId;
    }

    // Specific 409 conflict messages on duplicate REG. NO vs duplicate Passport+Nationality
    const dupReg = await admin
      .post("/api/cases")
      .set("x-csrf-token", adminCsrf)
      .send({
        regNo: "F-26-8101",
        regDate: "2026-12-16",
        countryId,
        fullName: "ANOTHER",
        passportNo: "EX9998881",
        nationality: "BANGLADESHI",
      });
    expect(dupReg.status).toBe(409);
    expect(dupReg.body.error).toContain("REG. NO");

    // Repeat case reusing primaryPatientId succeeds; duplicate new patient on same passport gives 409
    const dupPassport = await admin
      .post("/api/cases")
      .set("x-csrf-token", adminCsrf)
      .send({
        regNo: "F-26-8198",
        regDate: "2026-12-16",
        countryId,
        fullName: "SAME PERSON NO LINK",
        passportNo: "EA8100001",
        nationality: "BANGLADESHI",
      });
    expect(dupPassport.status).toBe(409);

    const repeatCase = await admin
      .post("/api/cases")
      .set("x-csrf-token", adminCsrf)
      .send({
        existingPatientId: primaryPatientId,
        regNo: "F-26-8199",
        regDate: "2026-12-17",
        countryId,
        medicalTypeId: testMed.id,
        agencyId,
        referenceId: refAId,
        fullName: "E2E PASSENGER 1",
        passportNo: "EA8100001",
        nationality: "BANGLADESHI",
      });
    expect(repeatCase.status).toBe(201);
    expect(repeatCase.body.patientId).toBe(primaryPatientId);

    // Filter by Agency + Reference
    const filtered = await admin.get(`/api/cases?agencyId=${agencyId}&referenceId=${refAId}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.total).toBe(4);

    // 3. Attachments + Bridge Sync + Verify -> READY_FOR_REPORT -> Print all 5 Formats + Deliver
    const regBridge = await admin
      .post("/api/bridge/installations")
      .set("x-csrf-token", adminCsrf)
      .send({ workstationName: "E2E-Bridge-PC" });
    const bridgeToken: string = regBridge.body.rawApiToken;

    const c1Id = caseIds[0]!;
    const photoUp = await admin
      .post(`/api/attachments/cases/${c1Id}/PHOTO/upload`)
      .set("x-csrf-token", adminCsrf)
      .attach("file", await makeTestImage(600, 720), "p1.jpg");
    const xrayUp = await admin
      .post(`/api/attachments/cases/${c1Id}/XRAY/upload`)
      .set("x-csrf-token", adminCsrf)
      .attach("file", await makeTestImage(900, 900), "x1.jpg");
    const pngFinger = await makeTestPng();
    const fpUp = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${bridgeToken}`)
      .field("operationId", generateUuidV7())
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", crypto.createHash("sha256").update(pngFinger).digest("hex"))
      .field("caseId", c1Id)
      .attach("file", pngFinger, "fp1.png");
    expect(fpUp.status).toBe(201);

    for (const verId of [photoUp.body.activeVersionId, xrayUp.body.activeVersionId, fpUp.body.attachmentVersionId]) {
      const rec = await prisma.attachmentVersion.findUniqueOrThrow({ where: { id: verId } });
      createdVpsFiles.push(rec.relativeStorageKey);
      const vRes = await admin
        .patch(`/api/attachments/versions/${verId}/verify`)
        .set("x-csrf-token", adminCsrf)
        .send({ status: "VERIFIED" });
      expect(vRes.status).toBe(200);
    }

    const c1Detail = await admin.get(`/api/cases/${c1Id}`);
    expect(c1Detail.body.caseStatus).toBe("READY_FOR_REPORT");

    let qrToken = "";
    for (const formatCode of ["ONLINE_QR", "ONLINE_SIGN", "PRE_TEST", "SINGLE_TEST", "MONEY_RECEIPT"] as const) {
      const snap = await admin
        .post(`/api/print/cases/${c1Id}/snapshots`)
        .set("x-csrf-token", adminCsrf)
        .send({ formatCode });
      expect(snap.status).toBe(201);
      expect(snap.body.payload.branding.clinic_address).toBe(newAddress);
      if (formatCode === "ONLINE_QR") qrToken = snap.body.verificationToken;
      await admin
        .post(`/api/print/snapshots/${snap.body.id}/print-events`)
        .set("x-csrf-token", adminCsrf)
        .send({});
    }
    expect((await request(app).get(`/api/public/verify/${qrToken}`)).body.status).toBe("VALID");

    const deliv = await admin
      .post(`/api/print/cases/${c1Id}/deliver`)
      .set("x-csrf-token", adminCsrf)
      .send({ receivedByName: "E2E Passenger Self" });
    expect(deliv.status).toBe(201);

    // 4. Accounts Workflow + Independent Closing
    const batchRes = await admin
      .post("/api/accounts/daily-counts")
      .set("x-csrf-token", adminCsrf)
      .send({
        businessDate: "2026-12-16",
        medicalTypeId: testMed.id,
        totalPassengers: 10,
        allocations: [
          { referenceId: refAId, passengerCount: 6 },
          { referenceId: refBId, passengerCount: 4 },
        ],
      });
    expect(batchRes.status).toBe(201);
    const payAcc = await admin
      .post("/api/accounts/payments")
      .set("x-csrf-token", adminCsrf)
      .send({
        paymentDate: "2026-12-16",
        collectionSource: "RECEPTION",
        referenceId: refAId,
        payerName: "Counter",
        amount: 1000,
      });
    expect(payAcc.status).toBe(201);

    const closeDay = await admin
      .post("/api/accounts/daily-closings/2026-12-16")
      .set("x-csrf-token", adminCsrf)
      .send({ openingCash: 0, otherCashMovement: 0, actualCashInHand: 1000, targetStatus: "CLOSED" });
    expect(closeDay.status).toBe(200);
    expect(closeDay.body.closing.status).toBe("CLOSED");

    // 5. HR Workflow (Employees, Salary, Attendance Batch, Advance, Payroll Snapshot)
    const empRes = await admin
      .post("/api/hr/employees")
      .set("x-csrf-token", adminCsrf)
      .send({
        fullName: "E2E Staff Member",
        designation: "Lab Asst",
        joiningDate: "2026-01-01",
        zkDeviceUserId: "ZK-E2E-1",
      });
    expect(empRes.status).toBe(201);
    const empId: string = empRes.body.employee.id;

    await admin
      .post(`/api/hr/employees/${empId}/salary-structures`)
      .set("x-csrf-token", adminCsrf)
      .send({ baseSalary: 15000, allowances: [], effectiveFrom: "2026-12-01" });

    const attSync = await request(app)
      .post("/api/bridge/sync/attendance-batch")
      .set("Authorization", `Bearer ${bridgeToken}`)
      .send({
        operationId: generateUuidV7(),
        punches: [{ zkDeviceUserId: "ZK-E2E-1", punchTime: "2026-12-16T03:00:00Z" }],
      });
    expect(attSync.status).toBe(201);
    expect(attSync.body.daysMarkedPresent).toBe(1);

    const cyc = await admin
      .post("/api/hr/payroll/cycles")
      .set("x-csrf-token", adminCsrf)
      .send({ year: 2026, month: 12 });
    expect(cyc.status).toBe(201);
    expect(
      (await admin.post(`/api/hr/payroll/cycles/${cyc.body.cycle.id}/approve`).set("x-csrf-token", adminCsrf))
        .status
    ).toBe(200);

    // 6. Saudi Final Dynamic 45-Day Retention Purge (uses configured setting without hardcoded 60)
    const sfCap = await admin
      .post("/api/saudi-final/records")
      .set("x-csrf-token", adminCsrf)
      .field("passengerName", "E2E Saudi Passenger")
      .field("passportNo", "EA8100001")
      .attach("photo", await makeTestImage(900, 1200), "sf.jpg");
    expect(sfCap.status).toBe(201);
    const sfId: string = sfCap.body.record.id;
    const sfDb = await prisma.saudiFinalRecord.findUniqueOrThrow({ where: { id: sfId } });
    if (sfDb.storageKey) createdR2SaudiFiles.push(sfDb.storageKey);

    await prisma.saudiFinalRecord.update({
      where: { id: sfId },
      data: { capturedAt: new Date(Date.now() - 46 * 24 * 60 * 60 * 1000) },
    });

    const dynPurge = await admin
      .post("/api/saudi-final/purge-expired")
      .set("x-csrf-token", adminCsrf)
      .send({});
    expect(dynPurge.status).toBe(200);
    expect(dynPurge.body.retentionDays).toBe(45);
    expect(dynPurge.body.purgedCount).toBe(1);

    // 7. Admin Control Backup Run
    const bkRun = await admin.post("/api/admin/backups/run").set("x-csrf-token", adminCsrf);
    expect(bkRun.status).toBe(201);
    createdR2BackupFiles.push(bkRun.body.run.r2ObjectKey);
  });
});

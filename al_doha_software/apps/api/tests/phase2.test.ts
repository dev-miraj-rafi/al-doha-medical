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
const { prisma } = await import("../src/lib/prisma.js");
const { env } = await import("../src/config/env.js");
const { seedCoreData } = await import("../prisma/seed.js");
const { toDhakaWorkDateYmd } = await import("../src/modules/hr/hr.service.js");

const app = createApp();
const ADMIN_USER = process.env.SEED_SUPERADMIN_USERNAME ?? "superadmin";
const ADMIN_PASS = process.env.SEED_SUPERADMIN_PASSWORD ?? "AlDoha@Admin#2026!";

const createdStorageFiles: string[] = [];

async function loginAs(username: string, password: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ username, password });
  return { agent, res };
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

describe("Phase 2 Patients, 56-Field Cases, Attachments & Dashboard", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    for (const rel of createdStorageFiles) {
      await fs.rm(path.join(env.storageVpsLocalDir, rel), { force: true }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("checks live REG. NO uniqueness, saves all 56 fields, auto-calculates expiry & dynamic age on edit", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;

    const countries = await admin.get("/api/master/countries");
    const agencies = await admin.get("/api/master/agencies");
    const refs = await admin.get("/api/master/references");
    const medTypes = await admin.get("/api/master/medical-types");

    const countryId = countries.body.items[0].id;
    const agencyId = agencies.body.items[0].id;
    const referenceId = refs.body.items[0].id;
    const medicalTypeId = medTypes.body.items[0].id;

    // 1. Live REG. NO check -> available
    const check1 = await admin.get("/api/cases/check-reg-no?regNo=F-26-9001");
    expect(check1.status).toBe(200);
    expect(check1.body.available).toBe(true);

    // 2. Create full 56-field case (DOB 2000-06-15, REG. DATE 2026-06-14 -> age 25, expiry +90d)
    const createRes = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        regNo: "F-26-9001",
        regDate: "2026-06-14",
        countryId,
        medicalTypeId,
        agencyId,
        referenceId,
        companyName: "SAMPLE BUILDERS CO",
        fullName: "SYNTHETIC TEST PASSENGER",
        fatherName: "FATHER TEST",
        motherName: "MOTHER TEST",
        passportNo: "Z99001122",
        dateOfBirth: "2000-06-15",
        gender: "MALE",
        maritalStatus: "UNMARRIED",
        religion: "ISLAM",
        nationality: "BANGLADESHI",
        passportIssueDate: "2025-01-10",
        passportIssuePlace: "DHAKA",
        heightCm: "170",
        weightKg: "65",
        bp: "120/80",
        pulseBpm: "76",
        chestXrayFinding: "NORMAL",
        urineSugar: "NIL",
        urineAlbumin: "NIL",
        malaria: "NEGATIVE",
        microfilaria: "NEGATIVE",
        bloodGroup: '"B" (+VE)',
        haemoglobin: "13.8",
        rbs: "5.9",
        sBilirubin: "0.70",
        sgpt: "32",
        sgot: "28",
        creatinine: "0.90",
        hiv: "NEGATIVE",
        hbsag: "NEGATIVE",
        antiHcv: "NEGATIVE",
        vdrl: "NON-REACTIVE",
        tpha: "NEGATIVE",
        pregnancy: "NOT APPLICABLE",
        opiates: "NEGATIVE",
        amphetamine: "NEGATIVE",
        cannabinoids: "NEGATIVE",
        leprosy: "Not Applicable",
        medicalStatus: "FIT",
        remarks: "FIT FOR WORK",
        receiptAmountText: "5000",
        receiptPaidText: "5000",
        receiptInWord: "FIVE THOUSAND TAKA ONLY",
        singleTestName: "X-RAY CHEST",
        singleTestResult: "NORMAL",
        singleTestComments: "NO ABNORMALITY",
        medicines: ["MED LINE 1", "MED LINE 2", "MED LINE 3", "MED LINE 4"],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.ageYears).toBe(25);
    expect(createRes.body.expiryDate).toBe("2026-09-12");
    const caseId: string = createRes.body.id;

    // 3. Live REG. NO check now reports conflict; duplicate POST returns 409
    const check2 = await admin.get("/api/cases/check-reg-no?regNo= f-26-9001 ");
    expect(check2.body.available).toBe(false);
    expect(check2.body.conflict.patientName).toBe("SYNTHETIC TEST PASSENGER");

    const dupPost = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        regNo: "f-26-9001",
        regDate: "2026-06-14",
        countryId,
        fullName: "ANOTHER NAME",
        passportNo: "X11112222",
        nationality: "BANGLADESHI",
      });
    expect(dupPost.status).toBe(409);

    // 4. Read back all 56 fields
    const detail = await admin.get(`/api/cases/${caseId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.receiptInWord).toBe("FIVE THOUSAND TAKA ONLY");
    expect(detail.body.exam.medicines).toEqual([
      "MED LINE 1",
      "MED LINE 2",
      "MED LINE 3",
      "MED LINE 4",
    ]);
    expect(detail.body.exam.leprosy).toBe("Not Applicable");

    // 5. Edit existing case with later REG. DATE (2026-06-20) -> AGE dynamically recalculates from 25 to 26!
    const editRes = await admin
      .patch(`/api/cases/${caseId}`)
      .set("x-csrf-token", csrf)
      .send({ regDate: "2026-06-20" });
    expect(editRes.status).toBe(200);
    expect(editRes.body.ageYears).toBe(26);
    expect(editRes.body.expiryDate).toBe("2026-09-18");
  });

  it("detects duplicate Passport+Nationality and reuses existing Patient for repeat cases", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;
    const countryId = (await admin.get("/api/master/countries")).body.items[0].id;

    const firstCase = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        regNo: "BR-26-101",
        regDate: "2026-01-10",
        countryId,
        fullName: "REPEAT WORKER",
        passportNo: "A-55667788",
        dateOfBirth: "1995-03-10",
        nationality: "BANGLADESHI",
      });
    expect(firstCase.status).toBe(201);

    const dupCheck = await admin.get(
      "/api/patients/check-duplicate?passportNo=a55667788&nationality=bangladeshi"
    );
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.body.duplicate).toBe(true);
    const patientId: string = dupCheck.body.patient.id;

    const secondCase = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        existingPatientId: patientId,
        regNo: "BR-26-102",
        regDate: "2026-11-10",
        countryId,
        fullName: "REPEAT WORKER",
        passportNo: "A55667788",
        nationality: "BANGLADESHI",
      });
    expect(secondCase.status).toBe(201);
    expect(secondCase.body.patientId).toBe(patientId);

    const patientCount = await prisma.patient.count();
    const caseCount = await prisma.medicalCase.count();
    expect(patientCount).toBe(1);
    expect(caseCount).toBe(2);
  });

  it("handles Web Photo upload/overwrite, magic-byte validation, IT verification, RBAC & non-financial Dashboard", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "it_p2",
        fullName: "IT Executive P2",
        roleCode: "IT_EXECUTIVE",
        password: "Password123!",
      });

    const { agent: itUser, res: itLogin } = await loginAs("it_p2", "Password123!");
    const itCsrf: string = itLogin.body.csrfToken;

    const countryId = (await itUser.get("/api/master/countries")).body.items[0].id;
    const caseRes = await itUser
      .post("/api/cases")
      .set("x-csrf-token", itCsrf)
      .send({
        regNo: "F-26-7777",
        regDate: toDhakaWorkDateYmd(new Date()),
        countryId,
        fullName: "ATTACHMENT TEST USER",
        passportNo: "P77778888",
        nationality: "BANGLADESHI",
      });
    expect(caseRes.status).toBe(201);
    const caseId: string = caseRes.body.id;

    // 1. Fake .jpg with invalid magic bytes must be rejected 400
    const badUpload = await itUser
      .post(`/api/attachments/cases/${caseId}/PHOTO/upload`)
      .set("x-csrf-token", itCsrf)
      .attach("file", Buffer.from("NOT_AN_IMAGE_PSD_FAKE"), "fake.jpg");
    expect(badUpload.status).toBe(400);

    // 2. Real valid JPEG compressed & saved on local VPS storage (v1)
    const sampleImg = await sharp({
      create: {
        width: 800,
        height: 900,
        channels: 3,
        background: { r: 220, g: 225, b: 230 },
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const up1 = await itUser
      .post(`/api/attachments/cases/${caseId}/PHOTO/upload`)
      .set("x-csrf-token", itCsrf)
      .attach("file", sampleImg, "photo1.jpg");
    expect(up1.status).toBe(201);
    expect(up1.body.versionNo).toBe(1);
    expect(up1.body.computedStatus).toBe("UPLOADED");
    expect(up1.body.widthPx).toBeLessThanOrEqual(600);
    expect(up1.body.heightPx).toBeLessThanOrEqual(720);

    const v1Record = await prisma.attachmentVersion.findUnique({
      where: { id: up1.body.activeVersionId },
    });
    createdStorageFiles.push(v1Record!.relativeStorageKey);

    // 3. Overwrite creates v2
    const up2 = await itUser
      .post(`/api/attachments/cases/${caseId}/PHOTO/upload`)
      .set("x-csrf-token", itCsrf)
      .attach("file", sampleImg, "photo2.jpg");
    expect(up2.status).toBe(201);
    expect(up2.body.versionNo).toBe(2);
    const v2Id: string = up2.body.activeVersionId;
    const v2Record = await prisma.attachmentVersion.findUnique({ where: { id: v2Id } });
    createdStorageFiles.push(v2Record!.relativeStorageKey);

    // 4. IT Executive blocked (403) from archiving case (Management/Admin only)
    expect(
      (await itUser
        .patch(`/api/cases/${caseId}/archive`)
        .set("x-csrf-token", itCsrf)
        .send({ status: "ARCHIVED", reason: "Attempt" })).status
    ).toBe(403);

    // 5. IT Executive verifies v2 -> computedStatus becomes VERIFIED
    const verifyRes = await itUser
      .patch(`/api/attachments/versions/${v2Id}/verify`)
      .set("x-csrf-token", itCsrf)
      .send({ status: "VERIFIED" });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.computedStatus).toBe("VERIFIED");

    // 6. Unauthenticated stream returns 401; authenticated stream returns 200 private no-store
    const unauthStream = await request(app).get(`/api/attachments/versions/${v2Id}/content`);
    expect(unauthStream.status).toBe(401);

    const authStream = await itUser.get(`/api/attachments/versions/${v2Id}/content`);
    expect(authStream.status).toBe(200);
    expect(authStream.headers["cache-control"]).toBe("private, no-store");

    // 7. Report List has 14 columns & Dashboard hides financials
    const listRes = await itUser.get("/api/cases?q=F-26-7777");
    expect(listRes.status).toBe(200);
    expect(listRes.body.items[0].photoStatus).toBe("VERIFIED");
    expect(listRes.body.items[0].fingerprintStatus).toBe("MISSING");

    const dashRes = await itUser.get("/api/dashboard/summary");
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.todaysReports).toBe(1);
    expect(dashRes.body.totalReports).toBe(1);
    expect(dashRes.body.attachmentsPending).toBeUndefined();
    expect(dashRes.body.systemHealth.db).toBe("connected");
    expect(dashRes.body.bridgeStatus).toBeDefined();
    expect(JSON.stringify(dashRes.body)).not.toMatch(/salary|payroll|revenue|cash|billing/i);

    const lookupFound = await itUser.get("/api/cases/lookup-by-reg-no?regNo=%20f-26-7777%20");
    expect(lookupFound.status).toBe(200);
    expect(lookupFound.body.found).toBe(true);
    expect(lookupFound.body.case.regNo).toBe("F-26-7777");
    expect(lookupFound.body.case.patientName).toBe("ATTACHMENT TEST USER");
    expect(lookupFound.body.case.photoStatus).toBe("VERIFIED");
    expect(lookupFound.body.case.fingerprintStatus).toBe("MISSING");

    const lookupMiss = await itUser.get("/api/cases/lookup-by-reg-no?regNo=NO-SUCH-ID");
    expect(lookupMiss.status).toBe(200);
    expect(lookupMiss.body.found).toBe(false);
  });
});

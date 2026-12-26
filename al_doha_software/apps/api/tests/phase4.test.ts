import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/aldoha_test?schema=public";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = TEST_DB_URL;

const { createApp } = await import("../src/app.js");
const { prisma } = await import("../src/lib/prisma.js");
const { seedCoreData } = await import("../prisma/seed.js");

const app = createApp();
const ADMIN_USER = process.env.SEED_SUPERADMIN_USERNAME ?? "superadmin";
const ADMIN_PASS = process.env.SEED_SUPERADMIN_PASSWORD ?? "AlDoha@Admin#2026!";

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

describe("Phase 4 Five Blank-A4 Print Formats, Snapshots, Delivery & Public Verify", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces print workflows for IT Executive, allows non-blocking snapshots, freezes historical data & separates print from delivery", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "it_p4",
        fullName: "IT Executive P4",
        roleCode: "IT_EXECUTIVE",
        password: "Password123!",
      });

    const { agent: itUser, res: itLogin } = await loginAs("it_p4", "Password123!");
    const itCsrf: string = itLogin.body.csrfToken;

    const countryId = (await itUser.get("/api/master/countries")).body.items[0].id;
    const caseRes = await itUser
      .post("/api/cases")
      .set("x-csrf-token", itCsrf)
      .send({
        regNo: "F-26-4040",
        regDate: "2026-12-16",
        countryId,
        fullName: "ORIGINAL PASSENGER NAME",
        fatherName: "FATHER NAME",
        passportNo: "P40404040",
        dateOfBirth: "1998-05-10",
        nationality: "BANGLADESHI",
        medicalStatus: "FIT",
        remarks: "FIT FOR WORK",
        leprosy: "NEGATIVE",
        receiptAmountText: "3500",
        receiptInWord: "THREE THOUSAND FIVE HUNDRED TAKA",
      });
    expect(caseRes.status).toBe(201);
    const caseId: string = caseRes.body.id;

    // 1. IT Executive issues ONLINE_QR & MONEY_RECEIPT even with missing attachments (D-06)
    const itOnline = await itUser
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", itCsrf)
      .send({ formatCode: "ONLINE_QR" });
    expect(itOnline.status).toBe(201);
    const qrSnapId: string = itOnline.body.id;
    const qrToken: string = itOnline.body.verificationToken;

    const itReceipt = await itUser
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", itCsrf)
      .send({ formatCode: "MONEY_RECEIPT" });
    expect(itReceipt.status).toBe(201);
    expect(itReceipt.body.payload.case.receipt.amount).toBe("3500");

    // 2. IT Executive issues ONLINE_SIGN with House-82 + sign/seal keys + leprosy
    const itSigned = await itUser
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", itCsrf)
      .send({ formatCode: "ONLINE_SIGN" });
    expect(itSigned.status).toBe(201);
    expect(itSigned.body.payload.branding.clinic_address).toContain("House-82");
    expect(itSigned.body.payload.branding.doctor_sign_key).toBe("doctorsign_v1.png");
    expect(itSigned.body.payload.vitals_and_lab.leprosy).toBe("NEGATIVE");

    // 3. Edit case later -> historical snapshot v1 remains immutable!
    await itUser
      .patch(`/api/cases/${caseId}`)
      .set("x-csrf-token", itCsrf)
      .send({ fullName: "EDITED NEW NAME", remarks: "CHANGED REMARKS" });

    const reprintSnap = await itUser.get(`/api/print/snapshots/${qrSnapId}`);
    expect(reprintSnap.status).toBe(200);
    expect(reprintSnap.body.payload.patient.full_name).toBe("ORIGINAL PASSENGER NAME");
    expect(reprintSnap.body.payload.case.remarks).toBe("FIT FOR WORK");

    // 4. Opening snapshot keeps caseStatus PENDING until final Print button is clicked!
    const listBeforePrint = await itUser.get("/api/cases?q=F-26-4040");
    expect(listBeforePrint.body.items[0].caseStatus).toBe("PENDING");

    // 5. Clicking final Print posts print-events and marks report DELIVERED
    const printEv = await itUser
      .post(`/api/print/snapshots/${qrSnapId}/print-events`)
      .set("x-csrf-token", itCsrf)
      .send({});
    expect(printEv.status).toBe(201);
    expect(printEv.body.isReprint).toBe(false);
    expect(printEv.body.caseStatus).toBe("DELIVERED");

    const listAfterPrint = await itUser.get("/api/cases?q=F-26-4040");
    expect(listAfterPrint.body.items[0].caseStatus).toBe("DELIVERED");

    const dash = await itUser.get("/api/dashboard/summary");
    expect(dash.body.deliveredReports).toBe(1);
    expect(dash.body.pendingReports).toBe(0);

    // 6. Public Verify API exposes minimal fields only; unknown token returns NOT_FOUND
    const verifyValid = await request(app).get(`/api/public/verify/${qrToken}`);
    expect(verifyValid.status).toBe(200);
    expect(verifyValid.body.status).toBe("VALID");
    expect(verifyValid.body.reg_no).toBe("F-26-4040");
    expect(verifyValid.body.patient_name).toBe("ORIGINAL PASSENGER NAME");
    expect(verifyValid.body.receipt).toBeUndefined();
    expect(verifyValid.body.caseId).toBeUndefined();
    expect(verifyValid.body.patientId).toBeUndefined();

    const verifyMissing = await request(app).get(
      "/api/public/verify/unknown_nonexistent_token_123456"
    );
    expect(verifyMissing.status).toBe(200);
    expect(verifyMissing.body.status).toBe("NOT_FOUND");

    // 7. Branding asset requires auth
    expect(
      (await request(app).get("/api/print/branding/house82_letterhead_v1.jpg")).status
    ).toBe(401);
    expect(
      (await itUser.get("/api/print/branding/house82_letterhead_v1.jpg")).status
    ).toBe(200);

    // 8. Public Report Check (Single box: Passport OR Medical ID) enforces EM* -> ONLINE_SIGN and non-EM -> ONLINE_QR
    const byIdCheck = await request(app)
      .post("/api/public/report-check")
      .send({ query: "f-26-4040" });
    expect(byIdCheck.status).toBe(200);
    expect(byIdCheck.body.found).toBe(true);
    expect(byIdCheck.body.reportFormat).toBe("ONLINE_QR");
    expect(byIdCheck.body.medical_status).toBe("FIT");
    expect(byIdCheck.body.media.letterheadUrl).toContain("/api/public/media/");
    expect(byIdCheck.body.media.doctorSignUrl).toBeNull();
    expect(byIdCheck.body.media.officeSealUrl).toBeNull();
    expect(byIdCheck.body.report.case.receipt).toBeUndefined();

    // Search by Passport Number alone returns the same report cleanly
    const byPassportCheck = await request(app)
      .post("/api/public/report-check")
      .send({ query: "p40404040" });
    expect(byPassportCheck.status).toBe(200);
    expect(byPassportCheck.body.found).toBe(true);
    expect(byPassportCheck.body.reg_no).toBe("F-26-4040");
    expect(byPassportCheck.body.reportFormat).toBe("ONLINE_QR");

    // Unknown ID/Passport returns NOT_FOUND
    const unknownCheck = await request(app)
      .post("/api/public/report-check")
      .send({ query: "UNKNOWN999999" });
    expect(unknownCheck.status).toBe(200);
    expect(unknownCheck.body.found).toBe(false);
    expect(unknownCheck.body.status).toBe("NOT_FOUND");

    // Case starting with 'EM' returns ONLINE_SIGN with signed doctor signature & seal URLs
    const emCaseRes = await itUser
      .post("/api/cases")
      .set("x-csrf-token", itCsrf)
      .send({
        regNo: "EM-26-1230",
        regDate: "2026-12-16",
        countryId,
        fullName: "EM SIGNED PATIENT",
        passportNo: "EM12301230",
        nationality: "BANGLADESHI",
        medicalStatus: "FIT",
      });
    expect(emCaseRes.status).toBe(201);

    const emCheck = await request(app)
      .post("/api/public/report-check")
      .send({ query: "em-26-1230" });
    expect(emCheck.status).toBe(200);
    expect(emCheck.body.found).toBe(true);
    expect(emCheck.body.reportFormat).toBe("ONLINE_SIGN");
    expect(emCheck.body.media.doctorSignUrl).toContain("/api/public/media/");
    expect(emCheck.body.media.officeSealUrl).toContain("/api/public/media/");

    // Signed letterhead media URL works; tampered media token is rejected (403)
    expect((await request(app).get(emCheck.body.media.letterheadUrl)).status).toBe(200);
    expect((await request(app).get("/api/public/media/tampered.signature")).status).toBe(403);
  });
});

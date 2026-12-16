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

  it("enforces format RBAC, allows non-blocking snapshots, freezes historical data & separates print from delivery", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "rec_p4",
        fullName: "Reception P4",
        roleCode: "RECEPTION_OPERATOR",
        password: "Password123!",
      });
    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "it_p4",
        fullName: "IT P4",
        roleCode: "IT_OPERATOR",
        password: "Password123!",
      });

    const { agent: rec, res: recLogin } = await loginAs("rec_p4", "Password123!");
    const { agent: itUser, res: itLogin } = await loginAs("it_p4", "Password123!");
    const recCsrf: string = recLogin.body.csrfToken;
    const itCsrf: string = itLogin.body.csrfToken;

    const countryId = (await rec.get("/api/master/countries")).body.items[0].id;
    const caseRes = await rec
      .post("/api/cases")
      .set("x-csrf-token", recCsrf)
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

    // 1. Reception blocked (403) on ONLINE_SIGN
    const recSigned = await rec
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", recCsrf)
      .send({ formatCode: "ONLINE_SIGN" });
    expect(recSigned.status).toBe(403);

    // 2. Reception allowed on ONLINE_QR, PRE_TEST, SINGLE_TEST, MONEY_RECEIPT even with missing attachments (D-06)
    const recOnline = await rec
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", recCsrf)
      .send({ formatCode: "ONLINE_QR" });
    expect(recOnline.status).toBe(201);
    const qrSnapId: string = recOnline.body.id;
    const qrToken: string = recOnline.body.verificationToken;

    const recReceipt = await rec
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", recCsrf)
      .send({ formatCode: "MONEY_RECEIPT" });
    expect(recReceipt.status).toBe(201);
    expect(recReceipt.body.payload.case.receipt.amount).toBe("3500");

    // 3. IT issues ONLINE_SIGN with House-82 + sign/seal keys + leprosy
    const itSigned = await itUser
      .post(`/api/print/cases/${caseId}/snapshots`)
      .set("x-csrf-token", itCsrf)
      .send({ formatCode: "ONLINE_SIGN" });
    expect(itSigned.status).toBe(201);
    expect(itSigned.body.payload.branding.clinic_address).toContain("House-82");
    expect(itSigned.body.payload.branding.doctor_sign_key).toBe("doctorsign_v1.png");
    expect(itSigned.body.payload.vitals_and_lab.leprosy).toBe("NEGATIVE");

    // 4. Edit case later -> historical snapshot v1 remains immutable!
    await rec
      .patch(`/api/cases/${caseId}`)
      .set("x-csrf-token", recCsrf)
      .send({ fullName: "EDITED NEW NAME", remarks: "CHANGED REMARKS" });

    const reprintSnap = await rec.get(`/api/print/snapshots/${qrSnapId}`);
    expect(reprintSnap.status).toBe(200);
    expect(reprintSnap.body.payload.patient.full_name).toBe("ORIGINAL PASSENGER NAME");
    expect(reprintSnap.body.payload.case.remarks).toBe("FIT FOR WORK");

    // 5. Print event transitions ISSUED -> PRINTED (never auto-marks DELIVERED)
    const printEv = await rec
      .post(`/api/print/snapshots/${qrSnapId}/print-events`)
      .set("x-csrf-token", recCsrf)
      .send({});
    expect(printEv.status).toBe(201);
    expect(printEv.body.isReprint).toBe(false);

    const listAfterPrint = await rec.get("/api/cases?q=F-26-4040");
    expect(listAfterPrint.body.items[0].caseStatus).toBe("PRINTED");
    expect(listAfterPrint.body.items[0].deliveryStatus).toBe("PENDING");

    // 6. Explicit Delivery sets DELIVERED and updates Dashboard deliveredReports
    const deliverRes = await rec
      .post(`/api/print/cases/${caseId}/deliver`)
      .set("x-csrf-token", recCsrf)
      .send({ receivedByName: "Passenger Self", receiverPhone: "01700000000" });
    expect(deliverRes.status).toBe(201);
    expect(deliverRes.body.caseStatus).toBe("DELIVERED");

    const dash = await rec.get("/api/dashboard/summary");
    expect(dash.body.deliveredReports).toBe(1);

    // 7. Public Verify API exposes minimal fields only; unknown token returns NOT_FOUND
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

    // 8. Branding asset requires auth
    expect(
      (await request(app).get("/api/print/branding/house82_letterhead_v1.jpg")).status
    ).toBe(401);
    expect(
      (await rec.get("/api/print/branding/house82_letterhead_v1.jpg")).status
    ).toBe(200);
  });
});

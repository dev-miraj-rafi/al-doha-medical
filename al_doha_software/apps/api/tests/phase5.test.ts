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
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE charge_no_seq RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE payment_no_seq RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE expense_no_seq RESTART WITH 1`);
  await seedCoreData(prisma);
}

describe("Phase 5 Independent Accounts Department & Cash Reconciliation", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces strict RBAC: Reception and IT receive 403 while Management and Super Admin succeed", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    expect(adminLogin.status).toBe(200);
    const adminCsrf = adminLogin.body.csrfToken;

    const createUser = async (username: string, roleCode: string) => {
      const res = await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({
          username,
          fullName: `${roleCode} Test User`,
          password: "UserPass@2026!",
          roleCode,
        });
      expect(res.status).toBe(201);
    };

    await createUser("rec_acc_test", "RECEPTION_OPERATOR");
    await createUser("it_acc_test", "IT_OPERATOR");
    await createUser("mgr_acc_test", "MANAGEMENT");

    const { agent: recAgent, res: recLogin } = await loginAs("rec_acc_test", "UserPass@2026!");
    const recCsrf = recLogin.body.csrfToken;
    expect((await recAgent.get("/api/accounts/overview")).status).toBe(403);
    expect((await recAgent.get("/api/accounts/charges")).status).toBe(403);
    expect(
      (
        await recAgent
          .post("/api/accounts/expenses")
          .set("x-csrf-token", recCsrf)
          .send({
            effectiveBusinessDate: "2026-12-17",
            category: "Snacks",
            amount: 100,
            description: "Tea",
          })
      ).status
    ).toBe(403);

    const { agent: itAgent } = await loginAs("it_acc_test", "UserPass@2026!");
    expect((await itAgent.get("/api/accounts/overview")).status).toBe(403);
    expect((await itAgent.get("/api/accounts/references/ledger")).status).toBe(403);

    const { agent: mgrAgent } = await loginAs("mgr_acc_test", "UserPass@2026!");
    const mgrOverview = await mgrAgent.get("/api/accounts/overview");
    expect(mgrOverview.status).toBe(200);
  });

  it("posts evening daily counts with price snapshot immutability, separates billings vs cash, and tracks reference dues", async () => {
    const { agent: admin, res: loginRes } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf = loginRes.body.csrfToken;

    const refsRes = await admin.get("/api/master/references");
    const refA = refsRes.body.items.find((r: { name: string }) => r.name === "Sample Reference A");
    const refB = refsRes.body.items.find((r: { name: string }) => r.name === "Sample Reference B");
    expect(refA).toBeTruthy();
    expect(refB).toBeTruthy();

    const mtRes = await admin.get("/api/master/medical-types");
    const testMedical = mtRes.body.items.find(
      (m: { code: string }) => m.code === "TEST_MEDICAL"
    );
    expect(testMedical).toBeTruthy();

    // Allocation sum mismatch must be rejected
    const badBatch = await admin
      .post("/api/accounts/daily-counts")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-17",
        medicalTypeId: testMedical.id,
        totalPassengers: 30,
        allocations: [
          { referenceId: refA.id, passengerCount: 10 },
          { referenceId: refB.id, passengerCount: 15 },
        ],
      });
    expect(badBatch.status).toBe(400);

    // Valid daily count batch on 2026-12-17 at 400.00/passenger
    const goodBatch = await admin
      .post("/api/accounts/daily-counts")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-17",
        medicalTypeId: testMedical.id,
        totalPassengers: 30,
        allocations: [
          { referenceId: refA.id, passengerCount: 10 },
          { referenceId: refB.id, passengerCount: 20 },
        ],
      });
    expect(goodBatch.status).toBe(201);
    expect(goodBatch.body.batch.unitPriceSnapshot).toBe(400);
    expect(goodBatch.body.charges).toHaveLength(2);
    expect(goodBatch.body.charges[0].lineTotal).toBe(4000);
    expect(goodBatch.body.charges[1].lineTotal).toBe(8000);

    // Change TEST_MEDICAL price effective 2026-12-20 -> historical 2026-12-17 must stay 400
    const priceRes = await admin
      .post(`/api/master/medical-types/${testMedical.id}/prices`)
      .set("x-csrf-token", csrf)
      .send({ unitPrice: 550, effectiveFrom: "2026-12-20" });
    expect(priceRes.status).toBe(201);

    const newDateBatch = await admin
      .post("/api/accounts/daily-counts")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-20",
        medicalTypeId: testMedical.id,
        totalPassengers: 2,
        allocations: [{ referenceId: refA.id, passengerCount: 2 }],
      });
    expect(newDateBatch.status).toBe(201);
    expect(newDateBatch.body.batch.unitPriceSnapshot).toBe(550);
    expect(newDateBatch.body.charges[0].lineTotal).toBe(1100);

    // Verify historical charges are untouched
    const chargesOn17 = await admin.get("/api/accounts/charges?fromDate=2026-12-17&toDate=2026-12-17");
    expect(chargesOn17.status).toBe(200);
    expect(chargesOn17.body.charges[0].unitPrice).toBe(400);

    // Add Other / Self-Test charge for Ref A (500.00)
    const selfTestRes = await admin
      .post("/api/accounts/other-charges")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-17",
        referenceId: refA.id,
        serviceLabel: "Self-Test ECG",
        quantity: 1,
        unitPrice: 500,
        description: "Walk-in ECG billed to Ref A",
      });
    expect(selfTestRes.status).toBe(201);

    // Record partial payments for Ref A: Reception (1500) + Direct Reference (1000)
    const pay1 = await admin
      .post("/api/accounts/payments")
      .set("x-csrf-token", csrf)
      .send({
        paymentDate: "2026-12-17",
        collectionSource: "RECEPTION",
        referenceId: refA.id,
        payerName: "Passenger via Reception",
        amount: 1500,
      });
    expect(pay1.status).toBe(201);

    const pay2 = await admin
      .post("/api/accounts/payments")
      .set("x-csrf-token", csrf)
      .send({
        paymentDate: "2026-12-17",
        collectionSource: "DIRECT_REFERENCE",
        referenceId: refA.id,
        payerName: refA.name,
        amount: 1000,
      });
    expect(pay2.status).toBe(201);

    // Check Reference A History: Billings = 4000 + 1100 + 500 = 5600, Payments = 2500, Due = 3100
    const refHistory = await admin.get(`/api/accounts/references/${refA.id}/history`);
    expect(refHistory.status).toBe(200);
    expect(refHistory.body.summary.totalBillings).toBe(5600);
    expect(refHistory.body.summary.totalPayments).toBe(2500);
    expect(refHistory.body.summary.currentDue).toBe(3100);
    expect(refHistory.body.medicalTypeSummary.length).toBeGreaterThanOrEqual(2);
  });

  it("supports contra reversals with 409 double-reversal lock, expense date edit, and daily closing lock + audited reopen", async () => {
    const { agent: admin, res: loginRes } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf = loginRes.body.csrfToken;

    const refsRes = await admin.get("/api/master/references");
    const refA = refsRes.body.items[0];
    const mtRes = await admin.get("/api/master/medical-types");
    const testMed = mtRes.body.items.find(
      (m: { code: string }) => m.code === "TEST_MEDICAL"
    );

    // 1. Create Charge, Payment, Expense on 2026-12-17
    const dcRes = await admin
      .post("/api/accounts/daily-counts")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-17",
        medicalTypeId: testMed.id,
        totalPassengers: 5,
        allocations: [{ referenceId: refA.id, passengerCount: 5 }],
      });
    const chargeId = dcRes.body.charges[0].id;

    const payRes = await admin
      .post("/api/accounts/payments")
      .set("x-csrf-token", csrf)
      .send({
        paymentDate: "2026-12-17",
        collectionSource: "RECEPTION",
        referenceId: refA.id,
        payerName: "Reception Cash",
        amount: 1200,
      });
    const paymentId = payRes.body.payment.id;

    const expRes = await admin
      .post("/api/accounts/expenses")
      .set("x-csrf-token", csrf)
      .send({
        effectiveBusinessDate: "2026-12-17",
        category: "Utilities",
        amount: 300,
        paymentStatus: "PAID",
        description: "Generator fuel",
      });
    const expenseId = expRes.body.expense.id;

    // 2. Correct expense effective date and confirm audit trail
    const patchDate = await admin
      .patch(`/api/accounts/expenses/${expenseId}/effective-date`)
      .set("x-csrf-token", csrf)
      .send({
        effectiveBusinessDate: "2026-12-18",
        reason: "Fuel receipt belonged to next morning shift",
      });
    expect(patchDate.status).toBe(200);
    expect(patchDate.body.expense.effectiveBusinessDate).toBe("2026-12-18");

    // Move it back to 2026-12-17 for closing math
    await admin
      .patch(`/api/accounts/expenses/${expenseId}/effective-date`)
      .set("x-csrf-token", csrf)
      .send({
        effectiveBusinessDate: "2026-12-17",
        reason: "Restoring to 17 Dec ledger",
      });

    // 3. Reverse charge once -> 201; second reverse -> 409
    const revCharge = await admin
      .post(`/api/accounts/charges/${chargeId}/reverse`)
      .set("x-csrf-token", csrf)
      .send({ reason: "Wrong count posted" });
    expect(revCharge.status).toBe(201);
    expect(revCharge.body.reversal.lineTotal).toBe(-2000);

    const revChargeAgain = await admin
      .post(`/api/accounts/charges/${chargeId}/reverse`)
      .set("x-csrf-token", csrf)
      .send({ reason: "Duplicate attempt" });
    expect(revChargeAgain.status).toBe(409);

    // Reverse payment & expense + verify double-reversal lock on both
    const revPay = await admin
      .post(`/api/accounts/payments/${paymentId}/reverse`)
      .set("x-csrf-token", csrf)
      .send({ reason: "Wrong receipt amount" });
    expect(revPay.status).toBe(201);
    expect(
      (
        await admin
          .post(`/api/accounts/payments/${paymentId}/reverse`)
          .set("x-csrf-token", csrf)
          .send({ reason: "Retry" })
      ).status
    ).toBe(409);

    const revExp = await admin
      .post(`/api/accounts/expenses/${expenseId}/reverse`)
      .set("x-csrf-token", csrf)
      .send({ reason: "Cancelled purchase" });
    expect(revExp.status).toBe(201);
    expect(
      (
        await admin
          .post(`/api/accounts/expenses/${expenseId}/reverse`)
          .set("x-csrf-token", csrf)
          .send({ reason: "Retry" })
      ).status
    ).toBe(409);

    // 4. Daily Closing DRAFT -> REVIEWED -> CLOSED
    const dcDraft = await admin
      .post("/api/accounts/daily-closings/2026-12-17")
      .set("x-csrf-token", csrf)
      .send({
        openingCash: 500,
        otherCashMovement: 0,
        actualCashInHand: 490,
        targetStatus: "DRAFT",
      });
    expect(dcDraft.status).toBe(200);
    expect(dcDraft.body.closing.expectedCashInHand).toBe(500);
    expect(dcDraft.body.closing.cashDifference).toBe(-10);

    const dcClosed = await admin
      .post("/api/accounts/daily-closings/2026-12-17")
      .set("x-csrf-token", csrf)
      .send({
        openingCash: 500,
        otherCashMovement: 0,
        actualCashInHand: 500,
        targetStatus: "CLOSED",
      });
    expect(dcClosed.status).toBe(200);
    expect(dcClosed.body.closing.status).toBe("CLOSED");

    // Closed day blocks mutations with 409
    const blockedCharge = await admin
      .post("/api/accounts/other-charges")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-17",
        serviceLabel: "Late Entry",
        quantity: 1,
        unitPrice: 200,
        description: "Should fail because day is closed",
      });
    expect(blockedCharge.status).toBe(409);

    // Audited reopen unlocks day
    const reopen = await admin
      .post("/api/accounts/daily-closings/2026-12-17/reopen")
      .set("x-csrf-token", csrf)
      .send({ reason: "Forgot evening cash bill" });
    expect(reopen.status).toBe(200);
    expect(reopen.body.closing.status).toBe("DRAFT");

    const allowedNow = await admin
      .post("/api/accounts/other-charges")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-17",
        serviceLabel: "Late Entry",
        quantity: 1,
        unitPrice: 200,
        description: "Now allowed after audited reopen",
      });
    expect(allowedNow.status).toBe(201);
  });

  it("keeps Money Receipt printing completely independent from the Accounts ledger (D-07)", async () => {
    const { agent: admin, res: loginRes } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf = loginRes.body.csrfToken;

    const countriesRes = await admin.get("/api/master/countries");
    const agenciesRes = await admin.get("/api/master/agencies");
    const refsRes = await admin.get("/api/master/references");
    const mtRes = await admin.get("/api/master/medical-types");

    // Register a clinical case & issue a Money Receipt snapshot
    const caseRes = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        regNo: "F-26-9955",
        regDate: "2026-12-17",
        expiryDate: "2027-03-17",
        fullName: "ARIF HOSSAIN",
        passportNo: "EP0998877",
        dateOfBirth: "1995-05-10",
        nationality: "BANGLADESHI",
        gender: "MALE",
        maritalStatus: "UNMARRIED",
        countryId: countriesRes.body.items[0].id,
        agencyId: agenciesRes.body.items[0].id,
        referenceId: refsRes.body.items[0].id,
        medicalTypeId: mtRes.body.items[0].id,
        receiptAmountText: "800",
        receiptPaidText: "800",
        receiptInWord: "Eight Hundred Taka Only",
      });
    expect(caseRes.status).toBe(201);

    const receiptRes = await admin
      .post(`/api/print/cases/${caseRes.body.id}/snapshots`)
      .set("x-csrf-token", csrf)
      .send({ formatCode: "MONEY_RECEIPT" });
    expect(receiptRes.status).toBe(201);

    // Accounts overview must still be 0 billings & 0 cash received
    const overview = await admin.get("/api/accounts/overview?range=all");
    expect(overview.status).toBe(200);
    expect(overview.body.totals.billings).toBe(0);
    expect(overview.body.totals.cashReceived).toBe(0);
  });
});

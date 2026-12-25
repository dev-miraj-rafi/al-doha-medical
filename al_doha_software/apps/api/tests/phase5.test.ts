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

describe("Phase 5 Simple Accounts Rebuild (Dhaka TZ, Cash-Only via Reference, Full Edit/Delete Recalculation)", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces strict RBAC: IT Executive gets 403 while Management and Super Admin succeed", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    for (const u of [
      { username: "it_acc", fullName: "IT Exec", roleCode: "IT_EXECUTIVE" },
      { username: "mgr_acc", fullName: "Mgr", roleCode: "MANAGEMENT" },
    ]) {
      await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({ ...u, password: "Password123!" });
    }

    const { agent: itExec, res: itRes } = await loginAs("it_acc", "Password123!");
    const itCsrf: string = itRes.body.csrfToken;

    expect((await itExec.get("/api/accounts/overview")).status).toBe(403);
    expect((await itExec.get("/api/accounts/options")).status).toBe(403);
    expect((await itExec.get("/api/accounts/entries")).status).toBe(403);
    expect((await itExec.get("/api/accounts/collections")).status).toBe(403);
    expect((await itExec.get("/api/accounts/expenses")).status).toBe(403);
    expect(
      (
        await itExec
          .post("/api/accounts/expenses")
          .set("x-csrf-token", itCsrf)
          .send({ description: "Tea", amount: 50 })
      ).status
    ).toBe(403);

    const { agent: mgr } = await loginAs("mgr_acc", "Password123!");
    expect((await mgr.get("/api/accounts/overview")).status).toBe(200);
    expect((await mgr.get("/api/accounts/options")).status).toBe(200);
  });

  it("rejects negative, zero, and non-numeric inputs everywhere", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;
    const opts = await admin.get("/api/accounts/options");
    const refId = opts.body.references[0].id;
    const medTypeId = opts.body.medicalTypes[0].id;

    // Invalid entry passenger counts
    for (const badCount of [0, -5, 2.5, "abc", ""]) {
      const r = await admin
        .post("/api/accounts/entries")
        .set("x-csrf-token", csrf)
        .send({ referenceId: refId, medicalTypeId: medTypeId, passengerCount: badCount });
      expect(r.status).toBe(400);
    }

    // Invalid collection amounts
    for (const badAmt of [0, -100, "not-a-number", ""]) {
      const r = await admin
        .post("/api/accounts/collections")
        .set("x-csrf-token", csrf)
        .send({ referenceId: refId, amount: badAmt });
      expect(r.status).toBe(400);
    }

    // Invalid expense amounts
    for (const badAmt of [0, -50, "xyz", ""]) {
      const r = await admin
        .post("/api/accounts/expenses")
        .set("x-csrf-token", csrf)
        .send({ description: "Test", amount: badAmt });
      expect(r.status).toBe(400);
    }
  });

  it("calculates Cash in Hand, Reference Dues, Daily/Monthly/Yearly totals & recalculates fully on Edit & Delete", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;

    const opts = await admin.get("/api/accounts/options");
    const refA = opts.body.references[0];
    const refB = opts.body.references[1];
    const testMed = opts.body.medicalTypes.find(
      (m: { name: string }) => m.name === "Test Medical"
    );
    const onlineMed = opts.body.medicalTypes.find(
      (m: { name: string }) => m.name === "Online Medical"
    );

    // 1. Add Accounts entries (Test Medical 400 x 10 = 4000 for refA; Online 800 x 5 = 4000 for refB)
    const e1 = await admin
      .post("/api/accounts/entries")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-20",
        referenceId: refA.id,
        medicalTypeId: testMed.id,
        passengerCount: 10,
      });
    expect(e1.status).toBe(201);
    expect(e1.body.entry.totalAmount).toBe(4000);

    const e2 = await admin
      .post("/api/accounts/entries")
      .set("x-csrf-token", csrf)
      .send({
        businessDate: "2026-12-10",
        referenceId: refB.id,
        medicalTypeId: onlineMed.id,
        passengerCount: 5,
      });
    expect(e2.status).toBe(201);
    expect(e2.body.entry.totalAmount).toBe(4000);

    // Price change later does NOT rewrite existing historical snapshot
    await admin
      .post(`/api/master/medical-types/${testMed.id}/prices`)
      .set("x-csrf-token", csrf)
      .send({ unitPrice: 600, effectiveFrom: "2026-12-25" });

    // 2. Cash Collection (refA pays 2500 on 2026-12-20, refB pays 1000 on 2026-12-15)
    const c1 = await admin
      .post("/api/accounts/collections")
      .set("x-csrf-token", csrf)
      .send({ paymentDate: "2026-12-20", referenceId: refA.id, amount: 2500 });
    expect(c1.status).toBe(201);

    const c2 = await admin
      .post("/api/accounts/collections")
      .set("x-csrf-token", csrf)
      .send({ paymentDate: "2026-12-15", referenceId: refB.id, amount: 1000 });
    expect(c2.status).toBe(201);

    // 3. Expenses (500 on 2026-12-20, 300 on 2026-11-05)
    const x1 = await admin
      .post("/api/accounts/expenses")
      .set("x-csrf-token", csrf)
      .send({ expenseDate: "2026-12-20", description: "Electricity", amount: 500 });
    expect(x1.status).toBe(201);

    const x2 = await admin
      .post("/api/accounts/expenses")
      .set("x-csrf-token", csrf)
      .send({ expenseDate: "2026-11-05", description: "Tea & Snacks", amount: 300 });
    expect(x2.status).toBe(201);

    // Check Overview for 2026-12-20
    const ov1 = await admin.get("/api/accounts/overview?date=2026-12-20");
    expect(ov1.status).toBe(200);
    // Total Cash = (2500 + 1000) - (500 + 300) = 2700
    expect(ov1.body.totalCashInHand).toBe(2700);
    // Total Due = (4000 - 2500) + (4000 - 1000) = 1500 + 3000 = 4500
    expect(ov1.body.totalReferenceDue).toBe(4500);
    expect(ov1.body.daily.totalCollection).toBe(2500);
    expect(ov1.body.daily.totalExpense).toBe(500);
    expect(ov1.body.daily.totalPassengers).toBe(10);
    expect(ov1.body.daily.passengersByType).toHaveLength(1);
    expect(ov1.body.daily.passengersByType[0].passengers).toBe(10);

    expect(ov1.body.monthly.totalCollection).toBe(3500);
    expect(ov1.body.monthly.totalExpense).toBe(500);
    expect(ov1.body.monthly.totalPassengers).toBe(15);

    expect(ov1.body.yearly.totalExpense).toBe(800);
    expect(ov1.body.yearly.totalPassengers).toBe(15);

    // 4. Edit Entry (e1: 10 -> 12 passengers = 4800), Edit Collection (c1: 2500 -> 3000), Edit Expense (x1: 500 -> 200)
    expect(
      (
        await admin
          .patch(`/api/accounts/entries/${e1.body.entry.id}`)
          .set("x-csrf-token", csrf)
          .send({ passengerCount: 12 })
      ).body.entry.totalAmount
    ).toBe(4800);

    await admin
      .patch(`/api/accounts/collections/${c1.body.collection.id}`)
      .set("x-csrf-token", csrf)
      .send({ amount: 3000 });

    await admin
      .patch(`/api/accounts/expenses/${x1.body.expense.id}`)
      .set("x-csrf-token", csrf)
      .send({ amount: 200, description: "Electricity Adjusted" });

    const ov2 = await admin.get("/api/accounts/overview?date=2026-12-20");
    // Cash = (3000 + 1000) - (200 + 300) = 3500
    expect(ov2.body.totalCashInHand).toBe(3500);
    // Due = (4800 - 3000) + (4000 - 1000) = 1800 + 3000 = 4800
    expect(ov2.body.totalReferenceDue).toBe(4800);
    expect(ov2.body.daily.totalPassengers).toBe(12);

    // 5. Delete e2, c2, and x2 -> full live recalculation
    expect(
      (await admin.delete(`/api/accounts/entries/${e2.body.entry.id}`).set("x-csrf-token", csrf))
        .status
    ).toBe(200);
    expect(
      (
        await admin
          .delete(`/api/accounts/collections/${c2.body.collection.id}`)
          .set("x-csrf-token", csrf)
      ).status
    ).toBe(200);
    expect(
      (await admin.delete(`/api/accounts/expenses/${x2.body.expense.id}`).set("x-csrf-token", csrf))
        .status
    ).toBe(200);

    const ov3 = await admin.get("/api/accounts/overview?date=2026-12-20");
    // Remaining: e1=4800 (12 pax), c1=3000, x1=200
    expect(ov3.body.totalCashInHand).toBe(2800);
    expect(ov3.body.totalReferenceDue).toBe(1800);
    expect(ov3.body.monthly.totalPassengers).toBe(12);
    expect(ov3.body.yearly.totalExpense).toBe(200);

    // Reference history matches live
    const refAHist = await admin.get(`/api/accounts/references/${refA.id}/history`);
    expect(refAHist.status).toBe(200);
    expect(refAHist.body.summary.totalBill).toBe(4800);
    expect(refAHist.body.summary.totalPaid).toBe(3000);
    expect(refAHist.body.summary.due).toBe(1800);
    expect(refAHist.body.collections).toHaveLength(1);
    expect(refAHist.body.entries).toHaveLength(1);

    // Overview includes per-reference todayPassengers and todayCollection
    const refAOv = ov3.body.references.find((r: { referenceId: string }) => r.referenceId === refA.id);
    expect(refAOv.todayPassengers).toBe(12);
    expect(refAOv.todayCollection).toBe(3000);

    // History tab API across month, year, and date modes
    const histMonth = await admin.get("/api/accounts/history?mode=month&month=2026-12");
    expect(histMonth.status).toBe(200);
    expect(histMonth.body.overall.totalPassengers).toBe(12);
    expect(histMonth.body.overall.totalDue).toBe(1800);
    expect(histMonth.body.overall.totalCashInHand).toBe(2800);
    expect(histMonth.body.period.profit).toBe(2800);
    expect(histMonth.body.period.expectedProfit).toBe(4600);

    const histYear = await admin.get("/api/accounts/history?mode=year&year=2026");
    expect(histYear.status).toBe(200);
    expect(histYear.body.period.totalPassengers).toBe(12);
    expect(histYear.body.period.profit).toBe(2800);

    const histDate = await admin.get("/api/accounts/history?mode=date&date=2026-12-20");
    expect(histDate.status).toBe(200);
    expect(histDate.body.period.totalPassengers).toBe(12);

    // Audit logs recorded for create/edit/delete
    const delAudit = await prisma.auditLog.findFirst({
      where: { eventType: "ACCOUNT_ENTRY_DELETED", entityId: e2.body.entry.id },
    });
    expect(delAudit).not.toBeNull();
  });
});

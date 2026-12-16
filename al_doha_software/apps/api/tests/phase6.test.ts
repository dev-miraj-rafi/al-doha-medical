import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@aldoha/shared";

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
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE employee_code_seq RESTART WITH 1`);
  await seedCoreData(prisma);
}

describe("Phase 6 HR, Present/Absent Attendance & Salary Advance Payroll", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces HR RBAC: Reception & IT receive 403; Management manages HR ops while Super Admin sets salary structures", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    for (const [username, roleCode] of [
      ["rec_hr", "RECEPTION_OPERATOR"],
      ["it_hr", "IT_OPERATOR"],
      ["mgr_hr", "MANAGEMENT"],
    ] as const) {
      const r = await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({
          username,
          fullName: `${roleCode} User`,
          roleCode,
          password: "UserPass@2026!",
        });
      expect(r.status).toBe(201);
    }

    const { agent: rec } = await loginAs("rec_hr", "UserPass@2026!");
    expect((await rec.get("/api/hr/employees")).status).toBe(403);
    expect((await rec.get("/api/hr/advances")).status).toBe(403);

    const { agent: itUser } = await loginAs("it_hr", "UserPass@2026!");
    expect((await itUser.get("/api/hr/payroll/cycles")).status).toBe(403);

    const { agent: mgr, res: mgrLogin } = await loginAs("mgr_hr", "UserPass@2026!");
    const mgrCsrf: string = mgrLogin.body.csrfToken;

    const empRes = await mgr
      .post("/api/hr/employees")
      .set("x-csrf-token", mgrCsrf)
      .send({
        fullName: "Kamrul Hasan",
        designation: "Lab Assistant",
        joiningDate: "2026-01-15",
        zkDeviceUserId: "ZK-101",
      });
    expect(empRes.status).toBe(201);
    expect(empRes.body.employee.employeeCode).toBe("EMP-0001");

    // Management blocked (403) from creating salary structure (Super Admin only)
    const mgrSalaryTry = await mgr
      .post(`/api/hr/employees/${empRes.body.employee.id}/salary-structures`)
      .set("x-csrf-token", mgrCsrf)
      .send({
        baseSalary: 18000,
        allowances: [],
        effectiveFrom: "2026-12-01",
      });
    expect(mgrSalaryTry.status).toBe(403);

    // Super Admin creates salary structure cleanly
    const adminSalary = await admin
      .post(`/api/hr/employees/${empRes.body.employee.id}/salary-structures`)
      .set("x-csrf-token", adminCsrf)
      .send({
        baseSalary: 18000,
        allowances: [{ name: "Transport", amount: 1500 }],
        effectiveFrom: "2026-12-01",
      });
    expect(adminSalary.status).toBe(201);
    expect(adminSalary.body.structure.allowancesTotal).toBe(1500);
  });

  it("syncs ZKTeco attendance punches idempotently, maps Dhaka dates, requires audit reason for corrections, and protects manual overrides", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    const empRes = await admin
      .post("/api/hr/employees")
      .set("x-csrf-token", adminCsrf)
      .send({
        fullName: "Tariqul Islam",
        designation: "Receptionist",
        joiningDate: "2026-01-10",
        zkDeviceUserId: "42",
      });
    expect(empRes.status).toBe(201);
    const empId: string = empRes.body.employee.id;

    // Register attendance Bridge workstation
    const regBridge = await admin
      .post("/api/bridge/installations")
      .set("x-csrf-token", adminCsrf)
      .send({ workstationName: "Attendance-PC-1" });
    expect(regBridge.status).toBe(201);
    const bridgeToken: string = regBridge.body.rawApiToken;

    // Sync batch with two punches: 2026-12-16T20:00:00Z is 2026-12-17 02:00 AM Asia/Dhaka!
    const opId1 = generateUuidV7();
    const sync1 = await request(app)
      .post("/api/bridge/sync/attendance-batch")
      .set("Authorization", `Bearer ${bridgeToken}`)
      .send({
        operationId: opId1,
        deviceModel: "ZKTeco K40",
        serialNumber: "ZK-SER-999",
        punches: [
          { zkDeviceUserId: "42", punchTime: "2026-12-16T20:00:00Z", deviceEventId: "EV-1" },
          { zkDeviceUserId: "42", punchTime: "2026-12-17T03:30:00Z", deviceEventId: "EV-2" },
          { zkDeviceUserId: "42", punchTime: "2026-12-18T03:15:00Z", deviceEventId: "EV-3" },
          { zkDeviceUserId: "999", punchTime: "2026-12-18T03:20:00Z", deviceEventId: "EV-4" },
        ],
      });
    expect(sync1.status).toBe(201);
    expect(sync1.body.idempotentReplay).toBe(false);
    expect(sync1.body.insertedLogs).toBe(4);
    expect(sync1.body.daysMarkedPresent).toBe(2); // Dec 17 and Dec 18
    expect(sync1.body.unmappedDeviceUsers).toEqual(["999"]);

    // Network drop replay with exact same operationId returns 200 idempotentReplay: true
    const replay = await request(app)
      .post("/api/bridge/sync/attendance-batch")
      .set("Authorization", `Bearer ${bridgeToken}`)
      .send({
        operationId: opId1,
        punches: [{ zkDeviceUserId: "42", punchTime: "2026-12-16T20:00:00Z" }],
      });
    expect(replay.status).toBe(200);
    expect(replay.body.idempotentReplay).toBe(true);

    // Monthly attendance shows 2 Present days
    const monthly1 = await admin.get("/api/hr/attendance/monthly?year=2026&month=12");
    expect(monthly1.status).toBe(200);
    expect(monthly1.body.employees[0].totalPresentDays).toBe(2);

    // Changing Dec 17 PRESENT -> ABSENT without reason fails (400)
    const badCorr = await admin
      .put("/api/hr/attendance/mark")
      .set("x-csrf-token", adminCsrf)
      .send({
        employeeId: empId,
        workDate: "2026-12-17",
        status: "ABSENT",
      });
    expect(badCorr.status).toBe(400);

    // With valid reason succeeds and records correction + audit
    const goodCorr = await admin
      .put("/api/hr/attendance/mark")
      .set("x-csrf-token", adminCsrf)
      .send({
        employeeId: empId,
        workDate: "2026-12-17",
        status: "ABSENT",
        reason: "Accidental test punch by technician",
      });
    expect(goodCorr.status).toBe(200);
    expect(goodCorr.body.record.isManuallyCorrected).toBe(true);

    // Later Bridge batch touching Dec 17 MUST NOT overwrite the manual ABSENT correction
    const sync2 = await request(app)
      .post("/api/bridge/sync/attendance-batch")
      .set("Authorization", `Bearer ${bridgeToken}`)
      .send({
        operationId: generateUuidV7(),
        punches: [{ zkDeviceUserId: "42", punchTime: "2026-12-17T09:00:00Z" }],
      });
    expect(sync2.status).toBe(201);
    expect(sync2.body.skippedManualCorrections).toBe(1);

    const monthly2 = await admin.get("/api/hr/attendance/monthly?year=2026&month=12");
    expect(monthly2.body.employees[0].totalPresentDays).toBe(1);
    expect(monthly2.body.employees[0].totalAbsentDays).toBe(1);
    expect(monthly2.body.corrections).toHaveLength(1);
  });

  it("enforces single-deduction salary advance lock, immutable payroll snapshots across salary raises, payments, and cash return settlement", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    // 1. Create employee + initial salary structure (20,000 + 2,000 = 22,000)
    const empRes = await admin
      .post("/api/hr/employees")
      .set("x-csrf-token", adminCsrf)
      .send({
        fullName: "Nusrat Jahan",
        designation: "Senior Technologist",
        joiningDate: "2025-06-01",
      });
    expect(empRes.status).toBe(201);
    const empId: string = empRes.body.employee.id;

    await admin
      .post(`/api/hr/employees/${empId}/salary-structures`)
      .set("x-csrf-token", adminCsrf)
      .send({
        baseSalary: 20000,
        allowances: [{ name: "Medical & Conveyance", amount: 2000 }],
        effectiveFrom: "2026-01-01",
      });

    // Mark 25 days Present in Dec 2026
    for (let day = 1; day <= 25; day += 1) {
      const ymd = `2026-12-${String(day).padStart(2, "0")}`;
      await admin
        .put("/api/hr/attendance/mark")
        .set("x-csrf-token", adminCsrf)
        .send({ employeeId: empId, workDate: ymd, status: "PRESENT" });
    }

    // 2. Issue 5,000 salary advance
    const advRes = await admin
      .post("/api/hr/advances")
      .set("x-csrf-token", adminCsrf)
      .send({
        employeeId: empId,
        advanceDate: "2026-12-05",
        principalAmount: 5000,
        notes: "Emergency advance",
      });
    expect(advRes.status).toBe(201);
    const advanceId: string = advRes.body.advance.id;

    // 3. Open Draft Payroll for Dec 2026
    const cycleRes = await admin
      .post("/api/hr/payroll/cycles")
      .set("x-csrf-token", adminCsrf)
      .send({ year: 2026, month: 12 });
    expect(cycleRes.status).toBe(201);
    const cycleId: string = cycleRes.body.cycle.id;

    const detail1 = await admin.get(`/api/hr/payroll/cycles/${cycleId}`);
    expect(detail1.status).toBe(200);
    expect(detail1.body.items).toHaveLength(1);
    const item = detail1.body.items[0];
    expect(item.totalPresentDays).toBe(25);
    expect(item.baseSalarySnap).toBe(20000);
    expect(item.allowancesSnap).toBe(2000);

    // Deduct 3,000 of the 5,000 advance -> netPay = 22,000 - 3,000 = 19,000
    const patchItem = await admin
      .patch(`/api/hr/payroll/cycles/${cycleId}/items/${item.id}`)
      .set("x-csrf-token", adminCsrf)
      .send({
        attendanceAdjustment: 0,
        otherDeductions: 0,
        plannedAdvanceDeductions: [{ advanceId, amount: 3000 }],
      });
    expect(patchItem.status).toBe(200);
    expect(patchItem.body.item.netPay).toBe(19000);

    // 4. Approve cycle -> settles 3,000 on advance (remaining = 2,000 PARTIALLY_SETTLED)
    const approveRes = await admin
      .post(`/api/hr/payroll/cycles/${cycleId}/approve`)
      .set("x-csrf-token", adminCsrf);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.cycle.status).toBe("APPROVED");

    // Re-approving same cycle fails (409) AND DB UNIQUE(advance_id, payroll_item_id) blocks duplicate deduction
    const reApprove = await admin
      .post(`/api/hr/payroll/cycles/${cycleId}/approve`)
      .set("x-csrf-token", adminCsrf);
    expect(reApprove.status).toBe(409);

    await expect(
      prisma.advanceRepayment.create({
        data: {
          id: generateUuidV7(),
          advanceId,
          payrollItemId: item.id,
          repaymentDate: new Date("2026-12-31T00:00:00Z"),
          amount: 3000,
          method: "PAYROLL_DEDUCTION",
          recordedById: (await prisma.user.findFirstOrThrow()).id,
        },
      })
    ).rejects.toThrow();

    // 5. Super Admin increases employee salary effective 2026-12-01 -> Dec 2026 snapshot stays frozen!
    await admin
      .post(`/api/hr/employees/${empId}/salary-structures`)
      .set("x-csrf-token", adminCsrf)
      .send({
        baseSalary: 30000,
        allowances: [{ name: "Medical & Conveyance", amount: 4000 }],
        effectiveFrom: "2026-12-01",
      });

    const detailAfterRaise = await admin.get(`/api/hr/payroll/cycles/${cycleId}`);
    expect(detailAfterRaise.body.items[0].baseSalarySnap).toBe(20000);
    expect(detailAfterRaise.body.items[0].netPay).toBe(19000);

    // 6. Record partial & final salary payments, then CLOSE cycle
    const pay1 = await admin
      .post(`/api/hr/payroll/items/${item.id}/payments`)
      .set("x-csrf-token", adminCsrf)
      .send({ paymentDate: "2026-12-31", amount: 10000 });
    expect(pay1.status).toBe(201);
    expect(pay1.body.item.remainingPayable).toBe(9000);

    const pay2 = await admin
      .post(`/api/hr/payroll/items/${item.id}/payments`)
      .set("x-csrf-token", adminCsrf)
      .send({ paymentDate: "2027-01-01", amount: 9000 });
    expect(pay2.status).toBe(201);
    expect(pay2.body.item.remainingPayable).toBe(0);

    const closeRes = await admin
      .post(`/api/hr/payroll/cycles/${cycleId}/close`)
      .set("x-csrf-token", adminCsrf);
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.cycle.status).toBe("CLOSED");

    // Payment blocked once CLOSED (409)
    expect(
      (
        await admin
          .post(`/api/hr/payroll/items/${item.id}/payments`)
          .set("x-csrf-token", adminCsrf)
          .send({ paymentDate: "2027-01-02", amount: 100 })
      ).status
    ).toBe(409);

    // 7. Settle remaining 2,000 advance balance via Cash Return
    const cashRet = await admin
      .post(`/api/hr/advances/${advanceId}/cash-return`)
      .set("x-csrf-token", adminCsrf)
      .send({
        repaymentDate: "2027-01-03",
        amount: 2000,
        notes: "Employee paid back balance in cash",
      });
    expect(cashRet.status).toBe(201);
    expect(cashRet.body.advance.remainingBalance).toBe(0);
    expect(cashRet.body.advance.status).toBe("SETTLED");
  });
});

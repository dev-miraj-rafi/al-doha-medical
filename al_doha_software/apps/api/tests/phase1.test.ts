import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/aldoha_test?schema=public";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = TEST_DB_URL;

const { createApp } = await import("../src/app.js");
const { prisma } = await import("../src/lib/prisma.js");
const { redactSensitive } = await import("../src/lib/redact.js");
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

describe("Phase 1 API, RBAC, Security & Master Data", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces Super Admin password policy, CSRF protection, and 5-attempt lockout", async () => {
    const { agent: admin, res: loginRes } = await loginAs(ADMIN_USER, ADMIN_PASS);
    expect(loginRes.status).toBe(200);
    const csrf: string = loginRes.body.csrfToken;

    // Missing CSRF header on mutation must be rejected
    const noCsrf = await admin.post("/api/master/countries").send({ name: "JAPAN" });
    expect(noCsrf.status).toBe(403);

    // Creating another SUPER_ADMIN with weak password must be rejected
    const weakAdmin = await admin
      .post("/api/users")
      .set("x-csrf-token", csrf)
      .send({
        username: "admin2",
        fullName: "Second Admin",
        roleCode: "SUPER_ADMIN",
        password: "shortpass123",
      });
    expect(weakAdmin.status).toBe(400);

    // Create IT Executive user for lockout test
    const createItExec = await admin
      .post("/api/users")
      .set("x-csrf-token", csrf)
      .send({
        username: "rec1",
        fullName: "IT Executive One",
        roleCode: "IT_EXECUTIVE",
        password: "Password123!",
      });
    expect(createItExec.status).toBe(201);

    for (let i = 0; i < 4; i++) {
      const fail = await request(app)
        .post("/api/auth/login")
        .send({ username: "rec1", password: "WrongPassword" });
      expect(fail.status).toBe(401);
    }

    // 5th failure triggers 423 lockout
    const lockRes = await request(app)
      .post("/api/auth/login")
      .send({ username: "rec1", password: "WrongPassword" });
    expect(lockRes.status).toBe(423);

    // Even valid password fails while locked
    const lockedAttempt = await request(app)
      .post("/api/auth/login")
      .send({ username: "rec1", password: "Password123!" });
    expect(lockedAttempt.status).toBe(423);
  });

  it("immediately invalidates active sessions when Super Admin disables a user, and handles password resets", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "it1",
        fullName: "IT Executive",
        roleCode: "IT_EXECUTIVE",
        password: "Password123!",
      });

    const { agent: itAgent, res: itLogin } = await loginAs("it1", "Password123!");
    expect(itLogin.status).toBe(200);
    const itUserId: string = itLogin.body.user.id;

    // Session works initially
    const meBefore = await itAgent.get("/api/auth/me");
    expect(meBefore.status).toBe(200);

    // Disable user -> active session immediately revoked
    const disableRes = await admin
      .patch(`/api/users/${itUserId}`)
      .set("x-csrf-token", adminCsrf)
      .send({ status: "DISABLED" });
    expect(disableRes.status).toBe(200);

    const meAfter = await itAgent.get("/api/auth/me");
    expect(meAfter.status).toBe(401);

    // Re-enable, request password reset, Super Admin completes reset
    await admin
      .patch(`/api/users/${itUserId}`)
      .set("x-csrf-token", adminCsrf)
      .send({ status: "ACTIVE" });

    const reqReset = await request(app)
      .post("/api/auth/password-reset-requests")
      .send({ username: "it1", note: "Forgot password" });
    expect(reqReset.status).toBe(200);

    const resetList = await admin.get("/api/users/password-reset-requests");
    expect(resetList.status).toBe(200);
    expect(resetList.body.items.some((r: { username: string; status: string }) => r.username === "it1" && r.status === "PENDING")).toBe(true);

    const doReset = await admin
      .post(`/api/users/${itUserId}/reset-password`)
      .set("x-csrf-token", adminCsrf)
      .send({ newPassword: "NewPassword456!" });
    expect(doReset.status).toBe(200);

    const newLogin = await loginAs("it1", "NewPassword456!");
    expect(newLogin.res.status).toBe(200);
  });

  it("enforces backend RBAC boundaries across IT Executive, Management, and Super Admin", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    for (const u of [
      { username: "it_rbac", fullName: "IT Exec", roleCode: "IT_EXECUTIVE" },
      { username: "mgr_rbac", fullName: "Mgr", roleCode: "MANAGEMENT" },
    ]) {
      await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({ ...u, password: "Password123!" });
    }

    const { agent: itUser, res: itRes } = await loginAs("it_rbac", "Password123!");
    const { agent: mgr, res: mgrRes } = await loginAs("mgr_rbac", "Password123!");

    const medTypesRes = await admin.get("/api/master/medical-types");
    const firstMedTypeId: string = medTypesRes.body.items[0].id;

    // IT Executive blocked from Admin, Audit, Master edits, Price edits, Settings
    for (const [staff, staffCsrf] of [[itUser, itRes.body.csrfToken]] as const) {
      expect((await staff.get("/api/users")).status).toBe(403);
      expect((await staff.get("/api/audit-logs")).status).toBe(403);
      expect(
        (await staff.post("/api/master/countries").set("x-csrf-token", staffCsrf).send({ name: "SPAIN" })).status
      ).toBe(403);
      expect(
        (await staff
          .post(`/api/master/medical-types/${firstMedTypeId}/prices`)
          .set("x-csrf-token", staffCsrf)
          .send({ unitPrice: 999, effectiveFrom: "2026-12-20" })).status
      ).toBe(403);
      expect(
        (await staff
          .patch("/api/settings/public_verify_base_url")
          .set("x-csrf-token", staffCsrf)
          .send({ valueJson: { url: "https://bad.example" } })).status
      ).toBe(403);

      // Medical types omit prices for IT Executive
      const mtView = await staff.get("/api/master/medical-types");
      expect(mtView.status).toBe(200);
      expect(mtView.body.items[0].currentPrice).toBeUndefined();
    }

    // Management blocked from Super Admin users & price changes, allowed on References & ops Audit
    expect((await mgr.get("/api/users")).status).toBe(403);
    expect(
      (await mgr
        .post(`/api/master/medical-types/${firstMedTypeId}/prices`)
        .set("x-csrf-token", mgrRes.body.csrfToken)
        .send({ unitPrice: 999, effectiveFrom: "2026-12-20" })).status
    ).toBe(403);

    const mgrMt = await mgr.get("/api/master/medical-types");
    expect(mgrMt.status).toBe(200);
    expect(mgrMt.body.items[0].currentPrice).toBeDefined();

    // Management is blocked (403) from creating References (Super Admin only)
    const mgrRef = await mgr
      .post("/api/master/references")
      .set("x-csrf-token", mgrRes.body.csrfToken)
      .send({ name: "Mgr Created Ref", openingBalance: 100 });
    expect(mgrRef.status).toBe(403);

    // Super Admin creates Reference cleanly
    const adminRef = await admin
      .post("/api/master/references")
      .set("x-csrf-token", adminCsrf)
      .send({ name: "Admin Created Ref", openingBalance: 100 });
    expect(adminRef.status).toBe(201);

    const mgrAudit = await mgr.get("/api/audit-logs");
    expect(mgrAudit.status).toBe(200);
    // Ops audit excludes Super-Admin-only USER_CREATED events
    expect(mgrAudit.body.items.some((e: { eventType: string }) => e.eventType === "USER_CREATED")).toBe(false);
    expect(mgrAudit.body.items.some((e: { eventType: string }) => e.eventType === "REFERENCE_CREATED")).toBe(true);
  });

  it("rejects case-insensitive duplicate Countries/Agencies and preserves historical prices", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;

    const dupCountry = await admin
      .post("/api/master/countries")
      .set("x-csrf-token", csrf)
      .send({ name: "  malaysia " });
    expect(dupCountry.status).toBe(409);

    const dupAgency = await admin
      .post("/api/master/agencies")
      .set("x-csrf-token", csrf)
      .send({ name: "sample overseas ltd." });
    expect(dupAgency.status).toBe(409);

    const medTypes = await admin.get("/api/master/medical-types");
    const testMed = medTypes.body.items.find((m: { code: string }) => m.code === "TEST_MEDICAL");

    const addPrice = await admin
      .post(`/api/master/medical-types/${testMed.id}/prices`)
      .set("x-csrf-token", csrf)
      .send({ unitPrice: 550, effectiveFrom: "2026-12-20" });
    expect(addPrice.status).toBe(201);

    const historyRes = await admin.get(`/api/master/medical-types/${testMed.id}/prices`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.items).toHaveLength(2);
    expect(historyRes.body.items[0].unitPrice).toBe("550.00");
    expect(historyRes.body.items[0].effectiveTo).toBeNull();
    expect(historyRes.body.items[1].unitPrice).toBe("400.00");
    expect(historyRes.body.items[1].effectiveTo).toBe("2026-12-19");
  });

  it("enforces append-only audit_logs at PostgreSQL level and redacts PII in error logs", async () => {
    const { res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    expect(adminLogin.status).toBe(200);

    const firstAudit = await prisma.auditLog.findFirst({ orderBy: { id: "asc" } });
    expect(firstAudit).not.toBeNull();

    await expect(
      prisma.$executeRawUnsafe(`UPDATE audit_logs SET reason = 'tamper' WHERE id = ${firstAudit!.id}`)
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = ${firstAudit!.id}`)
    ).rejects.toThrow();

    const redacted = redactSensitive({
      password: "secret",
      passport_no: "A12345678",
      token: "tok_xyz",
      cookie: "aldoha_sid=abc",
      full_name: "John Doe",
      safeField: "ok",
    }) as Record<string, unknown>;

    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.passport_no).toBe("[REDACTED]");
    expect(redacted.token).toBe("[REDACTED]");
    expect(redacted.cookie).toBe("[REDACTED]");
    expect(redacted.full_name).toBe("[REDACTED]");
    expect(redacted.safeField).toBe("ok");
  });

  it("permanently seeds all 195 unique world countries and allows Super Admin to create medical types, view user vault passwords, and delete users", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;

    const countriesRes = await admin.get("/api/master/countries");
    expect(countriesRes.status).toBe(200);
    const countries = countriesRes.body.items as Array<{ name: string; isoCode: string | null }>;
    expect(countries).toHaveLength(195);

    const names = new Set(countries.map((c) => c.name.toUpperCase()));
    const isos = new Set(countries.map((c) => c.isoCode?.toUpperCase()).filter(Boolean));
    expect(names.size).toBe(195);
    expect(isos.size).toBe(195);
    expect(names.has("BANGLADESH")).toBe(true);
    expect(names.has("MALAYSIA")).toBe(true);
    expect(names.has("SAUDI ARABIA")).toBe(true);
    expect(names.has("PALESTINE")).toBe(true);
    expect(names.has("VATICAN CITY")).toBe(true);

    // Super Admin can create a new medical type with initial price
    const createMt = await admin
      .post("/api/master/medical-types")
      .set("x-csrf-token", csrf)
      .send({ name: "Qatar Medical", initialPrice: 1200, effectiveFrom: "2026-12-20" });
    expect(createMt.status).toBe(201);
    expect(createMt.body.code).toBe("QATAR_MEDICAL");
    expect(createMt.body.currentPrice).toBe("1200.00");

    // Duplicate name is rejected (409)
    const dupMt = await admin
      .post("/api/master/medical-types")
      .set("x-csrf-token", csrf)
      .send({ name: "  qatar medical " });
    expect(dupMt.status).toBe(409);

    // Updating status & adding a new effective price work on any medical type
    const patchMt = await admin
      .patch(`/api/master/medical-types/${createMt.body.id}`)
      .set("x-csrf-token", csrf)
      .send({ isActive: true });
    expect(patchMt.status).toBe(200);

    const priceRes = await admin
      .post(`/api/master/medical-types/${createMt.body.id}/prices`)
      .set("x-csrf-token", csrf)
      .send({ unitPrice: 1350, effectiveFrom: "2026-12-26" });
    expect(priceRes.status).toBe(201);

    // Super Admin can reveal stored password from AES-256-GCM vault and delete any non-self user
    const createdUserRes = await admin
      .post("/api/users")
      .set("x-csrf-token", csrf)
      .send({
        username: "temp_staff",
        fullName: "Temporary Staff",
        roleCode: "IT_EXECUTIVE",
        password: "TempUser@2026!",
      });
    expect(createdUserRes.status).toBe(201);
    const tempUserId: string = createdUserRes.body.id;

    // Login as temp_staff to generate an audit log referencing this user
    const tempLogin = await loginAs("temp_staff", "TempUser@2026!");
    expect(tempLogin.res.status).toBe(200);

    const revealRes = await admin
      .post(`/api/users/${tempUserId}/reveal-password`)
      .set("x-csrf-token", csrf);
    expect(revealRes.status).toBe(200);
    expect(revealRes.body.password).toBe("TempUser@2026!");

    // Self-delete is blocked
    const selfDel = await admin
      .delete(`/api/users/${adminLogin.body.user.id}`)
      .set("x-csrf-token", csrf);
    expect(selfDel.status).toBe(400);

    // Deleting temp_staff succeeds even after audit logs were created by that user
    const delRes = await admin
      .delete(`/api/users/${tempUserId}`)
      .set("x-csrf-token", csrf);
    expect(delRes.status).toBe(200);
    expect(delRes.body.ok).toBe(true);

    // Deleted user can no longer log in
    const deletedLogin = await loginAs("temp_staff", "TempUser@2026!");
    expect(deletedLogin.res.status).toBe(401);
  });
});

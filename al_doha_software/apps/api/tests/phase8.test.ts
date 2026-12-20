import fs from "node:fs/promises";
import path from "node:path";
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

const createdBackupFiles: string[] = [];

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

describe("Phase 8 Single Medical Blue Theme, Profile Reset & Separate Admin Control Console", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    for (const rel of createdBackupFiles) {
      await fs
        .rm(path.join(env.storageR2LocalDir, "backups", rel), { force: true })
        .catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("removes legacy multi-theme switching endpoint and supports self password reset requests", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;
    expect(adminLogin.body.user.themePreference).toBeUndefined();

    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "it_theme",
        fullName: "IT Executive User",
        roleCode: "IT_EXECUTIVE",
        password: "UserPass@2026!",
      });

    const { agent: itExec, res: itLogin } = await loginAs("it_theme", "UserPass@2026!");
    const itCsrf: string = itLogin.body.csrfToken;
    expect(itLogin.body.user.themePreference).toBeUndefined();

    // Theme switching endpoint completely removed
    const themeRes = await itExec
      .patch("/api/users/me/theme")
      .set("x-csrf-token", itCsrf)
      .send({ themePreference: "THEME_TEAL" });
    expect(themeRes.status).toBe(404);

    // Self-service password reset request in Profile
    const reqRes = await itExec
      .post("/api/users/me/password-reset-requests")
      .set("x-csrf-token", itCsrf)
      .send({ note: "Rotating password for shift" });
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.item.status).toBe("PENDING");

    const histRes = await itExec.get("/api/users/me/password-reset-requests");
    expect(histRes.status).toBe(200);
    expect(histRes.body.items).toHaveLength(1);
    expect(histRes.body.items[0].note).toBe("Rotating password for shift");
  });

  it("isolates Admin Control strictly to Super Admin (403 for IT Executive and Management) and provides telemetry, session revocation, unlock, config & backup snapshot", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    const createdUserIds: Record<string, string> = {};
    for (const [username, roleCode] of [
      ["it_adm", "IT_EXECUTIVE"],
      ["mgr_adm", "MANAGEMENT"],
    ] as const) {
      const u = await admin
        .post("/api/users")
        .set("x-csrf-token", adminCsrf)
        .send({
          username,
          fullName: `${roleCode} AdminCheck`,
          roleCode,
          password: "UserPass@2026!",
        });
      createdUserIds[username] = u.body.id;
    }

    const { agent: itUser, res: itLogin } = await loginAs("it_adm", "UserPass@2026!");
    const { agent: mgr, res: mgrLogin } = await loginAs("mgr_adm", "UserPass@2026!");

    for (const [agent, csrf] of [
      [itUser, itLogin.body.csrfToken],
      [mgr, mgrLogin.body.csrfToken],
    ] as const) {
      expect((await agent.get("/api/admin/overview")).status).toBe(403);
      expect((await agent.get("/api/admin/sessions")).status).toBe(403);
      expect((await agent.get("/api/admin/errors")).status).toBe(403);
      expect((await agent.get("/api/admin/backups")).status).toBe(403);
      expect(
        (await agent.post("/api/admin/backups/run").set("x-csrf-token", csrf)).status
      ).toBe(403);
    }

    // Seed one sanitized error row
    await prisma.applicationError.create({
      data: {
        severity: "WARN",
        source: "API",
        errorCode: "TEST_WARN",
        sanitizedMessage: "Sample sanitized warning without PII",
        requestId: generateUuidV7(),
      },
    });

    // Overview telemetry
    const overview = await admin.get("/api/admin/overview");
    expect(overview.status).toBe(200);
    expect(overview.body.runtime.dbSizeBytes).toBeGreaterThan(0);
    expect(overview.body.counts.activeSessions).toBeGreaterThanOrEqual(3);
    expect(overview.body.counts.recentErrors24h).toBe(1);

    // Active sessions & force-revoke IT Executive session
    const sessList = await admin.get("/api/admin/sessions");
    expect(sessList.status).toBe(200);
    const itSession = sessList.body.items.find(
      (s: { username: string }) => s.username === "it_adm"
    );
    expect(itSession).toBeTruthy();

    const revokeRes = await admin
      .delete(`/api/admin/sessions/${itSession.id}`)
      .set("x-csrf-token", adminCsrf);
    expect(revokeRes.status).toBe(200);
    expect((await itUser.get("/api/auth/me")).status).toBe(401);

    // Lock IT user via 5 failed logins -> unlock via Admin Control
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post("/api/auth/login")
        .send({ username: "it_adm", password: "WrongPassword!" });
    }
    const lockedTry = await request(app)
      .post("/api/auth/login")
      .send({ username: "it_adm", password: "UserPass@2026!" });
    expect(lockedTry.status).toBe(423);

    const unlockRes = await admin
      .post(`/api/admin/users/${createdUserIds.it_adm}/unlock`)
      .set("x-csrf-token", adminCsrf);
    expect(unlockRes.status).toBe(200);

    const unlockedLogin = await loginAs("it_adm", "UserPass@2026!");
    expect(unlockedLogin.res.status).toBe(200);

    // Errors list
    const errList = await admin.get("/api/admin/errors");
    expect(errList.status).toBe(200);
    expect(errList.body.items[0].errorCode).toBe("TEST_WARN");

    // Removed clinic/branding/QR editing endpoints return 404; locked settings return 403 even for Super Admin
    expect((await admin.get("/api/admin/config")).status).toBe(404);
    expect(
      (await admin.patch("/api/admin/config").set("x-csrf-token", adminCsrf).send({})).status
    ).toBe(404);
    expect(
      (await admin.post("/api/admin/branding/clinic_logo").set("x-csrf-token", adminCsrf)).status
    ).toBe(404);
    expect(
      (
        await admin
          .patch("/api/settings/clinic_letterhead")
          .set("x-csrf-token", adminCsrf)
          .send({ valueJson: { clinicName: "HACK" } })
      ).status
    ).toBe(403);
    expect(
      (
        await admin
          .patch("/api/settings/public_verify_base_url")
          .set("x-csrf-token", adminCsrf)
          .send({ valueJson: { url: "https://bad.example" } })
      ).status
    ).toBe(403);

    // Profile personal report stats (Daily / Monthly / Total isolated per user)
    const { agent: itUser2, res: itLogin2 } = await loginAs("it_adm", "UserPass@2026!");
    const itCsrf2: string = itLogin2.body.csrfToken;
    const countryId = (await itUser2.get("/api/master/countries")).body.items[0].id;
    const dhakaToday = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

    for (const [regNo, regDate, passportNo] of [
      ["F-26-P1", dhakaToday, "PP10001"],
      ["F-26-P2", dhakaToday, "PP10002"],
      ["F-26-P3", "2026-01-10", "PP10003"],
    ] as const) {
      const cr = await itUser2
        .post("/api/cases")
        .set("x-csrf-token", itCsrf2)
        .send({
          regNo,
          regDate,
          countryId,
          fullName: `PROFILE STAT ${regNo}`,
          passportNo,
          nationality: "BANGLADESHI",
        });
      expect(cr.status).toBe(201);
    }

    const itStats = await itUser2.get("/api/users/me/stats");
    expect(itStats.status).toBe(200);
    expect(itStats.body.daily).toBe(2);
    expect(itStats.body.monthly).toBe(2);
    expect(itStats.body.total).toBe(3);

    const adminStats = await admin.get("/api/users/me/stats");
    expect(adminStats.status).toBe(200);
    expect(adminStats.body.total).toBe(0);

    // Backup snapshot trigger & history
    const backupRun = await admin
      .post("/api/admin/backups/run")
      .set("x-csrf-token", adminCsrf);
    expect(backupRun.status).toBe(201);
    expect(backupRun.body.run.status).toBe("SUCCESS");
    createdBackupFiles.push(backupRun.body.run.r2ObjectKey);

    const backupHist = await admin.get("/api/admin/backups");
    expect(backupHist.status).toBe(200);
    expect(backupHist.body.runs).toHaveLength(1);
  });
});

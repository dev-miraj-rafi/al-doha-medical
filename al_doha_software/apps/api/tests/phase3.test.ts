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
const { prisma } = await import("../src/lib/prisma.js");
const { env } = await import("../src/config/env.js");
const { seedCoreData } = await import("../prisma/seed.js");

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

describe("Phase 3 Windows Bridge Sync API, Idempotency & Tickets", () => {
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

  it("registers Bridge workstation (Super Admin only), updates heartbeat & dashboard ONLINE status", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const adminCsrf: string = adminLogin.body.csrfToken;

    await admin
      .post("/api/users")
      .set("x-csrf-token", adminCsrf)
      .send({
        username: "it_p3",
        fullName: "IT Executive P3",
        roleCode: "IT_EXECUTIVE",
        password: "Password123!",
      });

    const { agent: itExec, res: itExecLogin } = await loginAs("it_p3", "Password123!");
    expect(
      (await itExec
        .post("/api/bridge/installations")
        .set("x-csrf-token", itExecLogin.body.csrfToken)
        .send({ workstationName: "Bad Attempt" })).status
    ).toBe(403);

    const regRes = await admin
      .post("/api/bridge/installations")
      .set("x-csrf-token", adminCsrf)
      .send({
        workstationName: "IT-PC-1",
        watchedPhotoDir: "D:\\Scans\\Photos",
        watchedXrayDir: "D:\\Scans\\XRays",
      });
    expect(regRes.status).toBe(201);
    const rawToken: string = regRes.body.rawApiToken;
    const instId: string = regRes.body.id;

    // Dashboard starts OFFLINE
    const dashBefore = await itExec.get("/api/dashboard/summary");
    expect(dashBefore.body.bridgeStatus).toBe("OFFLINE");

    // Bridge sends heartbeat
    const hbRes = await request(app)
      .post("/api/bridge/heartbeat")
      .set("Authorization", `Bearer ${rawToken}`)
      .send({
        bridgeVersion: "1.0.0",
        slk20rConnected: true,
        photoFolderActive: true,
        xrayFolderActive: false,
        pendingQueueCount: 2,
      });
    expect(hbRes.status).toBe(200);
    expect(hbRes.body.watchedPhotoDir).toBe("D:\\Scans\\Photos");

    const dashAfter = await itExec.get("/api/dashboard/summary");
    expect(dashAfter.body.bridgeStatus).toBe("ONLINE");
    expect(dashAfter.body.bridgePendingUploads).toBe(2);

    // IT Executive sees sanitized status only (no watchedPhotoDir)
    const execList = await itExec.get("/api/bridge/installations");
    expect(execList.status).toBe(200);
    expect(execList.body.items[0].online).toBe(true);
    expect(execList.body.items[0].watchedPhotoDir).toBeUndefined();

    // Revoking installation blocks subsequent Bridge requests immediately
    const revokeRes = await admin
      .patch(`/api/bridge/installations/${instId}`)
      .set("x-csrf-token", adminCsrf)
      .send({ status: "REVOKED" });
    expect(revokeRes.status).toBe(200);

    const revokedHb = await request(app)
      .post("/api/bridge/heartbeat")
      .set("Authorization", `Bearer ${rawToken}`)
      .send({ bridgeVersion: "1.0.0", slk20rConnected: false });
    expect(revokedHb.status).toBe(401);
  });

  it("handles idempotent retry vs new-version overwrite and signed capture tickets", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;

    const regRes = await admin
      .post("/api/bridge/installations")
      .set("x-csrf-token", csrf)
      .send({ workstationName: "IT-PC-1" });
    const rawToken: string = regRes.body.rawApiToken;
    const captureSecret: string = regRes.body.captureSecret;

    const countryId = (await admin.get("/api/master/countries")).body.items[0].id;
    const caseRes = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        regNo: "F-26-5001",
        regDate: "2026-12-16",
        countryId,
        fullName: "BRIDGE SYNC PATIENT",
        passportNo: "B50015001",
        nationality: "BANGLADESHI",
      });
    const caseId: string = caseRes.body.id;

    // 1. Issue signed capture ticket & verify HMAC
    const ticketRes = await admin
      .post("/api/bridge/capture-tickets")
      .set("x-csrf-token", csrf)
      .send({ caseId });
    expect(ticketRes.status).toBe(200);
    const [b64, sig] = String(ticketRes.body.captureTicket).split(".");
    const expectedSig = crypto
      .createHmac("sha256", captureSecret)
      .update(b64!)
      .digest("hex");
    expect(sig).toBe(expectedSig);

    // 2. Unmatched regNo returns 404 CASE_NOT_FOUND
    const png1 = await sharp({
      create: { width: 300, height: 400, channels: 3, background: { r: 200, g: 200, b: 200 } },
    })
      .grayscale()
      .png()
      .toBuffer();
    const sha1 = crypto.createHash("sha256").update(png1).digest("hex");
    const opUnmatched = generateUuidV7();

    const unmatchedRes = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", opUnmatched)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha1)
      .field("regNo", "F-26-9999-MISSING")
      .attach("file", png1, "F-26-9999-MISSING.png");
    expect(unmatchedRes.status).toBe(404);
    expect(unmatchedRes.body.code).toBe("CASE_NOT_FOUND");

    // 3. Valid PNG upload creates v1
    const op1 = generateUuidV7();
    const sync1 = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", op1)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha1)
      .field("regNo", "f-26-5001")
      .attach("file", png1, "F-26-5001.png");
    expect(sync1.status).toBe(201);
    expect(sync1.body.versionNo).toBe(1);
    expect(sync1.body.idempotentReplay).toBe(false);

    const v1Rec = await prisma.attachmentVersion.findUnique({
      where: { id: sync1.body.attachmentVersionId },
    });
    createdStorageFiles.push(v1Rec!.relativeStorageKey);

    // 4. Network retry with SAME operationId returns 200 idempotentReplay without creating v2
    const retry1 = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", op1)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha1)
      .field("regNo", "F-26-5001")
      .attach("file", png1, "F-26-5001.png");
    expect(retry1.status).toBe(200);
    expect(retry1.body.idempotentReplay).toBe(true);
    expect(retry1.body.attachmentVersionId).toBe(sync1.body.attachmentVersionId);

    // 5. Intentional overwrite with NEW operationId creates v2
    const png2 = await sharp({
      create: { width: 300, height: 400, channels: 3, background: { r: 140, g: 140, b: 140 } },
    })
      .grayscale()
      .png()
      .toBuffer();
    const sha2 = crypto.createHash("sha256").update(png2).digest("hex");
    const op2 = generateUuidV7();

    const sync2 = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", op2)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha2)
      .field("caseId", caseId)
      .attach("file", png2, "F-26-5001.png");
    expect(sync2.status).toBe(201);
    expect(sync2.body.versionNo).toBe(2);

    const v2Rec = await prisma.attachmentVersion.findUnique({
      where: { id: sync2.body.attachmentVersionId },
    });
    createdStorageFiles.push(v2Rec!.relativeStorageKey);
  });
});

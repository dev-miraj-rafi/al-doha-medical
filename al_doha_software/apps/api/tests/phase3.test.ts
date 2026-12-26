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

    // 2. Unmatched PHOTO regNo returns 404 CASE_NOT_FOUND
    const jpg1 = await sharp({
      create: { width: 300, height: 400, channels: 3, background: { r: 200, g: 200, b: 200 } },
    })
      .jpeg()
      .toBuffer();
    const jpgSha = crypto.createHash("sha256").update(jpg1).digest("hex");
    const opUnmatched = generateUuidV7();

    const unmatchedRes = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", opUnmatched)
      .field("attachmentType", "PHOTO")
      .field("source", "BRIDGE_FOLDER")
      .field("payloadSha256", jpgSha)
      .field("regNo", "F-26-9999-MISSING")
      .attach("file", jpg1, "F-26-9999-MISSING.jpg");
    expect(unmatchedRes.status).toBe(404);
    expect(unmatchedRes.body.code).toBe("CASE_NOT_FOUND");

    // 2b. Unmatched FINGERPRINT captures by regNo without existing report, stages securely, and auto-matches when report is created later
    const png1 = await sharp({
      create: { width: 300, height: 400, channels: 3, background: { r: 200, g: 200, b: 200 } },
    })
      .grayscale()
      .png()
      .toBuffer();
    const sha1 = crypto.createHash("sha256").update(png1).digest("hex");

    const stagedTicketRes = await admin
      .post("/api/bridge/capture-tickets")
      .set("x-csrf-token", csrf)
      .send({ regNo: "f-26-staged-01" });
    expect(stagedTicketRes.status).toBe(200);
    expect(stagedTicketRes.body.caseId).toBeNull();
    expect(stagedTicketRes.body.caseExists).toBe(false);
    expect(stagedTicketRes.body.regNo).toBe("F-26-STAGED-01");
    const [sb64, ssig] = String(stagedTicketRes.body.captureTicket).split(".");
    expect(ssig).toBe(
      crypto.createHmac("sha256", captureSecret).update(sb64!).digest("hex")
    );

    const opStaged = generateUuidV7();
    const stagedUpload = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", opStaged)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha1)
      .field("regNo", "f-26-staged-01")
      .attach("file", png1, "F-26-STAGED-01.png");
    expect(stagedUpload.status).toBe(201);
    expect(stagedUpload.body.staged).toBe(true);
    expect(stagedUpload.body.attachmentVersionId).toBeNull();
    expect(stagedUpload.body.sha256Hex).toBe(sha1);

    // Idempotent retry on staged fingerprint returns 200 replay
    const stagedReplay = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", opStaged)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha1)
      .field("regNo", "F-26-STAGED-01")
      .attach("file", png1, "F-26-STAGED-01.png");
    expect(stagedReplay.status).toBe(200);
    expect(stagedReplay.body.idempotentReplay).toBe(true);
    expect(stagedReplay.body.staged).toBe(true);

    // Lookup before report exists shows stagedFingerprint: true
    const lookupBefore = await admin.get("/api/cases/lookup-by-reg-no?regNo=F-26-STAGED-01");
    expect(lookupBefore.status).toBe(200);
    expect(lookupBefore.body.found).toBe(false);
    expect(lookupBefore.body.stagedFingerprint).toBe(true);

    // Create the report later -> auto-attaches staged fingerprint and cleans up staged file
    const laterCaseRes = await admin
      .post("/api/cases")
      .set("x-csrf-token", csrf)
      .send({
        regNo: "F-26-STAGED-01",
        regDate: "2026-12-16",
        countryId,
        fullName: "LATER REPORT PATIENT",
        passportNo: "B90019001",
        nationality: "BANGLADESHI",
      });
    expect(laterCaseRes.status).toBe(201);
    expect(laterCaseRes.body.fingerprintAutoMatched).toBe(true);

    const laterDetail = await admin.get(`/api/cases/${laterCaseRes.body.id}`);
    const fpAtt = laterDetail.body.attachments.find(
      (a: { attachmentType: string }) => a.attachmentType === "FINGERPRINT"
    );
    expect(fpAtt.computedStatus).toBe("UPLOADED");
    expect(fpAtt.activeVersionId).toBeTruthy();
    const promotedVer = await prisma.attachmentVersion.findUnique({
      where: { id: fpAtt.activeVersionId },
    });
    createdStorageFiles.push(promotedVer!.relativeStorageKey);

    const lookupAfter = await admin.get("/api/cases/lookup-by-reg-no?regNo=F-26-STAGED-01");
    expect(lookupAfter.status).toBe(200);
    expect(lookupAfter.body.found).toBe(true);
    expect(lookupAfter.body.stagedFingerprint).toBe(false);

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

    // 6. New operationId with IDENTICAL content hash skips creating redundant v3
    const op3DupContent = generateUuidV7();
    const dupContentRes = await request(app)
      .post("/api/bridge/sync/attachment")
      .set("Authorization", `Bearer ${rawToken}`)
      .field("operationId", op3DupContent)
      .field("attachmentType", "FINGERPRINT")
      .field("source", "BRIDGE_SLK20R")
      .field("payloadSha256", sha2)
      .field("caseId", caseId)
      .attach("file", png2, "F-26-5001.png");
    expect(dupContentRes.status).toBe(200);
    expect(dupContentRes.body.idempotentReplay).toBe(true);
    expect(dupContentRes.body.duplicateContentSkipped).toBe(true);
    expect(dupContentRes.body.versionNo).toBe(2);
  });

  it("tracks PC IP/host telemetry, adopts first-run folders, enforces path safety, and supports remote pause/scan/re-enable/delete", async () => {
    const { agent: admin, res: adminLogin } = await loginAs(ADMIN_USER, ADMIN_PASS);
    const csrf: string = adminLogin.body.csrfToken;

    // Nested folders rejected on registration
    const badReg = await admin
      .post("/api/bridge/installations")
      .set("x-csrf-token", csrf)
      .send({
        workstationName: "BAD-PC",
        watchedPhotoDir: "D:\\Scans",
        watchedBackupDir: "D:\\Scans\\Backup",
      });
    expect(badReg.status).toBe(400);

    // Register without paths (simulating First-Run Setup Wizard picking paths on PC)
    const regRes = await admin
      .post("/api/bridge/installations")
      .set("x-csrf-token", csrf)
      .send({ workstationName: "RECEPTION-PC-2" });
    expect(regRes.status).toBe(201);
    expect(regRes.body.pairingCode).toBeTruthy();

    const instId: string = regRes.body.id;
    const rawToken: string = regRes.body.rawApiToken;

    // First heartbeat reports PC hostname, LAN IP, OS, locally picked 3 paths & alerts
    const hb1 = await request(app)
      .post("/api/bridge/heartbeat")
      .set("Authorization", `Bearer ${rawToken}`)
      .send({
        bridgeVersion: "1.2.0",
        hostName: "DESKTOP-CLINIC02",
        localIp: "192.168.1.45",
        osVersion: "Windows 11 Pro",
        slk20rConnected: true,
        photoFolderActive: true,
        xrayFolderActive: true,
        watchedPhotoDir: "D:\\AlDoha\\Photos",
        watchedXrayDir: "D:\\AlDoha\\XRays",
        watchedBackupDir: "D:\\AlDoha\\Backup",
        pendingQueueCount: 0,
        lastProcessedFile: "PHOTO: F-26-5001.jpg -> F-26-5001",
        recentAlerts: [
          { level: "WARN", message: "Quarantined bad.psd", createdAt: "2026-12-27T02:00:00Z" },
        ],
      });
    expect(hb1.status).toBe(200);
    expect(hb1.body.watchedPhotoDir).toBe("D:\\AlDoha\\Photos");
    expect(hb1.body.watchedXrayDir).toBe("D:\\AlDoha\\XRays");
    expect(hb1.body.watchedBackupDir).toBe("D:\\AlDoha\\Backup");
    expect(hb1.body.watcherPaused).toBe(false);
    expect(hb1.body.scanNowRequested).toBe(false);

    // Admin pauses watcher + requests remote scan + updates backup folder
    const patchRes = await admin
      .patch(`/api/bridge/installations/${instId}`)
      .set("x-csrf-token", csrf)
      .send({ watcherPaused: true, watchedBackupDir: "E:\\ClinicBackup" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.watcherPaused).toBe(true);

    const scanRes = await admin
      .post(`/api/bridge/installations/${instId}/scan-now`)
      .set("x-csrf-token", csrf);
    expect(scanRes.status).toBe(200);

    // Next heartbeat receives paused state, updated backup path, and one-shot scanNowRequested
    const hb2 = await request(app)
      .post("/api/bridge/heartbeat")
      .set("Authorization", `Bearer ${rawToken}`)
      .send({ bridgeVersion: "1.2.0", slk20rConnected: true });
    expect(hb2.status).toBe(200);
    expect(hb2.body.watcherPaused).toBe(true);
    expect(hb2.body.watchedBackupDir).toBe("E:\\ClinicBackup");
    expect(hb2.body.scanNowRequested).toBe(true);

    // Subsequent heartbeat has scanNowRequested cleared
    const hb3 = await request(app)
      .post("/api/bridge/heartbeat")
      .set("Authorization", `Bearer ${rawToken}`)
      .send({ bridgeVersion: "1.2.0", slk20rConnected: true });
    expect(hb3.body.scanNowRequested).toBe(false);

    // Admin list returns full telemetry (hostName, localIp, publicIp, recentAlerts)
    const listRes = await admin.get("/api/bridge/installations");
    const row = listRes.body.items.find((i: { id: string }) => i.id === instId);
    expect(row.hostName).toBe("DESKTOP-CLINIC02");
    expect(row.localIp).toBe("192.168.1.45");
    expect(row.publicIp).toBeTruthy();
    expect(row.watchedBackupDir).toBe("E:\\ClinicBackup");
    expect(row.recentAlerts).toHaveLength(1);

    // Revoke then re-enable works cleanly, then delete removes it
    await admin
      .patch(`/api/bridge/installations/${instId}`)
      .set("x-csrf-token", csrf)
      .send({ status: "REVOKED" });
    expect(
      (await request(app)
        .post("/api/bridge/heartbeat")
        .set("Authorization", `Bearer ${rawToken}`)
        .send({ bridgeVersion: "1.2.0" })).status
    ).toBe(401);

    await admin
      .patch(`/api/bridge/installations/${instId}`)
      .set("x-csrf-token", csrf)
      .send({ status: "ACTIVE" });
    expect(
      (await request(app)
        .post("/api/bridge/heartbeat")
        .set("Authorization", `Bearer ${rawToken}`)
        .send({ bridgeVersion: "1.2.0" })).status
    ).toBe(200);

    const delRes = await admin
      .delete(`/api/bridge/installations/${instId}`)
      .set("x-csrf-token", csrf);
    expect(delRes.status).toBe(200);
  });
});

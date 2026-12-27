import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import {
  ATTACHMENT_TYPES,
  bridgeAttendanceBatchSchema,
  bridgeCaptureTicketRequestSchema,
  bridgeHeartbeatSchema,
  bridgeRegisterSchema,
  bridgeUpdateSchema,
  generateUuidV7,
  normalizeRegNo,
  PERMISSIONS,
  type AttachmentType,
} from "@aldoha/shared";
import { AttachmentSource, BridgeDeviceStatus, SyncOpType } from "@prisma/client";
import { env } from "../../config/env.js";
import { detectFileKind } from "../../lib/imageProcessor.js";
import { prisma } from "../../lib/prisma.js";
import {
  buildVpsAttachmentStorageKey,
  createStorageProvider,
} from "../../lib/storage.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import {
  buildStagedFingerprintKey,
  deleteStagedFingerprintIfExists,
  saveStagedFingerprint,
} from "../attachments/stagedFingerprint.service.js";
import { recordAudit } from "../audit/audit.service.js";
import { parseYmdToUtcDate, toDhakaWorkDateYmd } from "../hr/hr.service.js";
import { hashBridgeToken, requireBridgeAuth } from "./bridgeAuth.js";

export const bridgeRouter = Router();

const storageProvider = createStorageProvider();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const HEARTBEAT_ONLINE_WINDOW_MS = 180 * 1000;

function isOnline(lastHeartbeatAt: Date | null): boolean {
  if (!lastHeartbeatAt) return false;
  return Date.now() - lastHeartbeatAt.getTime() <= HEARTBEAT_ONLINE_WINDOW_MS;
}

function sanitizeFilename(name: string | undefined): string {
  if (!name) return "bridge_sync";
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

function normalizeWinPath(dir: string | null | undefined): string | null {
  if (!dir) return null;
  const trimmed = dir.trim().replace(/[\\/]+/g, "\\").replace(/\\+$/, "");
  return trimmed.length > 0 ? trimmed.toLowerCase() : null;
}

function validateDistinctFolderPaths(
  photoDir: string | null | undefined,
  xrayDir: string | null | undefined,
  backupDir: string | null | undefined
): void {
  const entries = [
    { label: "Photo folder", path: normalizeWinPath(photoDir) },
    { label: "X-Ray folder", path: normalizeWinPath(xrayDir) },
    { label: "Backup folder", path: normalizeWinPath(backupDir) },
  ].filter((e): e is { label: string; path: string } => Boolean(e.path));

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i]!;
      const b = entries[j]!;
      if (a.path === b.path) {
        throw new HttpError(400, `${a.label} and ${b.label} cannot be the same directory`);
      }
      if (a.path.startsWith(`${b.path}\\`) || b.path.startsWith(`${a.path}\\`)) {
        throw new HttpError(
          400,
          `${a.label} and ${b.label} cannot be nested inside each other`
        );
      }
    }
  }
}

function extractClientIp(req: { header(name: string): string | undefined; ip?: string }): string | null {
  const xff = req.header("x-forwarded-for");
  const raw = xff ? xff.split(",")[0]?.trim() : req.ip?.trim();
  if (!raw) return null;
  return raw.replace(/^::ffff:/i, "").slice(0, 64);
}

async function getMarkedTodayZkIds(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0] | typeof prisma,
  todayDhakaYmd: string
): Promise<string[]> {
  const workDate = parseYmdToUtcDate(todayDhakaYmd);
  const rows = await tx.attendanceDaily.findMany({
    where: {
      workDate,
      status: "PRESENT",
      employee: {
        employmentStatus: "ACTIVE",
        zkDeviceUserId: { not: null },
      },
    },
    select: {
      employee: { select: { zkDeviceUserId: true } },
    },
  });

  const ids = new Set<string>();
  for (const r of rows) {
    const zkId = r.employee.zkDeviceUserId?.trim();
    if (zkId) ids.add(zkId);
  }
  return [...ids].sort();
}

// =========================================================
// Staff / Admin Endpoints (Session Cookie + CSRF + RBAC)
// =========================================================

bridgeRouter.get(
  "/installations",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_VIEW),
  async (req, res, next) => {
    try {
      const canSeeDetails =
        req.auth!.roleCode === "SUPER_ADMIN" || req.auth!.roleCode === "MANAGEMENT";

      const installations = await prisma.bridgeInstallation.findMany({
        orderBy: { createdAt: "desc" },
        include: canSeeDetails ? { devices: true } : undefined,
      });

      res.json({
        items: installations.map((b) => {
          const base = {
            id: b.id,
            workstationName: b.workstationName,
            status: b.status,
            online: b.status === "ACTIVE" && isOnline(b.lastHeartbeatAt),
            slk20rConnected: b.slk20rConnected,
            lastHeartbeatAt: b.lastHeartbeatAt?.toISOString() ?? null,
          };

          if (!canSeeDetails) return base;

          return {
            ...base,
            machineFingerprint: b.machineFingerprint,
            hostName: b.hostName,
            localIp: b.localIp,
            publicIp: b.publicIp,
            osVersion: b.osVersion,
            bridgeVersion: b.bridgeVersion,
            watchedPhotoDir: b.watchedPhotoDir,
            watchedXrayDir: b.watchedXrayDir,
            watchedBackupDir: b.watchedBackupDir,
            watcherPaused: b.watcherPaused,
            pendingScanRequestedAt: b.pendingScanRequestedAt?.toISOString() ?? null,
            pendingQueueCount: b.pendingQueueCount,
            lastProcessedFile: b.lastProcessedFile,
            lastProcessedAt: b.lastProcessedAt?.toISOString() ?? null,
            recentAlerts: Array.isArray(b.recentAlertsJson) ? b.recentAlertsJson : [],
            lastError: b.lastError,
            createdAt: b.createdAt.toISOString(),
            devices: (
              (b as typeof b & {
                devices?: Array<{
                  id: string;
                  deviceType: string;
                  status: string;
                  lastSeenAt: Date | null;
                }>;
              }).devices ?? []
            ).map((d) => ({
              id: d.id,
              deviceType: d.deviceType,
              status: d.status,
              lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
            })),
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.post(
  "/installations",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE),
  async (req, res, next) => {
    try {
      const body = bridgeRegisterSchema.parse(req.body);
      validateDistinctFolderPaths(
        body.watchedPhotoDir,
        body.watchedXrayDir,
        body.watchedBackupDir
      );
      const id = generateUuidV7();
      const rawApiToken = `aldoha_brg_${crypto.randomBytes(24).toString("hex")}`;
      const apiTokenHash = hashBridgeToken(rawApiToken);
      const captureSecret = crypto.randomBytes(32).toString("hex");

      const created = await prisma.$transaction(async (tx) => {
        const inst = await tx.bridgeInstallation.create({
          data: {
            id,
            workstationName: body.workstationName,
            machineFingerprint: body.machineFingerprint,
            apiTokenHash,
            captureSecret,
            watchedPhotoDir: body.watchedPhotoDir,
            watchedXrayDir: body.watchedXrayDir,
            watchedBackupDir: body.watchedBackupDir,
            status: "ACTIVE",
            registeredById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "BRIDGE_REGISTERED",
            entityType: "bridge_installation",
            entityId: inst.id,
            afterSummary: {
              workstationName: inst.workstationName,
              watchedPhotoDir: inst.watchedPhotoDir,
              watchedXrayDir: inst.watchedXrayDir,
              watchedBackupDir: inst.watchedBackupDir,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return inst;
      });

      const inferredApiBase = `${req.protocol}://${req.get("host") ?? `localhost:${env.port}`}`;
      const pairingPayload = {
        workstationName: created.workstationName,
        apiUrl: inferredApiBase,
        origin: env.webOrigin,
        token: rawApiToken,
        captureSecret,
        photoDir: created.watchedPhotoDir,
        xrayDir: created.watchedXrayDir,
        backupDir: created.watchedBackupDir,
      };
      const pairingCode = Buffer.from(JSON.stringify(pairingPayload), "utf8").toString(
        "base64url"
      );

      // Raw apiToken, captureSecret & pairingCode are returned ONCE for first-run setup
      res.status(201).json({
        id: created.id,
        workstationName: created.workstationName,
        status: created.status,
        watchedPhotoDir: created.watchedPhotoDir,
        watchedXrayDir: created.watchedXrayDir,
        watchedBackupDir: created.watchedBackupDir,
        rawApiToken,
        captureSecret,
        pairingCode,
      });
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.patch(
  "/installations/:id",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = bridgeUpdateSchema.parse(req.body);

      const existing = await prisma.bridgeInstallation.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Bridge installation not found");

      const nextPhotoDir =
        body.watchedPhotoDir !== undefined ? body.watchedPhotoDir : existing.watchedPhotoDir;
      const nextXrayDir =
        body.watchedXrayDir !== undefined ? body.watchedXrayDir : existing.watchedXrayDir;
      const nextBackupDir =
        body.watchedBackupDir !== undefined ? body.watchedBackupDir : existing.watchedBackupDir;

      validateDistinctFolderPaths(nextPhotoDir, nextXrayDir, nextBackupDir);

      const updated = await prisma.$transaction(async (tx) => {
        const inst = await tx.bridgeInstallation.update({
          where: { id },
          data: {
            workstationName: body.workstationName ?? existing.workstationName,
            watchedPhotoDir: nextPhotoDir,
            watchedXrayDir: nextXrayDir,
            watchedBackupDir: nextBackupDir,
            watcherPaused:
              body.watcherPaused !== undefined ? body.watcherPaused : existing.watcherPaused,
            status: body.status ?? existing.status,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType:
              body.status === "REVOKED"
                ? "BRIDGE_REVOKED"
                : body.status === "ACTIVE" && existing.status === "REVOKED"
                  ? "BRIDGE_REENABLED"
                  : "BRIDGE_UPDATED",
            entityType: "bridge_installation",
            entityId: id,
            beforeSummary: {
              status: existing.status,
              watcherPaused: existing.watcherPaused,
              watchedPhotoDir: existing.watchedPhotoDir,
              watchedXrayDir: existing.watchedXrayDir,
              watchedBackupDir: existing.watchedBackupDir,
            },
            afterSummary: {
              status: inst.status,
              watcherPaused: inst.watcherPaused,
              watchedPhotoDir: inst.watchedPhotoDir,
              watchedXrayDir: inst.watchedXrayDir,
              watchedBackupDir: inst.watchedBackupDir,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return inst;
      });

      res.json({
        id: updated.id,
        workstationName: updated.workstationName,
        watchedPhotoDir: updated.watchedPhotoDir,
        watchedXrayDir: updated.watchedXrayDir,
        watchedBackupDir: updated.watchedBackupDir,
        watcherPaused: updated.watcherPaused,
        status: updated.status,
      });
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.post(
  "/installations/:id/scan-now",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.bridgeInstallation.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Bridge installation not found");
      if (existing.status !== "ACTIVE") {
        throw new HttpError(400, "Cannot trigger scan on a disabled/revoked bridge workstation");
      }

      const requestedAt = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.bridgeInstallation.update({
          where: { id },
          data: { pendingScanRequestedAt: requestedAt },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "BRIDGE_SCAN_REQUESTED",
            entityType: "bridge_installation",
            entityId: id,
            afterSummary: { workstationName: existing.workstationName },
            ipAddress: req.ip ?? null,
          },
          tx
        );
      });

      res.json({ ok: true, pendingScanRequestedAt: requestedAt.toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.delete(
  "/installations/:id",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.bridgeInstallation.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Bridge installation not found");

      await prisma.$transaction(async (tx) => {
        await tx.bridgeInstallation.delete({ where: { id } });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "BRIDGE_DELETED",
            entityType: "bridge_installation",
            entityId: id,
            beforeSummary: {
              workstationName: existing.workstationName,
              hostName: existing.hostName,
              localIp: existing.localIp,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );
      });

      res.json({ ok: true, id });
    } catch (err) {
      next(err);
    }
  }
);

const BRIDGE_INSTALLER_FILENAME = "ALDoha-Bridge-Setup.zip";
const BRIDGE_INSTALLER_KEY = `bridge_installer/${BRIDGE_INSTALLER_FILENAME}`;

function getBridgeInstallerPath(): string {
  return path.join(env.storageVpsLocalDir, "bridge_installer", BRIDGE_INSTALLER_FILENAME);
}

bridgeRouter.get(
  "/installer/info",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE),
  async (_req, res, next) => {
    try {
      const fullPath = getBridgeInstallerPath();
      if (fs.existsSync(fullPath)) {
        const stat = fs.statSync(fullPath);
        res.json({
          available: true,
          filename: BRIDGE_INSTALLER_FILENAME,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
        return;
      }
      const existsInStorage = await storageProvider.exists("vps_private", BRIDGE_INSTALLER_KEY);
      if (existsInStorage) {
        const buf = await storageProvider.getObject("vps_private", BRIDGE_INSTALLER_KEY);
        res.json({
          available: true,
          filename: BRIDGE_INSTALLER_FILENAME,
          sizeBytes: buf.byteLength,
          updatedAt: null,
        });
        return;
      }
      res.json({
        available: false,
        filename: BRIDGE_INSTALLER_FILENAME,
        sizeBytes: 0,
        updatedAt: null,
      });
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.get(
  "/installer/download",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE),
  async (_req, res, next) => {
    try {
      const fullPath = getBridgeInstallerPath();
      res.setHeader("Cache-Control", "no-store");
      if (fs.existsSync(fullPath)) {
        res.download(fullPath, BRIDGE_INSTALLER_FILENAME);
        return;
      }
      const existsInStorage = await storageProvider.exists("vps_private", BRIDGE_INSTALLER_KEY);
      if (!existsInStorage) {
        throw new HttpError(
          404,
          "Bridge installer package not built yet. Run Build-BridgeInstaller.ps1 and upload ALDoha-Bridge-Setup.zip."
        );
      }
      const buf = await storageProvider.getObject("vps_private", BRIDGE_INSTALLER_KEY);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${BRIDGE_INSTALLER_FILENAME}"`
      );
      res.send(buf);
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.post(
  "/capture-tickets",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.ATTACHMENT_UPLOAD),
  async (req, res, next) => {
    try {
      const body = bridgeCaptureTicketRequestSchema.parse(req.body);
      let mc: {
        id: string;
        regNo: string;
        isArchived: boolean;
        patient: { fullName: string };
      } | null = null;
      let resolvedRegNo = "";

      if (body.caseId) {
        mc = await prisma.medicalCase.findUnique({
          where: { id: body.caseId },
          include: { patient: { select: { fullName: true } } },
        });
        if (!mc) throw new HttpError(404, "Medical case not found");
        if (mc.isArchived) throw new HttpError(400, "Cannot capture for archived case");
        resolvedRegNo = mc.regNo;
      } else if (body.regNo) {
        const keyInfo = buildStagedFingerprintKey(body.regNo);
        if (!keyInfo) {
          throw new HttpError(
            400,
            "Invalid REG. NO format (use letters, numbers, -, _, .)"
          );
        }
        resolvedRegNo = keyInfo.normRegNo;
        const rows = await prisma.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM medical_cases
          WHERE UPPER(TRIM(reg_no)) = ${resolvedRegNo}
            AND is_archived = false
          LIMIT 1
        `;
        if (rows[0]?.id) {
          mc = await prisma.medicalCase.findUnique({
            where: { id: rows[0].id },
            include: { patient: { select: { fullName: true } } },
          });
          if (mc) resolvedRegNo = mc.regNo;
        }
      }

      const installation = body.installationId
        ? await prisma.bridgeInstallation.findFirst({
            where: { id: body.installationId, status: "ACTIVE" },
          })
        : await prisma.bridgeInstallation.findFirst({
            where: { status: "ACTIVE" },
            orderBy: [{ slk20rConnected: "desc" }, { lastHeartbeatAt: "desc" }],
          });

      if (!installation) {
        throw new HttpError(
          404,
          "No active AL Doha Bridge workstation is registered"
        );
      }

      const exp = Math.floor(Date.now() / 1000) + 60;
      const payload = {
        ticketId: generateUuidV7(),
        caseId: mc?.id ?? null,
        regNo: resolvedRegNo,
        userId: req.auth!.id,
        installationId: installation.id,
        exp,
      };
      const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
      const sig = crypto
        .createHmac("sha256", installation.captureSecret)
        .update(payloadB64)
        .digest("hex");

      res.json({
        captureTicket: `${payloadB64}.${sig}`,
        expiresAt: new Date(exp * 1000).toISOString(),
        installationId: installation.id,
        caseId: mc?.id ?? null,
        regNo: resolvedRegNo,
        patientName: mc?.patient.fullName ?? null,
        caseExists: Boolean(mc),
        bridgeUrl: "http://127.0.0.1:47821/capture",
      });
    } catch (err) {
      next(err);
    }
  }
);

// =========================================================
// Device Endpoints (DPAPI Bearer Token Auth)
// =========================================================

bridgeRouter.post("/heartbeat", requireBridgeAuth, async (req, res, next) => {
  try {
    const inst = req.bridgeInstallation!;
    const body = bridgeHeartbeatSchema.parse(req.body);
    const now = new Date();
    const publicIp = extractClientIp(req);

    // Adopt locally chosen first-run paths only when server currently has none set
    let effectivePhotoDir = inst.watchedPhotoDir;
    let effectiveXrayDir = inst.watchedXrayDir;
    let effectiveBackupDir = inst.watchedBackupDir;

    if (!effectivePhotoDir && body.watchedPhotoDir) {
      effectivePhotoDir = body.watchedPhotoDir;
    }
    if (!effectiveXrayDir && body.watchedXrayDir) {
      effectiveXrayDir = body.watchedXrayDir;
    }
    if (!effectiveBackupDir && body.watchedBackupDir) {
      effectiveBackupDir = body.watchedBackupDir;
    }
    try {
      validateDistinctFolderPaths(effectivePhotoDir, effectiveXrayDir, effectiveBackupDir);
    } catch {
      effectivePhotoDir = inst.watchedPhotoDir;
      effectiveXrayDir = inst.watchedXrayDir;
      effectiveBackupDir = inst.watchedBackupDir;
    }

    const scanNowRequested = Boolean(inst.pendingScanRequestedAt);
    const parsedLastProcessedAt =
      body.lastProcessedAt && !Number.isNaN(Date.parse(body.lastProcessedAt))
        ? new Date(body.lastProcessedAt)
        : undefined;

    await prisma.$transaction(async (tx) => {
      await tx.bridgeInstallation.update({
        where: { id: inst.id },
        data: {
          bridgeVersion: body.bridgeVersion,
          machineFingerprint: body.machineFingerprint ?? inst.machineFingerprint,
          hostName: body.hostName ?? body.machineFingerprint ?? inst.hostName,
          localIp: body.localIp ?? inst.localIp,
          publicIp: publicIp ?? inst.publicIp,
          osVersion: body.osVersion ?? inst.osVersion,
          watchedPhotoDir: effectivePhotoDir,
          watchedXrayDir: effectiveXrayDir,
          watchedBackupDir: effectiveBackupDir,
          slk20rConnected: body.slk20rConnected,
          pendingQueueCount: body.pendingQueueCount,
          lastProcessedFile:
            body.lastProcessedFile !== undefined
              ? body.lastProcessedFile
              : inst.lastProcessedFile,
          ...(parsedLastProcessedAt ? { lastProcessedAt: parsedLastProcessedAt } : {}),
          ...(body.recentAlerts !== undefined ? { recentAlertsJson: body.recentAlerts } : {}),
          lastError: body.lastError,
          lastHeartbeatAt: now,
          ...(scanNowRequested ? { pendingScanRequestedAt: null } : {}),
        },
      });

      const deviceStates: Array<{
        type: "SLK20R_FINGERPRINT" | "PHOTO_FOLDER" | "XRAY_FOLDER" | "ZK_ATTENDANCE";
        online: boolean;
      }> = [
        { type: "SLK20R_FINGERPRINT", online: body.slk20rConnected },
        { type: "PHOTO_FOLDER", online: body.photoFolderActive },
        { type: "XRAY_FOLDER", online: body.xrayFolderActive },
        { type: "ZK_ATTENDANCE", online: body.attendanceConnected },
      ];

      for (const d of deviceStates) {
        const status: BridgeDeviceStatus = d.online ? "ONLINE" : "OFFLINE";
        await tx.bridgeDevice.upsert({
          where: {
            installationId_deviceType: {
              installationId: inst.id,
              deviceType: d.type,
            },
          },
          update: {
            status,
            ...(d.online ? { lastSeenAt: now } : {}),
          },
          create: {
            id: generateUuidV7(),
            installationId: inst.id,
            deviceType: d.type,
            status,
            lastSeenAt: d.online ? now : null,
          },
        });
      }
    });

    const todayDhaka = toDhakaWorkDateYmd(now);
    const markedTodayZkIds = await getMarkedTodayZkIds(prisma, todayDhaka);

    res.json({
      ok: true,
      serverTime: now.toISOString(),
      todayDhaka,
      markedTodayZkIds,
      watchedPhotoDir: effectivePhotoDir,
      watchedXrayDir: effectiveXrayDir,
      watchedBackupDir: effectiveBackupDir,
      watcherPaused: inst.watcherPaused,
      scanNowRequested,
    });
  } catch (err) {
    next(err);
  }
});

bridgeRouter.post(
  "/sync/attachment",
  requireBridgeAuth,
  upload.single("file"),
  async (req, res, next) => {
    try {
      const inst = req.bridgeInstallation!;
      const operationId = String(req.body?.operationId ?? "").trim();
      const rawType = String(req.body?.attachmentType ?? "").trim().toUpperCase();
      const rawSource = String(req.body?.source ?? "").trim().toUpperCase();
      const payloadSha256 = String(req.body?.payloadSha256 ?? "").trim().toLowerCase();
      const caseIdInput = req.body?.caseId ? String(req.body.caseId).trim() : null;
      const regNoInput = req.body?.regNo ? String(req.body.regNo).trim() : null;

      if (!/^[0-9a-f-]{36}$/i.test(operationId)) {
        throw new HttpError(400, "Valid operationId UUID is required");
      }
      if (!ATTACHMENT_TYPES.includes(rawType as AttachmentType)) {
        throw new HttpError(400, "Invalid attachmentType");
      }
      const attachmentType = rawType as AttachmentType;
      const source: AttachmentSource =
        rawSource === "BRIDGE_SLK20R" ? "BRIDGE_SLK20R" : "BRIDGE_FOLDER";

      // 1. Idempotency replay check BEFORE checking/writing files
      const existingOp = await prisma.syncOperation.findUnique({
        where: { operationId },
      });
      if (existingOp && existingOp.status === "COMPLETED") {
        res.status(200).json({
          idempotentReplay: true,
          staged: existingOp.caseId === null && existingOp.resultEntityId === null,
          operationId,
          attachmentVersionId: existingOp.resultEntityId ?? null,
          sha256Hex: existingOp.payloadSha256,
        });
        return;
      }

      if (!req.file || !req.file.buffer) {
        throw new HttpError(400, "Attachment file is required");
      }

      // 2. Verify SHA-256 integrity & magic bytes
      const actualSha256 = crypto
        .createHash("sha256")
        .update(req.file.buffer)
        .digest("hex");

      if (payloadSha256 && actualSha256 !== payloadSha256) {
        throw new HttpError(400, "SHA-256 checksum mismatch");
      }

      const kind = detectFileKind(req.file.buffer);
      if (kind === "UNKNOWN" || (kind === "PDF" && attachmentType !== "XRAY")) {
        throw new HttpError(400, "Invalid or unsupported file magic bytes");
      }
      if (attachmentType === "FINGERPRINT" && kind !== "PNG") {
        throw new HttpError(400, "Fingerprint sync must be lossless PNG");
      }

      // 3. Resolve target MedicalCase by caseId or normalized regNo
      let targetCaseId = caseIdInput;
      if (!targetCaseId && regNoInput) {
        const norm = normalizeRegNo(regNoInput);
        const rows = await prisma.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM medical_cases
          WHERE UPPER(TRIM(reg_no)) = ${norm}
          LIMIT 1
        `;
        targetCaseId = rows[0]?.id ?? null;
      }

      if (!targetCaseId) {
        if (attachmentType === "FINGERPRINT" && regNoInput) {
          const keyInfo = buildStagedFingerprintKey(regNoInput);
          if (!keyInfo) {
            throw new HttpError(
              400,
              "Invalid REG. NO format (use letters, numbers, -, _, .)"
            );
          }
          const saved = await saveStagedFingerprint(keyInfo.normRegNo, req.file.buffer);

          await prisma.$transaction(async (tx) => {
            await tx.syncOperation.upsert({
              where: { operationId },
              update: {
                caseId: null,
                payloadSha256: actualSha256,
                status: "COMPLETED",
                resultEntityId: null,
              },
              create: {
                operationId,
                installationId: inst.id,
                opType: "FINGERPRINT_UPLOAD",
                caseId: null,
                payloadSha256: actualSha256,
                status: "COMPLETED",
                resultEntityId: null,
              },
            });

            await recordAudit(
              {
                actorUserId: null,
                actorRole: `BRIDGE:${inst.workstationName}`,
                eventType: "FINGERPRINT_STAGED",
                entityType: "staged_fingerprint",
                entityId: operationId,
                afterSummary: {
                  regNo: saved.normRegNo,
                  storageKey: saved.storageKey,
                  byteSize: req.file!.buffer.length,
                  sha256Hex: actualSha256,
                  installationId: inst.id,
                },
                ipAddress: req.ip ?? null,
              },
              tx
            );
          });

          res.status(201).json({
            idempotentReplay: false,
            staged: true,
            operationId,
            regNo: saved.normRegNo,
            attachmentVersionId: null,
            versionNo: null,
            sha256Hex: actualSha256,
            byteSize: req.file.buffer.length,
          });
          return;
        }

        res.status(404).json({
          error: "Medical case not found for provided caseId/regNo",
          code: "CASE_NOT_FOUND",
        });
        return;
      }

      const mc = await prisma.medicalCase.findUnique({ where: { id: targetCaseId } });
      if (!mc || mc.isArchived) {
        res.status(404).json({
          error: "Active medical case not found",
          code: "CASE_NOT_FOUND",
        });
        return;
      }

      const opType: SyncOpType =
        attachmentType === "FINGERPRINT"
          ? "FINGERPRINT_UPLOAD"
          : attachmentType === "PHOTO"
            ? "PHOTO_UPLOAD"
            : "XRAY_UPLOAD";

      // Server-side content dedup: if active attachment already has identical SHA-256, skip creating duplicate vN+1
      const existingAtt = await prisma.attachment.findUnique({
        where: { caseId_attachmentType: { caseId: mc.id, attachmentType } },
        include: { activeVersion: true },
      });
      if (existingAtt?.activeVersion && existingAtt.activeVersion.sha256Hex === actualSha256) {
        await prisma.syncOperation.upsert({
          where: { operationId },
          update: {
            caseId: mc.id,
            payloadSha256: actualSha256,
            status: "COMPLETED",
            resultEntityId: existingAtt.activeVersion.id,
          },
          create: {
            operationId,
            installationId: inst.id,
            opType,
            caseId: mc.id,
            payloadSha256: actualSha256,
            status: "COMPLETED",
            resultEntityId: existingAtt.activeVersion.id,
          },
        });

        res.status(200).json({
          idempotentReplay: true,
          duplicateContentSkipped: true,
          staged: false,
          operationId,
          attachmentVersionId: existingAtt.activeVersion.id,
          versionNo: existingAtt.activeVersion.versionNo,
          sha256Hex: actualSha256,
          caseId: mc.id,
          regNo: mc.regNo,
        });
        return;
      }

      // Read image dimensions without re-encoding pre-compressed Bridge file
      let widthPx: number | null = null;
      let heightPx: number | null = null;
      if (kind !== "PDF") {
        const meta = await sharp(req.file.buffer).metadata();
        widthPx = meta.width ?? null;
        heightPx = meta.height ?? null;
      }

      const ext = kind === "PNG" ? "png" : kind === "PDF" ? "pdf" : "jpg";
      const mimeType =
        kind === "PNG"
          ? "image/png"
          : kind === "PDF"
            ? "application/pdf"
            : "image/jpeg";

      const versionId = generateUuidV7();
      const relativeStorageKey = buildVpsAttachmentStorageKey(
        attachmentType,
        mc.regNo,
        versionId,
        ext
      );

      await storageProvider.putObject("vps_private", relativeStorageKey, req.file.buffer);

      try {
        const created = await prisma.$transaction(async (tx) => {
          let att = await tx.attachment.findUnique({
            where: {
              caseId_attachmentType: { caseId: mc.id, attachmentType },
            },
          });
          if (!att) {
            att = await tx.attachment.create({
              data: {
                id: generateUuidV7(),
                caseId: mc.id,
                attachmentType,
                computedStatus: "MISSING",
              },
            });
          }

          const latest = await tx.attachmentVersion.findFirst({
            where: { attachmentId: att.id },
            orderBy: { versionNo: "desc" },
            select: { versionNo: true },
          });
          const versionNo = (latest?.versionNo ?? 0) + 1;

          await tx.syncOperation.upsert({
            where: { operationId },
            update: {
              caseId: mc.id,
              payloadSha256: actualSha256,
              status: "COMPLETED",
              resultEntityId: versionId,
            },
            create: {
              operationId,
              installationId: inst.id,
              opType,
              caseId: mc.id,
              payloadSha256: actualSha256,
              status: "COMPLETED",
              resultEntityId: versionId,
            },
          });

          const ver = await tx.attachmentVersion.create({
            data: {
              id: versionId,
              attachmentId: att.id,
              versionNo,
              storageProvider: "LOCAL_VPS",
              relativeStorageKey,
              mimeType,
              byteSize: req.file!.buffer.length,
              sha256Hex: actualSha256,
              widthPx,
              heightPx,
              source,
              originalFilenameSanitized: sanitizeFilename(req.file?.originalname),
              syncOperationId: operationId,
              verificationStatus: "UPLOADED",
            },
          });

          await tx.attachment.update({
            where: { id: att.id },
            data: {
              activeVersionId: ver.id,
              computedStatus: "UPLOADED",
            },
          });

          await recordAudit(
            {
              actorUserId: null,
              actorRole: `BRIDGE:${inst.workstationName}`,
              eventType: "ATTACHMENT_SYNCED_BRIDGE",
              entityType: "attachment_version",
              entityId: ver.id,
              afterSummary: {
                caseId: mc.id,
                regNo: mc.regNo,
                attachmentType,
                versionNo,
                source,
                sha256Hex: actualSha256,
              },
              ipAddress: req.ip ?? null,
            },
            tx
          );

          return ver;
        });

        if (attachmentType === "FINGERPRINT") {
          await deleteStagedFingerprintIfExists(mc.regNo);
        }

        res.status(201).json({
          idempotentReplay: false,
          staged: false,
          operationId,
          attachmentVersionId: created.id,
          versionNo: created.versionNo,
          sha256Hex: created.sha256Hex,
          caseId: mc.id,
          regNo: mc.regNo,
        });
      } catch (dbErr) {
        await storageProvider
          .deleteObject("vps_private", relativeStorageKey)
          .catch(() => undefined);
        throw dbErr;
      }
    } catch (err) {
      next(err);
    }
  }
);

bridgeRouter.post(
  "/sync/attendance-batch",
  requireBridgeAuth,
  async (req, res, next) => {
    try {
      const inst = req.bridgeInstallation!;
      const input = bridgeAttendanceBatchSchema.parse(req.body);

      const existingOp = await prisma.syncOperation.findUnique({
        where: { operationId: input.operationId },
      });
      if (existingOp && existingOp.status === "COMPLETED") {
        const todayDhaka = toDhakaWorkDateYmd(new Date());
        const markedTodayZkIds = await getMarkedTodayZkIds(prisma, todayDhaka);
        res.status(200).json({
          idempotentReplay: true,
          operationId: input.operationId,
          deviceId: existingOp.deviceId,
          todayDhaka,
          markedTodayZkIds,
        });
        return;
      }

      const payloadSha256 = crypto
        .createHash("sha256")
        .update(JSON.stringify(input.punches))
        .digest("hex");

      const result = await prisma.$transaction(async (tx) => {
        const now = new Date();
        const device = await tx.bridgeDevice.upsert({
          where: {
            installationId_deviceType: {
              installationId: inst.id,
              deviceType: "ZK_ATTENDANCE",
            },
          },
          create: {
            id: generateUuidV7(),
            installationId: inst.id,
            deviceType: "ZK_ATTENDANCE",
            deviceModel: input.deviceModel ?? null,
            serialNumber: input.serialNumber ?? null,
            status: "ONLINE",
            lastSeenAt: now,
          },
          update: {
            deviceModel: input.deviceModel ?? undefined,
            serialNumber: input.serialNumber ?? undefined,
            status: "ONLINE",
            lastSeenAt: now,
          },
        });

        await tx.syncOperation.upsert({
          where: { operationId: input.operationId },
          create: {
            operationId: input.operationId,
            installationId: inst.id,
            deviceId: device.id,
            opType: "ATTENDANCE_BATCH",
            payloadSha256,
            status: "RECEIVED",
          },
          update: {
            deviceId: device.id,
            payloadSha256,
            status: "RECEIVED",
          },
        });

        const zkIds = [...new Set(input.punches.map((p) => p.zkDeviceUserId))];
        const mappedEmployees = await tx.employee.findMany({
          where: { zkDeviceUserId: { in: zkIds } },
          select: { id: true, zkDeviceUserId: true },
        });
        const empMap = new Map(
          mappedEmployees
            .filter((e): e is { id: string; zkDeviceUserId: string } => Boolean(e.zkDeviceUserId))
            .map((e) => [e.zkDeviceUserId, e.id])
        );

        const logRows = input.punches.map((p) => ({
          id: generateUuidV7(),
          deviceId: device.id,
          zkDeviceUserId: p.zkDeviceUserId,
          employeeId: empMap.get(p.zkDeviceUserId) ?? null,
          punchTime: new Date(p.punchTime),
          deviceEventId: p.deviceEventId ?? null,
          syncOperationId: input.operationId,
        }));

        // Cross-PC log deduplication: skip punches already recorded for the same (zkDeviceUserId, punchTime) by ANY Bridge PC
        const uniquePunchTimes = [...new Set(logRows.map((r) => r.punchTime.getTime()))].map(
          (ms) => new Date(ms)
        );
        const existingLogs = await tx.attendanceLog.findMany({
          where: {
            zkDeviceUserId: { in: zkIds },
            punchTime: { in: uniquePunchTimes },
          },
          select: { zkDeviceUserId: true, punchTime: true },
        });
        const existingLogKeys = new Set(
          existingLogs.map((l) => `${l.zkDeviceUserId}|${l.punchTime.toISOString()}`)
        );
        const seenInBatch = new Set<string>();
        const filteredLogRows = logRows.filter((r) => {
          const key = `${r.zkDeviceUserId}|${r.punchTime.toISOString()}`;
          if (existingLogKeys.has(key) || seenInBatch.has(key)) return false;
          seenInBatch.add(key);
          return true;
        });

        const inserted =
          filteredLogRows.length > 0
            ? await tx.attendanceLog.createMany({
                data: filteredLogRows,
                skipDuplicates: true,
              })
            : { count: 0 };

        // Deduplicate (employeeId, workDateYmd) pairs across punches
        const presentPairs = new Map<string, { employeeId: string; workDateYmd: string }>();
        const unmappedDeviceUsers = new Set<string>();
        for (const p of input.punches) {
          const empId = empMap.get(p.zkDeviceUserId);
          if (!empId) {
            unmappedDeviceUsers.add(p.zkDeviceUserId);
            continue;
          }
          const workDateYmd = toDhakaWorkDateYmd(new Date(p.punchTime));
          presentPairs.set(`${empId}|${workDateYmd}`, { employeeId: empId, workDateYmd });
        }

        let daysMarkedPresent = 0;
        let alreadyMarkedTodaySkipped = 0;
        let skippedManualCorrections = 0;

        for (const pair of presentPairs.values()) {
          const workDate = parseYmdToUtcDate(pair.workDateYmd);
          const existingDaily = await tx.attendanceDaily.findUnique({
            where: {
              employeeId_workDate: { employeeId: pair.employeeId, workDate },
            },
          });
          if (existingDaily?.isManuallyCorrected) {
            skippedManualCorrections += 1;
            continue;
          }
          if (existingDaily?.status === "PRESENT") {
            alreadyMarkedTodaySkipped += 1;
            continue;
          }
          if (!existingDaily) {
            const createdDaily = await tx.attendanceDaily.createMany({
              data: [
                {
                  id: generateUuidV7(),
                  employeeId: pair.employeeId,
                  workDate,
                  status: "PRESENT",
                  isManuallyCorrected: false,
                },
              ],
              skipDuplicates: true,
            });
            if (createdDaily.count > 0) {
              daysMarkedPresent += 1;
            } else {
              alreadyMarkedTodaySkipped += 1;
            }
          } else {
            await tx.attendanceDaily.update({
              where: { id: existingDaily.id },
              data: { status: "PRESENT" },
            });
            daysMarkedPresent += 1;
          }
        }

        const todayDhaka = toDhakaWorkDateYmd(now);
        const markedTodayZkIds = await getMarkedTodayZkIds(tx, todayDhaka);

        await tx.syncOperation.update({
          where: { operationId: input.operationId },
          data: { status: "COMPLETED", resultEntityId: device.id },
        });

        await recordAudit(
          {
            actorUserId: null,
            actorRole: `BRIDGE:${inst.workstationName}`,
            eventType: "ATTENDANCE_BATCH_SYNCED_BRIDGE",
            entityType: "attendance_logs",
            entityId: input.operationId,
            afterSummary: {
              deviceId: device.id,
              totalPunches: input.punches.length,
              insertedLogs: inserted.count,
              daysMarkedPresent,
              alreadyMarkedTodaySkipped,
              unmappedCount: unmappedDeviceUsers.size,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return {
          deviceId: device.id,
          insertedLogs: inserted.count,
          duplicateLogsSkipped: input.punches.length - inserted.count,
          daysMarkedPresent,
          alreadyMarkedTodaySkipped,
          skippedManualCorrections,
          unmappedDeviceUsers: [...unmappedDeviceUsers],
          todayDhaka,
          markedTodayZkIds,
        };
      });

      res.status(201).json({
        idempotentReplay: false,
        operationId: input.operationId,
        ...result,
      });
    } catch (err) {
      next(err);
    }
  }
);

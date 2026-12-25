import crypto from "node:crypto";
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
import { LocalDiskStorageProvider } from "../../lib/storage.js";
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

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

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
            bridgeVersion: b.bridgeVersion,
            watchedPhotoDir: b.watchedPhotoDir,
            watchedXrayDir: b.watchedXrayDir,
            pendingQueueCount: b.pendingQueueCount,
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
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return inst;
      });

      // Raw apiToken & captureSecret are returned ONCE for --configure
      res.status(201).json({
        id: created.id,
        workstationName: created.workstationName,
        status: created.status,
        watchedPhotoDir: created.watchedPhotoDir,
        watchedXrayDir: created.watchedXrayDir,
        rawApiToken,
        captureSecret,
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

      const updated = await prisma.$transaction(async (tx) => {
        const inst = await tx.bridgeInstallation.update({
          where: { id },
          data: {
            workstationName: body.workstationName ?? existing.workstationName,
            watchedPhotoDir:
              body.watchedPhotoDir !== undefined
                ? body.watchedPhotoDir
                : existing.watchedPhotoDir,
            watchedXrayDir:
              body.watchedXrayDir !== undefined
                ? body.watchedXrayDir
                : existing.watchedXrayDir,
            status: body.status ?? existing.status,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType:
              body.status === "REVOKED" ? "BRIDGE_REVOKED" : "BRIDGE_UPDATED",
            entityType: "bridge_installation",
            entityId: id,
            beforeSummary: {
              status: existing.status,
              watchedPhotoDir: existing.watchedPhotoDir,
              watchedXrayDir: existing.watchedXrayDir,
            },
            afterSummary: {
              status: inst.status,
              watchedPhotoDir: inst.watchedPhotoDir,
              watchedXrayDir: inst.watchedXrayDir,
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
        status: updated.status,
      });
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

    await prisma.$transaction(async (tx) => {
      await tx.bridgeInstallation.update({
        where: { id: inst.id },
        data: {
          bridgeVersion: body.bridgeVersion,
          machineFingerprint: body.machineFingerprint ?? inst.machineFingerprint,
          slk20rConnected: body.slk20rConnected,
          pendingQueueCount: body.pendingQueueCount,
          lastError: body.lastError,
          lastHeartbeatAt: now,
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
      watchedPhotoDir: inst.watchedPhotoDir,
      watchedXrayDir: inst.watchedXrayDir,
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
      const now = new Date();
      const yyyy = String(now.getUTCFullYear());
      const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
      const folder =
        attachmentType === "PHOTO"
          ? "photos"
          : attachmentType === "FINGERPRINT"
            ? "fingerprints"
            : "xrays";
      const relativeStorageKey = `${folder}/${yyyy}/${mm}/${mc.id}/${versionId}.${ext}`;

      await storageProvider.putObject("vps_private", relativeStorageKey, req.file.buffer);

      const opType: SyncOpType =
        attachmentType === "FINGERPRINT"
          ? "FINGERPRINT_UPLOAD"
          : attachmentType === "PHOTO"
            ? "PHOTO_UPLOAD"
            : "XRAY_UPLOAD";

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

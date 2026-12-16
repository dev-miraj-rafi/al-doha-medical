import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import {
  adminClinicConfigSchema,
  generateUuidV7,
  PERMISSIONS,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { detectFileKind } from "../../lib/imageProcessor.js";
import { prisma } from "../../lib/prisma.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";

export const adminControlRouter = Router();

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const BRANDING_FILES: Record<string, string> = {
  clinic_logo: "house82_letterhead_v1.jpg",
  doctor_sign: "doctorsign_v1.png",
  office_seal: "officeseal_v1.png",
};

async function measureDirStats(rootDir: string): Promise<{ fileCount: number; totalBytes: number }> {
  let fileCount = 0;
  let totalBytes = 0;

  async function walk(dir: string) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        try {
          const st = await fs.stat(fullPath);
          fileCount += 1;
          totalBytes += st.size;
        } catch {
          // ignore race
        }
      }
    }
  }

  await walk(rootDir);
  return { fileCount, totalBytes };
}

async function getAllStorageStats() {
  const [vpsPrivate, r2SaudiFinal, r2Backups] = await Promise.all([
    measureDirStats(env.storageVpsLocalDir),
    measureDirStats(path.join(env.storageR2LocalDir, "saudi_final")),
    measureDirStats(path.join(env.storageR2LocalDir, "backups")),
  ]);
  return { vpsPrivate, r2SaudiFinal, r2Backups };
}

async function getDbSizeBytes(): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<Array<{ size: bigint }>>(
    `SELECT pg_database_size(current_database()) AS size`
  );
  return Number(rows[0]?.size ?? 0n);
}

// Strict Super-Admin-only perimeter
adminControlRouter.use(requireAuth, requireCsrf, requirePermission(PERMISSIONS.SETTINGS_MANAGE));

// ============================================================
// SYSTEM HEALTH, TELEMETRY & SECURITY OVERVIEW
// ============================================================

adminControlRouter.get("/overview", async (_req, res, next) => {
  try {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const bridgeOnlineCutoff = new Date(now.getTime() - 180 * 1000);
    const mem = process.memoryUsage();

    const [
      dbSizeBytes,
      storageStats,
      activeUsers,
      disabledUsers,
      lockedUsers,
      activeSessions,
      pendingPasswordResets,
      recentErrors24h,
      bridgeTotal,
      bridgeOnline,
      bridgePendingAgg,
      lastBackup,
      recentSecurityEvents,
    ] = await Promise.all([
      getDbSizeBytes(),
      getAllStorageStats(),
      prisma.user.count({ where: { status: "ACTIVE" } }),
      prisma.user.count({ where: { status: "DISABLED" } }),
      prisma.user.findMany({
        where: { lockedUntil: { gt: now } },
        include: { role: { select: { code: true, name: true } } },
        orderBy: { lockedUntil: "desc" },
      }),
      prisma.session.count({
        where: { revokedAt: null, expiresAt: { gt: now } },
      }),
      prisma.passwordResetRequest.count({ where: { status: "PENDING" } }),
      prisma.applicationError.count({ where: { createdAt: { gte: yesterday } } }),
      prisma.bridgeInstallation.count({ where: { status: "ACTIVE" } }),
      prisma.bridgeInstallation.count({
        where: { status: "ACTIVE", lastHeartbeatAt: { gte: bridgeOnlineCutoff } },
      }),
      prisma.bridgeInstallation.aggregate({
        where: { status: "ACTIVE" },
        _sum: { pendingQueueCount: true },
      }),
      prisma.backupRun.findFirst({ orderBy: { startedAt: "desc" } }),
      prisma.auditLog.findMany({
        where: {
          eventType: {
            in: [
              "AUTH_LOGIN_FAILED",
              "AUTH_ACCOUNT_LOCKED",
              "USER_CREATED",
              "USER_DISABLED",
              "USER_PASSWORD_RESET",
              "PASSWORD_RESET_REQUESTED_SELF",
              "ADMIN_SESSION_REVOKED",
              "ADMIN_USER_UNLOCKED",
              "ADMIN_CONFIG_UPDATED",
              "ADMIN_BRANDING_UPDATED",
              "ADMIN_BACKUP_TRIGGERED",
              "BRIDGE_INSTALLATION_REVOKED",
              "SAUDI_FINAL_PHOTO_PURGED",
            ],
          },
        },
        include: { actorUser: { select: { username: true, fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    res.json({
      runtime: {
        apiUptimeSeconds: Math.floor(process.uptime()),
        memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        memoryHeapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        nodeVersion: process.version,
        dbSizeBytes,
      },
      counts: {
        activeUsers,
        disabledUsers,
        lockedUsers: lockedUsers.length,
        activeSessions,
        pendingPasswordResets,
        recentErrors24h,
        bridgeOnline,
        bridgeTotal,
        pendingBridgeQueue: bridgePendingAgg._sum.pendingQueueCount ?? 0,
      },
      storageStats,
      lastBackup: lastBackup
        ? {
            id: lastBackup.id,
            backupType: lastBackup.backupType,
            status: lastBackup.status,
            dbSizeBytes: Number(lastBackup.dbSizeBytes),
            mediaSizeBytes: Number(lastBackup.mediaSizeBytes),
            r2ObjectKey: lastBackup.r2ObjectKey,
            startedAt: lastBackup.startedAt.toISOString(),
            completedAt: lastBackup.completedAt?.toISOString() ?? null,
          }
        : null,
      lockedAccounts: lockedUsers.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        roleCode: u.role.code,
        roleName: u.role.name,
        failedLoginCount: u.failedLoginCount,
        lockedUntil: u.lockedUntil!.toISOString(),
      })),
      recentSecurityEvents: recentSecurityEvents.map((e) => ({
        id: e.id.toString(),
        eventType: e.eventType,
        actorUsername: e.actorUser?.username ?? null,
        actorRole: e.actorRole,
        entityType: e.entityType,
        entityId: e.entityId,
        ipAddress: e.ipAddress,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// ACTIVE SESSIONS & LOCKOUT MANAGEMENT
// ============================================================

adminControlRouter.get("/sessions", async (req, res, next) => {
  try {
    const now = new Date();
    const sessions = await prisma.session.findMany({
      where: { revokedAt: null, expiresAt: { gt: now } },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: { lastActiveAt: "desc" },
      take: 100,
    });

    res.json({
      items: sessions.map((s) => ({
        id: s.id,
        userId: s.userId,
        username: s.user.username,
        fullName: s.user.fullName,
        roleCode: s.user.role.code,
        roleName: s.user.role.name,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        lastSeenAt: s.lastActiveAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: s.id === req.auth!.sessionId,
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminControlRouter.delete("/sessions/:id", async (req, res, next) => {
  try {
    const sessionId = String(req.params.id);
    if (sessionId === req.auth!.sessionId) {
      throw new HttpError(400, "Use Logout to end your current session");
    }

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: { select: { username: true } } },
    });
    if (!session) throw new HttpError(404, "Session not found");
    if (session.revokedAt) {
      res.json({ ok: true, alreadyRevoked: true });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: sessionId },
        data: { revokedAt: new Date() },
      });
      await recordAudit(
        {
          actorUserId: req.auth!.id,
          actorRole: req.auth!.roleCode,
          eventType: "ADMIN_SESSION_REVOKED",
          entityType: "sessions",
          entityId: sessionId,
          afterSummary: {
            targetUserId: session.userId,
            targetUsername: session.user.username,
            ipAddress: session.ipAddress,
          },
          ipAddress: req.ip ?? null,
        },
        tx
      );
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminControlRouter.post("/users/:id/unlock", async (req, res, next) => {
  try {
    const userId = String(req.params.id);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
      await recordAudit(
        {
          actorUserId: req.auth!.id,
          actorRole: req.auth!.roleCode,
          eventType: "ADMIN_USER_UNLOCKED",
          entityType: "users",
          entityId: userId,
          afterSummary: { username: user.username },
          ipAddress: req.ip ?? null,
        },
        tx
      );
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// SANITIZED APPLICATION ERROR LOGS
// ============================================================

adminControlRouter.get("/errors", async (req, res, next) => {
  try {
    const source =
      typeof req.query.source === "string" && req.query.source.trim()
        ? req.query.source.trim().toUpperCase()
        : undefined;
    const severity =
      typeof req.query.severity === "string" && req.query.severity.trim()
        ? req.query.severity.trim().toUpperCase()
        : undefined;

    const where: Prisma.ApplicationErrorWhereInput = {};
    if (source && ["API", "WEB", "BRIDGE"].includes(source)) {
      where.source = source as "API" | "WEB" | "BRIDGE";
    }
    if (severity && ["WARN", "ERROR", "CRITICAL"].includes(severity)) {
      where.severity = severity as "WARN" | "ERROR" | "CRITICAL";
    }

    const errors = await prisma.applicationError.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    res.json({
      items: errors.map((e) => ({
        id: e.id.toString(),
        severity: e.severity,
        source: e.source,
        errorCode: e.errorCode,
        sanitizedMessage: e.sanitizedMessage,
        requestId: e.requestId,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// BRANDING, LETTERHEAD, QR & RETENTION CONFIGURATION
// ============================================================

adminControlRouter.get("/config", async (_req, res, next) => {
  try {
    const settings = await prisma.systemSetting.findMany({
      where: {
        key: {
          in: [
            "clinic_letterhead",
            "public_verify_base_url",
            "saudi_final_retention",
          ],
        },
      },
    });
    const map = new Map(settings.map((s) => [s.key, s.valueJson as Record<string, unknown>]));
    const letterhead = map.get("clinic_letterhead") ?? {};
    const verify = map.get("public_verify_base_url") ?? {};
    const retention = map.get("saudi_final_retention") ?? {};

    const [hasLogo, hasSign, hasSeal] = await Promise.all([
      storageProvider.exists("vps_private", `branding/${BRANDING_FILES.clinic_logo!}`),
      storageProvider.exists("vps_private", `branding/${BRANDING_FILES.doctor_sign!}`),
      storageProvider.exists("vps_private", `branding/${BRANDING_FILES.office_seal!}`),
    ]);

    res.json({
      config: {
        clinicName:
          typeof letterhead.clinicName === "string"
            ? letterhead.clinicName
            : "AL DOHA MEDICAL CENTER",
        clinicAddress:
          typeof letterhead.clinicAddress === "string"
            ? letterhead.clinicAddress
            : typeof letterhead.address === "string"
              ? letterhead.address
              : "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213",
        clinicPhone:
          typeof letterhead.clinicPhone === "string" ? letterhead.clinicPhone : "",
        clinicEmail:
          typeof letterhead.clinicEmail === "string" ? letterhead.clinicEmail : "",
        publicVerifyBaseUrl:
          typeof verify.url === "string" ? verify.url : `${env.webOrigin}/verify`,
        saudiFinalRetentionDays:
          typeof retention.days === "number" ? retention.days : 60,
      },
      brandingAssets: {
        clinic_logo: { filename: BRANDING_FILES.clinic_logo!, uploaded: hasLogo },
        doctor_sign: { filename: BRANDING_FILES.doctor_sign!, uploaded: hasSign },
        office_seal: { filename: BRANDING_FILES.office_seal!, uploaded: hasSeal },
      },
    });
  } catch (err) {
    next(err);
  }
});

adminControlRouter.patch("/config", async (req, res, next) => {
  try {
    const input = adminClinicConfigSchema.parse(req.body);

    await prisma.$transaction(async (tx) => {
      const updates: Array<[string, Prisma.InputJsonValue]> = [
        [
          "clinic_letterhead",
          {
            clinicName: input.clinicName,
            address: input.clinicAddress,
            clinicAddress: input.clinicAddress,
            clinicPhone: input.clinicPhone ?? "",
            clinicEmail: input.clinicEmail ?? "",
          },
        ],
        ["public_verify_base_url", { url: input.publicVerifyBaseUrl }],
        ["saudi_final_retention", { days: input.saudiFinalRetentionDays }],
      ];

      for (const [key, valueJson] of updates) {
        await tx.systemSetting.upsert({
          where: { key },
          update: { valueJson, updatedById: req.auth!.id },
          create: { key, valueJson, updatedById: req.auth!.id },
        });
      }

      await recordAudit(
        {
          actorUserId: req.auth!.id,
          actorRole: req.auth!.roleCode,
          eventType: "ADMIN_CONFIG_UPDATED",
          entityType: "system_settings",
          entityId: "clinic_config",
          afterSummary: {
            clinicName: input.clinicName,
            publicVerifyBaseUrl: input.publicVerifyBaseUrl,
            saudiFinalRetentionDays: input.saudiFinalRetentionDays,
          },
          ipAddress: req.ip ?? null,
        },
        tx
      );
    });

    res.json({ ok: true, config: input });
  } catch (err) {
    next(err);
  }
});

adminControlRouter.post(
  "/branding/:assetKey",
  upload.single("file"),
  async (req, res, next) => {
    try {
      const assetKey = String(req.params.assetKey);
      const targetFilename = BRANDING_FILES[assetKey];
      if (!targetFilename) {
        throw new HttpError(
          400,
          "Invalid branding assetKey (use clinic_logo, doctor_sign, or office_seal)"
        );
      }
      if (!req.file || !req.file.buffer) {
        throw new HttpError(400, "Branding image file is required");
      }

      const kind = detectFileKind(req.file.buffer);
      if (kind !== "PNG" && kind !== "JPEG" && kind !== "WEBP") {
        throw new HttpError(400, "Branding asset must be PNG, JPEG, or WEBP");
      }

      const outBuffer = targetFilename.toLowerCase().endsWith(".jpg")
        ? await sharp(req.file.buffer)
            .rotate()
            .resize({ width: 1400, height: 450, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 92 })
            .toBuffer()
        : await sharp(req.file.buffer)
            .rotate()
            .resize({ width: 800, height: 400, fit: "inside", withoutEnlargement: true })
            .png({ compressionLevel: 9 })
            .toBuffer();

      const relKey = `branding/${targetFilename}`;
      await storageProvider.putObject("vps_private", relKey, outBuffer);

      await recordAudit({
        actorUserId: req.auth!.id,
        actorRole: req.auth!.roleCode,
        eventType: "ADMIN_BRANDING_UPDATED",
        entityType: "branding_assets",
        entityId: assetKey,
        afterSummary: {
          filename: targetFilename,
          byteSize: outBuffer.length,
        },
        ipAddress: req.ip ?? null,
      });

      res.status(201).json({
        ok: true,
        assetKey,
        filename: targetFilename,
        byteSize: outBuffer.length,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// STORAGE TELEMETRY & BACKUP SNAPSHOTS
// ============================================================

adminControlRouter.get("/backups", async (_req, res, next) => {
  try {
    const [storageStats, dbSizeBytes, runs] = await Promise.all([
      getAllStorageStats(),
      getDbSizeBytes(),
      prisma.backupRun.findMany({
        orderBy: { startedAt: "desc" },
        take: 50,
      }),
    ]);

    res.json({
      dbSizeBytes,
      storageStats,
      runs: runs.map((r) => ({
        id: r.id,
        backupType: r.backupType,
        dbSizeBytes: Number(r.dbSizeBytes),
        mediaSizeBytes: Number(r.mediaSizeBytes),
        r2ObjectKey: r.r2ObjectKey,
        status: r.status,
        startedAt: r.startedAt.toISOString(),
        completedAt: r.completedAt?.toISOString() ?? null,
        errorMessage: r.errorMessage,
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminControlRouter.post("/backups/run", async (req, res, next) => {
  try {
    const startedAt = new Date();
    const [dbSizeBytes, storageStats, tableCounts] = await Promise.all([
      getDbSizeBytes(),
      getAllStorageStats(),
      Promise.all([
        prisma.patient.count(),
        prisma.medicalCase.count(),
        prisma.issuedReportSnapshot.count(),
        prisma.financialCharge.count(),
        prisma.employee.count(),
        prisma.saudiFinalRecord.count(),
      ]),
    ]);

    const mediaSizeBytes =
      storageStats.vpsPrivate.totalBytes + storageStats.r2SaudiFinal.totalBytes;

    const stamp = startedAt.toISOString().replace(/[:.]/g, "-");
    const r2ObjectKey = `backup-manifest-${stamp}.json`;
    const manifest = {
      generatedAt: startedAt.toISOString(),
      triggeredBy: req.auth!.username,
      dbSizeBytes,
      storageStats,
      counts: {
        patients: tableCounts[0],
        medicalCases: tableCounts[1],
        reportSnapshots: tableCounts[2],
        financialCharges: tableCounts[3],
        employees: tableCounts[4],
        saudiFinalRecords: tableCounts[5],
      },
    };

    await storageProvider.putObject(
      "r2_backups",
      r2ObjectKey,
      Buffer.from(JSON.stringify(manifest, null, 2), "utf8")
    );

    const completedAt = new Date();
    const backupRun = await prisma.$transaction(async (tx) => {
      const run = await tx.backupRun.create({
        data: {
          id: generateUuidV7(),
          backupType: "MANUAL_SNAPSHOT",
          dbSizeBytes: BigInt(dbSizeBytes),
          mediaSizeBytes: BigInt(mediaSizeBytes),
          r2ObjectKey,
          status: "SUCCESS",
          startedAt,
          completedAt,
        },
      });

      await recordAudit(
        {
          actorUserId: req.auth!.id,
          actorRole: req.auth!.roleCode,
          eventType: "ADMIN_BACKUP_TRIGGERED",
          entityType: "backup_runs",
          entityId: run.id,
          afterSummary: {
            r2ObjectKey,
            dbSizeBytes,
            mediaSizeBytes,
          },
          ipAddress: req.ip ?? null,
        },
        tx
      );

      return run;
    });

    res.status(201).json({
      run: {
        id: backupRun.id,
        backupType: backupRun.backupType,
        dbSizeBytes: Number(backupRun.dbSizeBytes),
        mediaSizeBytes: Number(backupRun.mediaSizeBytes),
        r2ObjectKey: backupRun.r2ObjectKey,
        status: backupRun.status,
        startedAt: backupRun.startedAt.toISOString(),
        completedAt: backupRun.completedAt?.toISOString() ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
});

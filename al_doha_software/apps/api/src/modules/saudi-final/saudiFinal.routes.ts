import { Router } from "express";
import multer from "multer";
import {
  generateUuidV7,
  normalizePassportNo,
  PERMISSIONS,
  saudiFinalCreateFieldsSchema,
  saudiFinalPurgeSchema,
  saudiFinalUpdateSchema,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { processSaudiFinalPhotoBuffer } from "../../lib/imageProcessor.js";
import { prisma } from "../../lib/prisma.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";
import { toDhakaWorkDateYmd } from "../hr/hr.service.js";
import {
  runSaudiFinalRetentionPurge,
  sanitizeExportSegment,
} from "./saudiFinal.service.js";

export const saudiFinalRouter = Router();

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

saudiFinalRouter.use(requireAuth, requireCsrf);

function toUtcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function serializeSaudiFinal(r: {
  id: string;
  recordCode: string | null;
  passengerName: string;
  passportNoRaw: string;
  passportNoNorm: string;
  dateOfBirth: Date | null;
  referenceName: string | null;
  amountPaid: Prisma.Decimal | null;
  mimeType: string;
  byteSize: number;
  widthPx: number;
  heightPx: number;
  capturedAt: Date;
  updatedAt: Date;
}) {
  return {
    id: r.id,
    recordCode: r.recordCode ?? null,
    passengerName: r.passengerName,
    passportNoRaw: r.passportNoRaw,
    passportNoNorm: r.passportNoNorm,
    dateOfBirth: r.dateOfBirth ? r.dateOfBirth.toISOString().slice(0, 10) : null,
    referenceName: r.referenceName ?? null,
    amountPaid: r.amountPaid !== null ? Number(r.amountPaid) : null,
    mimeType: r.mimeType,
    byteSize: r.byteSize,
    widthPx: r.widthPx,
    heightPx: r.heightPx,
    capturedAt: r.capturedAt.toISOString(),
    capturedDate: toDhakaWorkDateYmd(r.capturedAt),
    updatedAt: r.updatedAt.toISOString(),
    shareFilename: `${sanitizeExportSegment(r.passengerName)}_${sanitizeExportSegment(r.passportNoNorm)}.jpg`,
  };
}

// ============================================================
// ISOLATED SAUDI FINAL LIST, GET, CAPTURE, RETAKE & PHOTO STREAM
// ============================================================

saudiFinalRouter.get(
  "/records",
  requirePermission(PERMISSIONS.SAUDI_FINAL_CAPTURE),
  async (req, res, next) => {
    try {
      const search =
        typeof req.query.search === "string" && req.query.search.trim()
          ? req.query.search.trim()
          : undefined;
      const dateParam =
        typeof req.query.date === "string" && req.query.date.trim()
          ? req.query.date.trim()
          : undefined;

      const where: Prisma.SaudiFinalRecordWhereInput = {};

      if (dateParam) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
          throw new HttpError(400, "Invalid date filter (use YYYY-MM-DD)");
        }
        const dayStart = new Date(`${dateParam}T00:00:00+06:00`);
        const dayEnd = new Date(`${dateParam}T23:59:59.999+06:00`);
        where.capturedAt = { gte: dayStart, lte: dayEnd };
      }

      if (search) {
        const norm = normalizePassportNo(search);
        where.OR = [
          { recordCode: { contains: search, mode: "insensitive" } },
          { passengerName: { contains: search, mode: "insensitive" } },
          { passportNoRaw: { contains: search, mode: "insensitive" } },
          { referenceName: { contains: search, mode: "insensitive" } },
          ...(norm
            ? [{ passportNoNorm: { contains: norm, mode: "insensitive" as const } }]
            : []),
        ];
      }

      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const todayStart = new Date(`${todayDhaka}T00:00:00+06:00`);
      const todayEnd = new Date(`${todayDhaka}T23:59:59.999+06:00`);

      const [overallTotal, todayTotal, records] = await Promise.all([
        prisma.saudiFinalRecord.count(),
        prisma.saudiFinalRecord.count({
          where: { capturedAt: { gte: todayStart, lte: todayEnd } },
        }),
        prisma.saudiFinalRecord.findMany({
          where,
          orderBy: { capturedAt: "desc" },
          take: 500,
        }),
      ]);

      res.json({
        overallTotal,
        todayTotal,
        todayDhaka,
        records: records.map(serializeSaudiFinal),
      });
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.get(
  "/records/:id",
  requirePermission(PERMISSIONS.SAUDI_FINAL_CAPTURE),
  async (req, res, next) => {
    try {
      const recordId = String(req.params.id);
      const record = await prisma.saudiFinalRecord.findUnique({
        where: { id: recordId },
      });
      if (!record) throw new HttpError(404, "Saudi Final record not found");
      res.json({ record: serializeSaudiFinal(record) });
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.post(
  "/records",
  requirePermission(PERMISSIONS.SAUDI_FINAL_CAPTURE),
  upload.single("photo"),
  async (req, res, next) => {
    try {
      if (!req.file || !req.file.buffer) {
        throw new HttpError(400, "Saudi Final photograph file is required");
      }

      const input = saudiFinalCreateFieldsSchema.parse(req.body);
      const passportNoRaw = input.passportNo.trim();
      const passportNoNorm = normalizePassportNo(passportNoRaw);
      if (passportNoNorm.length < 3) {
        throw new HttpError(400, "Valid passport number is required");
      }

      const processed = await processSaudiFinalPhotoBuffer(req.file.buffer);
      const recordId = generateUuidV7();
      const now = new Date();
      const yyyy = String(now.getUTCFullYear());
      const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
      const storageKey = `${yyyy}/${mm}/${recordId}.${processed.ext}`;

      await storageProvider.putObject("r2_saudi_final", storageKey, processed.buffer);

      try {
        const created = await prisma.$transaction(async (tx) => {
          const record = await tx.saudiFinalRecord.create({
            data: {
              id: recordId,
              recordCode: input.recordCode ?? null,
              passengerName: input.passengerName.trim(),
              passportNoRaw,
              passportNoNorm,
              dateOfBirth: input.dateOfBirth ? toUtcDate(input.dateOfBirth) : null,
              referenceName: input.referenceName ?? null,
              amountPaid:
                input.amountPaid !== undefined && input.amountPaid !== null
                  ? new Prisma.Decimal(input.amountPaid)
                  : null,
              storageProvider: "CLOUDFLARE_R2",
              storageKey,
              mimeType: processed.mimeType,
              sha256Hex: processed.sha256Hex,
              byteSize: processed.byteSize,
              widthPx: processed.widthPx ?? 0,
              heightPx: processed.heightPx ?? 0,
              capturedAt: now,
              capturedById: req.auth!.id,
            },
          });

          await recordAudit(
            {
              actorUserId: req.auth!.id,
              actorRole: req.auth!.roleCode,
              eventType: "SAUDI_FINAL_CAPTURED",
              entityType: "saudi_final_records",
              entityId: record.id,
              afterSummary: {
                passengerName: record.passengerName,
                passportNoNorm: record.passportNoNorm,
                widthPx: processed.widthPx,
                heightPx: processed.heightPx,
              },
              ipAddress: req.ip,
            },
            tx
          );

          return record;
        });

        res.status(201).json({ record: serializeSaudiFinal(created) });
      } catch (dbErr) {
        await storageProvider
          .deleteObject("r2_saudi_final", storageKey)
          .catch(() => undefined);
        throw dbErr;
      }
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.put(
  "/records/:id/photo",
  requirePermission(PERMISSIONS.SAUDI_FINAL_CAPTURE),
  upload.single("photo"),
  async (req, res, next) => {
    try {
      const recordId = String(req.params.id);
      if (!req.file || !req.file.buffer) {
        throw new HttpError(400, "Saudi Final photograph file is required");
      }

      const existing = await prisma.saudiFinalRecord.findUnique({
        where: { id: recordId },
      });
      if (!existing) throw new HttpError(404, "Saudi Final record not found");

      const meta = saudiFinalUpdateSchema.parse(req.body ?? {});
      const nextName = meta.passengerName?.trim() || existing.passengerName;
      const nextPassportRaw = meta.passportNo?.trim() || existing.passportNoRaw;
      const nextPassportNorm = normalizePassportNo(nextPassportRaw);
      if (nextPassportNorm.length < 3) {
        throw new HttpError(400, "Valid passport number is required");
      }

      const processed = await processSaudiFinalPhotoBuffer(req.file.buffer);
      const now = new Date();
      const yyyy = String(now.getUTCFullYear());
      const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
      const newStorageKey = `${yyyy}/${mm}/${recordId}_${generateUuidV7().slice(-8)}.${processed.ext}`;
      const oldStorageKey = existing.storageKey;

      await storageProvider.putObject("r2_saudi_final", newStorageKey, processed.buffer);

      try {
        const updated = await prisma.$transaction(async (tx) => {
          const saved = await tx.saudiFinalRecord.update({
            where: { id: recordId },
            data: {
              ...(meta.recordCode !== undefined ? { recordCode: meta.recordCode } : {}),
              passengerName: nextName,
              passportNoRaw: nextPassportRaw,
              passportNoNorm: nextPassportNorm,
              ...(meta.dateOfBirth !== undefined
                ? { dateOfBirth: meta.dateOfBirth ? toUtcDate(meta.dateOfBirth) : null }
                : {}),
              ...(meta.referenceName !== undefined ? { referenceName: meta.referenceName } : {}),
              ...(meta.amountPaid !== undefined
                ? {
                    amountPaid:
                      meta.amountPaid !== null ? new Prisma.Decimal(meta.amountPaid) : null,
                  }
                : {}),
              storageKey: newStorageKey,
              mimeType: processed.mimeType,
              sha256Hex: processed.sha256Hex,
              byteSize: processed.byteSize,
              widthPx: processed.widthPx ?? 0,
              heightPx: processed.heightPx ?? 0,
              capturedById: req.auth!.id,
            },
          });

          await recordAudit(
            {
              actorUserId: req.auth!.id,
              actorRole: req.auth!.roleCode,
              eventType: "SAUDI_FINAL_PHOTO_RETAKEN",
              entityType: "saudi_final_records",
              entityId: saved.id,
              beforeSummary: { storageKey: oldStorageKey },
              afterSummary: {
                storageKey: newStorageKey,
                passengerName: saved.passengerName,
                passportNoNorm: saved.passportNoNorm,
              },
              ipAddress: req.ip,
            },
            tx
          );

          return saved;
        });

        // Clean up old R2 object only after DB update commits
        if (oldStorageKey && oldStorageKey !== newStorageKey) {
          await storageProvider
            .deleteObject("r2_saudi_final", oldStorageKey)
            .catch(() => undefined);
        }

        res.json({ record: serializeSaudiFinal(updated) });
      } catch (dbErr) {
        await storageProvider
          .deleteObject("r2_saudi_final", newStorageKey)
          .catch(() => undefined);
        throw dbErr;
      }
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.patch(
  "/records/:id",
  requirePermission(PERMISSIONS.SAUDI_FINAL_MANAGE),
  async (req, res, next) => {
    try {
      const recordId = String(req.params.id);
      const input = saudiFinalUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.saudiFinalRecord.findUnique({ where: { id: recordId } });
        if (!existing) throw new HttpError(404, "Saudi Final record not found");

        const nextPassportRaw = input.passportNo
          ? input.passportNo.trim()
          : existing.passportNoRaw;
        const nextPassportNorm = input.passportNo
          ? normalizePassportNo(nextPassportRaw)
          : existing.passportNoNorm;

        const saved = await tx.saudiFinalRecord.update({
          where: { id: recordId },
          data: {
            ...(input.recordCode !== undefined ? { recordCode: input.recordCode } : {}),
            passengerName: input.passengerName
              ? input.passengerName.trim()
              : existing.passengerName,
            passportNoRaw: nextPassportRaw,
            passportNoNorm: nextPassportNorm,
            ...(input.dateOfBirth !== undefined
              ? { dateOfBirth: input.dateOfBirth ? toUtcDate(input.dateOfBirth) : null }
              : {}),
            ...(input.referenceName !== undefined ? { referenceName: input.referenceName } : {}),
            ...(input.amountPaid !== undefined
              ? {
                  amountPaid:
                    input.amountPaid !== null ? new Prisma.Decimal(input.amountPaid) : null,
                }
              : {}),
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "SAUDI_FINAL_UPDATED",
            entityType: "saudi_final_records",
            entityId: saved.id,
            beforeSummary: {
              passengerName: existing.passengerName,
              passportNoNorm: existing.passportNoNorm,
            },
            afterSummary: {
              passengerName: saved.passengerName,
              passportNoNorm: saved.passportNoNorm,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return saved;
      });

      res.json({ record: serializeSaudiFinal(updated) });
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.get(
  "/records/:id/photo",
  requirePermission(PERMISSIONS.SAUDI_FINAL_CAPTURE),
  async (req, res, next) => {
    try {
      const recordId = String(req.params.id);
      const record = await prisma.saudiFinalRecord.findUnique({ where: { id: recordId } });
      if (!record) throw new HttpError(404, "Saudi Final record not found");

      const exists = await storageProvider.exists("r2_saudi_final", record.storageKey);
      if (!exists) {
        throw new HttpError(404, "Photograph file missing from R2 storage");
      }

      const buffer = await storageProvider.getObject("r2_saudi_final", record.storageKey);
      res.setHeader("Content-Type", record.mimeType || "image/jpeg");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.post(
  "/purge-expired",
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const { referenceDate } = saudiFinalPurgeSchema.parse(req.body ?? {});
      const result = await runSaudiFinalRetentionPurge(storageProvider, referenceDate, {
        userId: req.auth!.id,
        role: req.auth!.roleCode,
        ip: req.ip,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

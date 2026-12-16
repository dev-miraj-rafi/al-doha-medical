import { Router } from "express";
import multer from "multer";
import {
  generateUuidV7,
  normalizePassportNo,
  PERMISSIONS,
  saudiFinalCreateFieldsSchema,
  saudiFinalExportZipSchema,
  saudiFinalPurgeSchema,
  saudiFinalUpdateSchema,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { processSaudiFinalPhotoBuffer } from "../../lib/imageProcessor.js";
import { prisma } from "../../lib/prisma.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";
import { createZipBuffer } from "../../lib/zipBuilder.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { parseYmdToUtcDate } from "../accounts/accounts.service.js";
import { recordAudit } from "../audit/audit.service.js";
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

function serializeSaudiFinal(r: any) {
  return {
    id: r.id,
    patientId: r.patientId,
    patientCode: r.patient?.patientCode ?? null,
    passengerName: r.passengerName,
    passportNoRaw: r.passportNoRaw,
    passportNoNorm: r.passportNoNorm,
    referenceId: r.referenceId,
    referenceName: r.reference?.name ?? null,
    notes: r.notes,
    storageProvider: r.storageProvider,
    hasPhoto: Boolean(r.storageKey && r.status !== "PURGED"),
    mimeType: r.mimeType,
    byteSize: r.byteSize,
    widthPx: r.widthPx,
    heightPx: r.heightPx,
    capturedAt: r.capturedAt.toISOString(),
    capturedById: r.capturedById,
    capturedByName: r.capturedBy?.fullName ?? null,
    status: r.status,
    lastExportedAt: r.lastExportedAt ? r.lastExportedAt.toISOString() : null,
    purgedAt: r.purgedAt ? r.purgedAt.toISOString() : null,
  };
}

// ============================================================
// PASSENGER PASSPORT LOOKUP (Links existing Patient if found)
// ============================================================

saudiFinalRouter.get(
  "/lookup",
  requirePermission(PERMISSIONS.SAUDI_FINAL_CAPTURE),
  async (req, res, next) => {
    try {
      const rawPassport =
        typeof req.query.passportNo === "string" ? req.query.passportNo.trim() : "";
      if (rawPassport.length < 3) {
        throw new HttpError(400, "Enter at least 3 characters of Passport No to search");
      }

      const norm = normalizePassportNo(rawPassport);
      const passportRow = await prisma.patientPassport.findFirst({
        where: { passportNoNorm: norm },
        include: {
          patient: { select: { id: true, patientCode: true, fullName: true } },
        },
        orderBy: [{ isCurrent: "desc" }, { createdAt: "desc" }],
      });

      if (!passportRow) {
        res.json({ matched: false, patient: null });
        return;
      }

      res.json({
        matched: true,
        patient: {
          id: passportRow.patient.id,
          patientCode: passportRow.patient.patientCode,
          fullName: passportRow.patient.fullName,
          passportNoRaw: passportRow.passportNoRaw,
          passportNoNorm: passportRow.passportNoNorm,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// LIVE WEBCAM / FILE PHOTO CAPTURE -> R2 HIGH-RES JPEG
// ============================================================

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
          let resolvedPatientId = input.patientId ?? null;
          if (!resolvedPatientId) {
            const matchedPassport = await tx.patientPassport.findFirst({
              where: { passportNoNorm },
              select: { patientId: true },
              orderBy: [{ isCurrent: "desc" }, { createdAt: "desc" }],
            });
            resolvedPatientId = matchedPassport?.patientId ?? null;
          } else {
            const pat = await tx.patient.findUnique({ where: { id: resolvedPatientId } });
            if (!pat) throw new HttpError(404, "Linked patient record not found");
          }

          if (input.referenceId) {
            const ref = await tx.reference.findUnique({ where: { id: input.referenceId } });
            if (!ref) throw new HttpError(404, "Selected reference not found");
          }

          const record = await tx.saudiFinalRecord.create({
            data: {
              id: recordId,
              patientId: resolvedPatientId,
              passengerName: input.passengerName.trim(),
              passportNoRaw,
              passportNoNorm,
              referenceId: input.referenceId ?? null,
              notes: input.notes ?? null,
              storageProvider: "CLOUDFLARE_R2",
              storageKey,
              mimeType: processed.mimeType,
              sha256Hex: processed.sha256Hex,
              byteSize: processed.byteSize,
              widthPx: processed.widthPx,
              heightPx: processed.heightPx,
              capturedAt: now,
              capturedById: req.auth!.id,
              status: "ACTIVE",
            },
            include: {
              patient: { select: { patientCode: true } },
              reference: { select: { name: true } },
              capturedBy: { select: { fullName: true } },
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
                patientId: record.patientId,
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

// ============================================================
// MANAGEMENT LIST, PHOTO STREAM, BATCH ZIP EXPORT & PURGE
// ============================================================

saudiFinalRouter.get(
  "/records",
  requirePermission(PERMISSIONS.SAUDI_FINAL_MANAGE),
  async (req, res, next) => {
    try {
      const search =
        typeof req.query.search === "string" && req.query.search.trim()
          ? req.query.search.trim()
          : undefined;
      const status =
        typeof req.query.status === "string" && req.query.status.trim()
          ? req.query.status.trim()
          : undefined;
      const referenceId =
        typeof req.query.referenceId === "string" && req.query.referenceId.trim()
          ? req.query.referenceId.trim()
          : undefined;

      const where: Prisma.SaudiFinalRecordWhereInput = {};
      if (status) {
        if (!["ACTIVE", "EXPORTED", "PURGED"].includes(status)) {
          throw new HttpError(400, "Invalid Saudi Final status filter");
        }
        where.status = status as "ACTIVE" | "EXPORTED" | "PURGED";
      }
      if (referenceId) where.referenceId = referenceId;

      if (search) {
        const norm = normalizePassportNo(search);
        where.OR = [
          { passengerName: { contains: search, mode: "insensitive" } },
          { passportNoRaw: { contains: search, mode: "insensitive" } },
          ...(norm ? [{ passportNoNorm: { contains: norm, mode: "insensitive" as const } }] : []),
        ];
      }

      const capturedAtFilter: Prisma.DateTimeFilter = {};
      if (typeof req.query.fromDate === "string" && req.query.fromDate.trim()) {
        capturedAtFilter.gte = parseYmdToUtcDate(req.query.fromDate.trim());
      }
      if (typeof req.query.toDate === "string" && req.query.toDate.trim()) {
        const endStart = parseYmdToUtcDate(req.query.toDate.trim());
        capturedAtFilter.lte = new Date(endStart.getTime() + 24 * 60 * 60 * 1000 - 1);
      }
      if (Object.keys(capturedAtFilter).length > 0) {
        where.capturedAt = capturedAtFilter;
      }

      const records = await prisma.saudiFinalRecord.findMany({
        where,
        include: {
          patient: { select: { patientCode: true } },
          reference: { select: { name: true } },
          capturedBy: { select: { fullName: true } },
        },
        orderBy: { capturedAt: "desc" },
        take: 300,
      });

      res.json({ records: records.map(serializeSaudiFinal) });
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

        if (input.referenceId) {
          const ref = await tx.reference.findUnique({ where: { id: input.referenceId } });
          if (!ref) throw new HttpError(404, "Selected reference not found");
        }

        const nextPassportRaw = input.passportNo ? input.passportNo.trim() : existing.passportNoRaw;
        const nextPassportNorm = input.passportNo
          ? normalizePassportNo(nextPassportRaw)
          : existing.passportNoNorm;

        const saved = await tx.saudiFinalRecord.update({
          where: { id: recordId },
          data: {
            passengerName: input.passengerName ? input.passengerName.trim() : existing.passengerName,
            passportNoRaw: nextPassportRaw,
            passportNoNorm: nextPassportNorm,
            referenceId:
              input.referenceId !== undefined ? input.referenceId : existing.referenceId,
            notes: input.notes !== undefined ? input.notes : existing.notes,
          },
          include: {
            patient: { select: { patientCode: true } },
            reference: { select: { name: true } },
            capturedBy: { select: { fullName: true } },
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
  requirePermission(PERMISSIONS.SAUDI_FINAL_MANAGE),
  async (req, res, next) => {
    try {
      const recordId = String(req.params.id);
      const record = await prisma.saudiFinalRecord.findUnique({ where: { id: recordId } });
      if (!record) throw new HttpError(404, "Saudi Final record not found");

      if (record.status === "PURGED" || !record.storageKey) {
        res.status(410).json({
          error: "Photograph has been permanently purged per 60-day retention policy",
          code: "SAUDI_FINAL_PHOTO_PURGED",
        });
        return;
      }

      const exists = await storageProvider.exists("r2_saudi_final", record.storageKey);
      if (!exists) {
        throw new HttpError(404, "Photograph file missing from R2 storage");
      }

      const buffer = await storageProvider.getObject("r2_saudi_final", record.storageKey);
      res.setHeader("Content-Type", record.mimeType ?? "image/jpeg");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

saudiFinalRouter.post(
  "/export-zip",
  requirePermission(PERMISSIONS.SAUDI_FINAL_MANAGE),
  async (req, res, next) => {
    try {
      const { recordIds } = saudiFinalExportZipSchema.parse(req.body);
      const uniqueIds = [...new Set(recordIds)];

      const records = await prisma.saudiFinalRecord.findMany({
        where: { id: { in: uniqueIds } },
        orderBy: { capturedAt: "asc" },
      });

      if (records.length !== uniqueIds.length) {
        throw new HttpError(404, "One or more selected Saudi Final records were not found");
      }

      const usedFilenames = new Set<string>();
      const zipEntries: Array<{ filename: string; data: Buffer; mtime: Date }> = [];

      for (const rec of records) {
        if (rec.status === "PURGED" || !rec.storageKey) {
          throw new HttpError(
            400,
            `Cannot export "${rec.passengerName}" (${rec.passportNoRaw}): photograph was already purged`
          );
        }

        const exists = await storageProvider.exists("r2_saudi_final", rec.storageKey);
        if (!exists) {
          throw new HttpError(
            404,
            `Photograph missing from storage for "${rec.passengerName}"`
          );
        }

        const data = await storageProvider.getObject("r2_saudi_final", rec.storageKey);
        const baseName = `${sanitizeExportSegment(rec.passengerName)}_${sanitizeExportSegment(rec.passportNoNorm)}`;
        let filename = `${baseName}.jpg`;
        let counter = 2;
        while (usedFilenames.has(filename)) {
          filename = `${baseName}_${counter}.jpg`;
          counter += 1;
        }
        usedFilenames.add(filename);

        zipEntries.push({ filename, data, mtime: rec.capturedAt });
      }

      const zipBuffer = createZipBuffer(zipEntries);
      const exportedAt = new Date();

      await prisma.$transaction(async (tx) => {
        await tx.saudiFinalRecord.updateMany({
          where: { id: { in: uniqueIds }, status: { not: "PURGED" } },
          data: { status: "EXPORTED", lastExportedAt: exportedAt },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "SAUDI_FINAL_EXPORTED_ZIP",
            entityType: "saudi_final_records",
            entityId: uniqueIds[0]!,
            afterSummary: {
              exportedCount: zipEntries.length,
              filenames: zipEntries.map((z) => z.filename),
            },
            ipAddress: req.ip,
          },
          tx
        );
      });

      const dateSlug = exportedAt.toISOString().slice(0, 10).replace(/-/g, "");
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="saudi-final-export-${dateSlug}.zip"`
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.send(zipBuffer);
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
      const { retentionDays } = saudiFinalPurgeSchema.parse(req.body ?? {});
      const result = await runSaudiFinalRetentionPurge(storageProvider, retentionDays, {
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

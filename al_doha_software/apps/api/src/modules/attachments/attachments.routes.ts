import { Router } from "express";
import multer from "multer";
import {
  ATTACHMENT_COMPUTED_STATUSES,
  ATTACHMENT_TYPES,
  attachmentVerifySchema,
  generateUuidV7,
  normalizePassportNo,
  PERMISSIONS,
  type AttachmentType,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { processAttachmentBuffer } from "../../lib/imageProcessor.js";
import { prisma } from "../../lib/prisma.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";

export const attachmentsRouter = Router();

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

attachmentsRouter.use(requireAuth, requireCsrf);

function parseAttachmentType(raw: string): AttachmentType {
  const upper = raw.toUpperCase();
  if (!ATTACHMENT_TYPES.includes(upper as AttachmentType)) {
    throw new HttpError(400, "Invalid attachment type (must be PHOTO, FINGERPRINT, or XRAY)");
  }
  return upper as AttachmentType;
}

function sanitizeFilename(name: string | undefined): string {
  if (!name) return "upload";
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

attachmentsRouter.get(
  "/",
  requirePermission(PERMISSIONS.ATTACHMENT_VIEW),
  async (req, res, next) => {
    try {
      const type = parseAttachmentType(String(req.query.type ?? "PHOTO"));
      const q = String(req.query.q ?? "").trim();
      const statusRaw = req.query.status ? String(req.query.status) : undefined;
      const fromDate = req.query.fromDate ? String(req.query.fromDate) : undefined;
      const toDate = req.query.toDate ? String(req.query.toDate) : undefined;

      if (
        statusRaw &&
        !ATTACHMENT_COMPUTED_STATUSES.includes(
          statusRaw as (typeof ATTACHMENT_COMPUTED_STATUSES)[number]
        )
      ) {
        throw new HttpError(400, "Invalid status filter");
      }

      const caseWhere: Prisma.MedicalCaseWhereInput = { isArchived: false };
      if (fromDate || toDate) {
        caseWhere.regDate = {
          ...(fromDate ? { gte: new Date(`${fromDate}T00:00:00.000Z`) } : {}),
          ...(toDate ? { lte: new Date(`${toDate}T23:59:59.999Z`) } : {}),
        };
      }
      if (q) {
        const passportNorm = normalizePassportNo(q);
        caseWhere.OR = [
          { regNo: { contains: q, mode: "insensitive" } },
          { patient: { fullName: { contains: q, mode: "insensitive" } } },
          { patient: { patientCode: { contains: q, mode: "insensitive" } } },
          ...(passportNorm
            ? [{ passport: { passportNoNorm: { contains: passportNorm } } }]
            : []),
        ];
      }

      const items = await prisma.attachment.findMany({
        where: {
          attachmentType: type,
          ...(statusRaw
            ? { computedStatus: statusRaw as (typeof ATTACHMENT_COMPUTED_STATUSES)[number] }
            : {}),
          medicalCase: caseWhere,
        },
        orderBy: [{ medicalCase: { regDate: "desc" } }, { updatedAt: "desc" }],
        take: 100,
        include: {
          medicalCase: {
            select: {
              id: true,
              regNo: true,
              regDate: true,
              patient: { select: { id: true, patientCode: true, fullName: true } },
              passport: { select: { passportNoRaw: true } },
            },
          },
          activeVersion: {
            select: {
              id: true,
              versionNo: true,
              mimeType: true,
              byteSize: true,
              widthPx: true,
              heightPx: true,
              verificationStatus: true,
              rejectionReason: true,
              createdAt: true,
              verifiedAt: true,
            },
          },
        },
      });

      // Default list returns metadata only (zero image blobs / zero public URLs)
      res.json({
        items: items.map((a) => ({
          id: a.id,
          caseId: a.caseId,
          regNo: a.medicalCase.regNo,
          regDate: a.medicalCase.regDate.toISOString().slice(0, 10),
          patientId: a.medicalCase.patient.id,
          patientCode: a.medicalCase.patient.patientCode,
          patientName: a.medicalCase.patient.fullName,
          passportNo: a.medicalCase.passport.passportNoRaw,
          attachmentType: a.attachmentType,
          computedStatus: a.computedStatus,
          activeVersionId: a.activeVersionId,
          activeVersion: a.activeVersion
            ? {
                ...a.activeVersion,
                createdAt: a.activeVersion.createdAt.toISOString(),
                verifiedAt: a.activeVersion.verifiedAt?.toISOString() ?? null,
              }
            : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

attachmentsRouter.post(
  "/cases/:caseId/:type/upload",
  requirePermission(PERMISSIONS.ATTACHMENT_UPLOAD),
  upload.single("file"),
  async (req, res, next) => {
    try {
      const caseId = String(req.params.caseId);
      const type = parseAttachmentType(String(req.params.type));
      if (type === "XRAY" && !req.auth!.permissions.has(PERMISSIONS.ATTACHMENT_VERIFY)) {
        throw new HttpError(403, "Forbidden: insufficient X-Ray attachment permission");
      }

      if (!req.file || !req.file.buffer) {
        throw new HttpError(400, "No file provided");
      }

      const mc = await prisma.medicalCase.findUnique({ where: { id: caseId } });
      if (!mc) throw new HttpError(404, "Medical case not found");
      if (mc.isArchived) throw new HttpError(400, "Cannot upload to archived case");

      const processed = await processAttachmentBuffer(type, req.file.buffer);
      const versionId = generateUuidV7();
      const now = new Date();
      const yyyy = String(now.getUTCFullYear());
      const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
      const folder =
        type === "PHOTO" ? "photos" : type === "FINGERPRINT" ? "fingerprints" : "xrays";
      const relativeStorageKey = `${folder}/${yyyy}/${mm}/${caseId}/${versionId}.${processed.ext}`;

      // Save binary outside web root first; if DB fails, clean up file
      await storageProvider.putObject("vps_private", relativeStorageKey, processed.buffer);

      try {
        const result = await prisma.$transaction(async (tx) => {
          let att = await tx.attachment.findUnique({
            where: { caseId_attachmentType: { caseId, attachmentType: type } },
          });
          if (!att) {
            att = await tx.attachment.create({
              data: {
                id: generateUuidV7(),
                caseId,
                attachmentType: type,
                computedStatus: "MISSING",
              },
            });
          }

          const latestVersion = await tx.attachmentVersion.findFirst({
            where: { attachmentId: att.id },
            orderBy: { versionNo: "desc" },
            select: { versionNo: true },
          });
          const nextVersionNo = (latestVersion?.versionNo ?? 0) + 1;

          const version = await tx.attachmentVersion.create({
            data: {
              id: versionId,
              attachmentId: att.id,
              versionNo: nextVersionNo,
              storageProvider: "LOCAL_VPS",
              relativeStorageKey,
              mimeType: processed.mimeType,
              byteSize: processed.byteSize,
              sha256Hex: processed.sha256Hex,
              widthPx: processed.widthPx,
              heightPx: processed.heightPx,
              source: "WEB_UPLOAD",
              originalFilenameSanitized: sanitizeFilename(req.file?.originalname),
              verificationStatus: "UPLOADED",
              uploadedById: req.auth!.id,
            },
          });

          const updatedAtt = await tx.attachment.update({
            where: { id: att.id },
            data: {
              activeVersionId: version.id,
              computedStatus: "UPLOADED",
            },
          });

          if (mc.caseStatus === "READY_FOR_REPORT") {
            await tx.medicalCase.update({
              where: { id: caseId },
              data: { caseStatus: "AWAITING_ATTACHMENTS" },
            });
          }

          await recordAudit(
            {
              actorUserId: req.auth!.id,
              actorRole: req.auth!.roleCode,
              eventType: "ATTACHMENT_UPLOADED",
              entityType: "attachment_version",
              entityId: version.id,
              afterSummary: {
                caseId,
                attachmentType: type,
                versionNo: nextVersionNo,
                mimeType: processed.mimeType,
                byteSize: processed.byteSize,
                sha256Hex: processed.sha256Hex,
              },
              ipAddress: req.ip ?? null,
            },
            tx
          );

          return { att: updatedAtt, version };
        });

        res.status(201).json({
          attachmentId: result.att.id,
          caseId,
          attachmentType: type,
          computedStatus: result.att.computedStatus,
          activeVersionId: result.version.id,
          versionNo: result.version.versionNo,
          mimeType: result.version.mimeType,
          byteSize: result.version.byteSize,
          widthPx: result.version.widthPx,
          heightPx: result.version.heightPx,
          sha256Hex: result.version.sha256Hex,
        });
      } catch (dbErr) {
        await storageProvider.deleteObject("vps_private", relativeStorageKey).catch(() => undefined);
        throw dbErr;
      }
    } catch (err) {
      next(err);
    }
  }
);

attachmentsRouter.get(
  "/versions/:versionId/content",
  requirePermission(PERMISSIONS.ATTACHMENT_VIEW),
  async (req, res, next) => {
    try {
      const versionId = String(req.params.versionId);
      const version = await prisma.attachmentVersion.findUnique({
        where: { id: versionId },
        include: { attachment: { select: { attachmentType: true } } },
      });
      if (!version) throw new HttpError(404, "Attachment version not found");
      if (
        version.attachment.attachmentType === "XRAY" &&
        !req.auth!.permissions.has(PERMISSIONS.ATTACHMENT_VERIFY)
      ) {
        throw new HttpError(403, "Forbidden: insufficient X-Ray attachment permission");
      }

      const data = await storageProvider.getObject(
        "vps_private",
        version.relativeStorageKey
      );

      res.setHeader("Content-Type", version.mimeType);
      res.setHeader("Content-Length", String(data.length));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(data);
    } catch (err) {
      next(err);
    }
  }
);

attachmentsRouter.patch(
  "/versions/:versionId/verify",
  requirePermission(PERMISSIONS.ATTACHMENT_VERIFY),
  async (req, res, next) => {
    try {
      const versionId = String(req.params.versionId);
      const body = attachmentVerifySchema.parse(req.body);

      const version = await prisma.attachmentVersion.findUnique({
        where: { id: versionId },
        include: { attachment: true },
      });
      if (!version) throw new HttpError(404, "Attachment version not found");

      const now = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        const v = await tx.attachmentVersion.update({
          where: { id: versionId },
          data: {
            verificationStatus: body.status,
            verifiedById: req.auth!.id,
            verifiedAt: now,
            rejectionReason: body.status === "REJECTED" ? body.rejectionReason ?? null : null,
          },
        });

        let computedStatus = version.attachment.computedStatus;
        if (version.attachment.activeVersionId === versionId) {
          computedStatus = body.status === "VERIFIED" ? "VERIFIED" : "REJECTED";
          await tx.attachment.update({
            where: { id: version.attachmentId },
            data: { computedStatus },
          });
        }

        // Update informational case readiness if all 3 attachments are VERIFIED (non-blocking per D-06)
        const allCaseAtts = await tx.attachment.findMany({
          where: { caseId: version.attachment.caseId },
        });
        const mc = await tx.medicalCase.findUnique({
          where: { id: version.attachment.caseId },
        });
        if (mc && mc.caseStatus === "AWAITING_ATTACHMENTS") {
          const allVerified =
            allCaseAtts.length === 3 &&
            allCaseAtts.every((a) => a.computedStatus === "VERIFIED");
          if (allVerified) {
            await tx.medicalCase.update({
              where: { id: mc.id },
              data: { caseStatus: "READY_FOR_REPORT" },
            });
          }
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType:
              body.status === "VERIFIED" ? "ATTACHMENT_VERIFIED" : "ATTACHMENT_REJECTED",
            entityType: "attachment_version",
            entityId: versionId,
            beforeSummary: { verificationStatus: version.verificationStatus },
            afterSummary: { verificationStatus: v.verificationStatus, computedStatus },
            reason: body.rejectionReason ?? null,
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return { v, computedStatus };
      });

      res.json({
        versionId: updated.v.id,
        verificationStatus: updated.v.verificationStatus,
        computedStatus: updated.computedStatus,
        rejectionReason: updated.v.rejectionReason,
      });
    } catch (err) {
      next(err);
    }
  }
);

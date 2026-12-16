import crypto from "node:crypto";
import { Router } from "express";
import {
  confirmDeliverySchema,
  formatDateDDMMYYYY,
  generateUuidV7,
  issueSnapshotSchema,
  PERMISSIONS,
  recordPrintEventSchema,
  type IssuedReportSnapshotV1,
  type PermissionCode,
  type ReportFormatCode,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";

export const printingRouter = Router();

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

function requiredPermForFormat(formatCode: ReportFormatCode): PermissionCode {
  if (formatCode === "ONLINE_SIGN") return PERMISSIONS.PRINT_SIGNED;
  if (formatCode === "MONEY_RECEIPT") return PERMISSIONS.PRINT_RECEIPT;
  return PERMISSIONS.PRINT_STANDARD;
}

printingRouter.use(requireAuth, requireCsrf);

printingRouter.get("/branding/:filename", async (req, res, next) => {
  try {
    const filename = String(req.params.filename);
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      throw new HttpError(400, "Invalid branding filename");
    }

    const exists = await storageProvider.exists("vps_private", `branding/${filename}`);
    if (!exists) {
      throw new HttpError(404, "Branding asset not found");
    }

    const buf = await storageProvider.getObject("vps_private", `branding/${filename}`);
    const mime = filename.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

printingRouter.get(
  "/cases/:caseId/snapshots",
  requirePermission(PERMISSIONS.CASE_VIEW),
  async (req, res, next) => {
    try {
      const caseId = String(req.params.caseId);
      const mc = await prisma.medicalCase.findUnique({ where: { id: caseId } });
      if (!mc) throw new HttpError(404, "Medical case not found");

      const [snapshots, deliveryEvents] = await Promise.all([
        prisma.issuedReportSnapshot.findMany({
          where: { caseId },
          orderBy: { issuedAt: "desc" },
          include: {
            issuedBy: { select: { username: true } },
            _count: { select: { printEvents: true } },
          },
        }),
        prisma.deliveryEvent.findMany({
          where: { caseId },
          orderBy: { deliveredAt: "desc" },
          include: { deliveredBy: { select: { username: true } } },
        }),
      ]);

      res.json({
        caseId: mc.id,
        regNo: mc.regNo,
        caseStatus: mc.caseStatus,
        snapshots: snapshots.map((s) => ({
          id: s.id,
          formatCode: s.formatCode,
          snapshotVersion: s.snapshotVersion,
          issuedAt: s.issuedAt.toISOString(),
          issuedBy: s.issuedBy?.username ?? null,
          printCount: s._count.printEvents,
          isRevoked: s.isRevoked,
        })),
        deliveryEvents: deliveryEvents.map((d) => ({
          id: d.id,
          deliveredAt: d.deliveredAt.toISOString(),
          deliveredBy: d.deliveredBy?.username ?? null,
          receivedByName: d.receivedByName,
          receiverPhone: d.receiverPhone,
          notes: d.notes,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

printingRouter.post(
  "/cases/:caseId/snapshots",
  async (req, res, next) => {
    try {
      const caseId = String(req.params.caseId);
      const body = issueSnapshotSchema.parse(req.body);
      const neededPerm = requiredPermForFormat(body.formatCode);
      if (!req.auth!.permissions.has(neededPerm)) {
        res.status(403).json({ error: "Forbidden: insufficient print format permission" });
        return;
      }

      const mc = await prisma.medicalCase.findUnique({
        where: { id: caseId },
        include: {
          patient: true,
          passport: true,
          country: true,
          agency: true,
          exam: true,
          attachments: true,
        },
      });
      if (!mc) throw new HttpError(404, "Medical case not found");
      if (mc.isArchived) throw new HttpError(400, "Cannot print archived case");

      const template = await prisma.reportTemplate.findFirst({
        where: { formatCode: body.formatCode, isActive: true },
        orderBy: { version: "desc" },
      });
      if (!template) {
        throw new HttpError(500, `Active report template missing for ${body.formatCode}`);
      }

      const settings = await prisma.systemSetting.findMany({
        where: { key: { in: ["clinic_letterhead", "public_verify_base_url"] } },
      });
      const letterhead = (settings.find((s) => s.key === "clinic_letterhead")?.valueJson ??
        {}) as { clinicName?: string; address?: string; clinicAddress?: string };
      const verifyCfg = (settings.find((s) => s.key === "public_verify_base_url")
        ?.valueJson ?? {}) as { url?: string };
      const baseUrl = (verifyCfg.url ?? "https://verify.aldohamedical.example").replace(
        /\/+$/,
        ""
      );

      const attMap = new Map(mc.attachments.map((a) => [a.attachmentType, a.activeVersionId]));
      const verificationToken = crypto.randomBytes(32).toString("base64url");
      const ex = mc.exam;
      const medsRaw = Array.isArray(ex?.medicines) ? (ex!.medicines as string[]) : [];

      const payload: IssuedReportSnapshotV1 = {
        schema_version: 1,
        branding: {
          letterhead_key: "house82_letterhead_v1.jpg",
          doctor_sign_key: "doctorsign_v1.png",
          office_seal_key: "officeseal_v1.png",
          clinic_name: letterhead.clinicName ?? "AL DOHA MEDICAL CENTER",
          clinic_address:
            letterhead.address ??
            letterhead.clinicAddress ??
            "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213",
        },
        case: {
          reg_no: mc.regNo,
          reg_date: formatDateDDMMYYYY(mc.regDate.toISOString().slice(0, 10)),
          exam_date: formatDateDDMMYYYY(
            (mc.examDate ?? mc.regDate).toISOString().slice(0, 10)
          ),
          expiry_date: formatDateDDMMYYYY(mc.expiryDate?.toISOString().slice(0, 10)),
          country: mc.country.name,
          company: mc.companyName ?? "",
          agency: mc.agency?.name ?? "",
          medical_status: mc.medicalStatus.replace("_", " "),
          remarks: mc.remarks ?? "",
          receipt: {
            amount: mc.receiptAmountText ?? "",
            paid: mc.receiptPaidText ?? "",
            in_word: mc.receiptInWord ?? "",
          },
        },
        patient: {
          full_name: mc.patient.fullName,
          father_name: mc.patient.fatherName ?? "",
          mother_name: mc.patient.motherName ?? "",
          passport_no: mc.passport.passportNoRaw,
          dob: formatDateDDMMYYYY(mc.patient.dateOfBirth?.toISOString().slice(0, 10)),
          age_years: mc.ageYears,
          gender: mc.patient.gender,
          marital_status: mc.patient.maritalStatus,
          religion: mc.patient.religion ?? "",
          nationality: mc.patient.nationality,
          issue_date: formatDateDDMMYYYY(mc.passport.issueDate?.toISOString().slice(0, 10)),
          issue_place: mc.passport.issuePlace ?? "",
        },
        vitals_and_lab: {
          height_cm: ex?.heightCm ?? "",
          weight_kg: ex?.weightKg ?? "",
          bp: ex?.bp ?? "",
          pulse_bpm: ex?.pulseBpm ?? "",
          chest_xray: ex?.chestXrayFinding ?? "",
          sugar: ex?.urineSugar ?? "",
          albumin: ex?.urineAlbumin ?? "",
          malaria: ex?.malaria ?? "",
          microfilaria: ex?.microfilaria ?? "",
          blood_group: ex?.bloodGroup ?? "",
          haemoglobin: ex?.haemoglobin ?? "",
          rbs: ex?.rbs ?? "",
          s_bilirubin: ex?.sBilirubin ?? "",
          sgpt: ex?.sgpt ?? "",
          sgot: ex?.sgot ?? "",
          creatinine: ex?.creatinine ?? "",
          hiv: ex?.hiv ?? "",
          hbsag: ex?.hbsag ?? "",
          anti_hcv: ex?.antiHcv ?? "",
          vdrl: ex?.vdrl ?? "NON-REACTIVE",
          tpha: ex?.tpha ?? "NEGATIVE",
          pregnancy: ex?.pregnancy ?? "NOT APPLICABLE",
          opiates: ex?.opiates ?? "NEGATIVE",
          amphetamine: ex?.amphetamine ?? "NEGATIVE",
          cannabinoids: ex?.cannabinoids ?? "NEGATIVE",
          leprosy: ex?.leprosy ?? "Not Applicable",
        },
        single_test: {
          test_name: ex?.singleTestName ?? "",
          result: ex?.singleTestResult ?? "",
          comments: ex?.singleTestComments ?? "",
          medicines: [
            medsRaw[0] ?? "",
            medsRaw[1] ?? "",
            medsRaw[2] ?? "",
            medsRaw[3] ?? "",
          ],
        },
        media_versions: {
          photo_version_id: attMap.get("PHOTO") ?? null,
          fingerprint_version_id: attMap.get("FINGERPRINT") ?? null,
          xray_version_id: attMap.get("XRAY") ?? null,
        },
        verification: {
          token: verificationToken,
          qr_url: `${baseUrl}/verify/${verificationToken}`,
        },
      };

      const snapshot = await prisma.$transaction(async (tx) => {
        const latest = await tx.issuedReportSnapshot.findFirst({
          where: { caseId, formatCode: body.formatCode },
          orderBy: { snapshotVersion: "desc" },
          select: { snapshotVersion: true },
        });
        const snapshotVersion = (latest?.snapshotVersion ?? 0) + 1;

        const created = await tx.issuedReportSnapshot.create({
          data: {
            id: generateUuidV7(),
            caseId,
            formatCode: body.formatCode,
            templateId: template.id,
            snapshotVersion,
            verificationToken,
            payloadJson: payload as unknown as Prisma.InputJsonValue,
            issuedById: req.auth!.id,
          },
        });

        if (
          mc.caseStatus === "DRAFT" ||
          mc.caseStatus === "AWAITING_ATTACHMENTS" ||
          mc.caseStatus === "READY_FOR_REPORT"
        ) {
          await tx.medicalCase.update({
            where: { id: caseId },
            data: { caseStatus: "ISSUED" },
          });
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "REPORT_SNAPSHOT_ISSUED",
            entityType: "issued_report_snapshot",
            entityId: created.id,
            afterSummary: {
              caseId,
              regNo: mc.regNo,
              formatCode: body.formatCode,
              snapshotVersion,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return created;
      });

      res.status(201).json({
        id: snapshot.id,
        caseId: snapshot.caseId,
        formatCode: snapshot.formatCode,
        snapshotVersion: snapshot.snapshotVersion,
        verificationToken: snapshot.verificationToken,
        issuedAt: snapshot.issuedAt.toISOString(),
        payload: snapshot.payloadJson,
      });
    } catch (err) {
      next(err);
    }
  }
);

printingRouter.get("/snapshots/:snapshotId", async (req, res, next) => {
  try {
    const snapshotId = String(req.params.snapshotId);
    const snapshot = await prisma.issuedReportSnapshot.findUnique({
      where: { id: snapshotId },
      include: {
        template: { select: { version: true, paperSize: true } },
        printEvents: {
          orderBy: { printedAt: "desc" },
          include: { printedBy: { select: { username: true } } },
        },
      },
    });
    if (!snapshot) throw new HttpError(404, "Report snapshot not found");

    const neededPerm = requiredPermForFormat(snapshot.formatCode as ReportFormatCode);
    if (!req.auth!.permissions.has(neededPerm)) {
      res.status(403).json({ error: "Forbidden: insufficient print format permission" });
      return;
    }

    res.json({
      id: snapshot.id,
      caseId: snapshot.caseId,
      formatCode: snapshot.formatCode,
      templateVersion: snapshot.template.version,
      paperSize: snapshot.template.paperSize,
      snapshotVersion: snapshot.snapshotVersion,
      issuedAt: snapshot.issuedAt.toISOString(),
      isRevoked: snapshot.isRevoked,
      payload: snapshot.payloadJson,
      printEvents: snapshot.printEvents.map((pe) => ({
        id: pe.id,
        printedAt: pe.printedAt.toISOString(),
        printedBy: pe.printedBy?.username ?? null,
        isReprint: pe.isReprint,
        reprintReason: pe.reprintReason,
      })),
    });
  } catch (err) {
    next(err);
  }
});

printingRouter.post("/snapshots/:snapshotId/print-events", async (req, res, next) => {
  try {
    const snapshotId = String(req.params.snapshotId);
    const body = recordPrintEventSchema.parse(req.body ?? {});

    const snapshot = await prisma.issuedReportSnapshot.findUnique({
      where: { id: snapshotId },
      include: {
        medicalCase: { select: { id: true, caseStatus: true, regNo: true } },
        _count: { select: { printEvents: true } },
      },
    });
    if (!snapshot) throw new HttpError(404, "Report snapshot not found");

    const neededPerm = requiredPermForFormat(snapshot.formatCode as ReportFormatCode);
    if (!req.auth!.permissions.has(neededPerm)) {
      res.status(403).json({ error: "Forbidden: insufficient print format permission" });
      return;
    }

    const isReprint = snapshot._count.printEvents > 0;
    const event = await prisma.$transaction(async (tx) => {
      const pe = await tx.printEvent.create({
        data: {
          id: generateUuidV7(),
          snapshotId,
          printedById: req.auth!.id,
          isReprint,
          reprintReason: body.reprintReason ?? null,
        },
      });

      // Printing never auto-marks DELIVERED (FR-PAT-10)
      if (snapshot.medicalCase.caseStatus === "ISSUED") {
        await tx.medicalCase.update({
          where: { id: snapshot.caseId },
          data: { caseStatus: "PRINTED" },
        });
      }

      await recordAudit(
        {
          actorUserId: req.auth!.id,
          actorRole: req.auth!.roleCode,
          eventType: "REPORT_PRINTED",
          entityType: "print_event",
          entityId: pe.id,
          afterSummary: {
            snapshotId,
            caseId: snapshot.caseId,
            regNo: snapshot.medicalCase.regNo,
            formatCode: snapshot.formatCode,
            isReprint,
          },
          reason: body.reprintReason ?? null,
          ipAddress: req.ip ?? null,
        },
        tx
      );

      return pe;
    });

    res.status(201).json({
      id: event.id,
      snapshotId,
      isReprint: event.isReprint,
      printedAt: event.printedAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

printingRouter.post(
  "/cases/:caseId/deliver",
  requirePermission(PERMISSIONS.DELIVERY_CONFIRM),
  async (req, res, next) => {
    try {
      const caseId = String(req.params.caseId);
      const body = confirmDeliverySchema.parse(req.body);

      const mc = await prisma.medicalCase.findUnique({ where: { id: caseId } });
      if (!mc) throw new HttpError(404, "Medical case not found");
      if (mc.isArchived) throw new HttpError(400, "Cannot deliver archived case");

      const delivery = await prisma.$transaction(async (tx) => {
        const de = await tx.deliveryEvent.create({
          data: {
            id: generateUuidV7(),
            caseId,
            deliveredById: req.auth!.id,
            receivedByName: body.receivedByName,
            receiverPhone: body.receiverPhone,
            notes: body.notes,
          },
        });

        await tx.medicalCase.update({
          where: { id: caseId },
          data: { caseStatus: "DELIVERED" },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "REPORT_DELIVERED",
            entityType: "delivery_event",
            entityId: de.id,
            afterSummary: {
              caseId,
              regNo: mc.regNo,
              receivedByName: body.receivedByName,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return de;
      });

      res.status(201).json({
        id: delivery.id,
        caseId,
        caseStatus: "DELIVERED",
        deliveredAt: delivery.deliveredAt.toISOString(),
        receivedByName: delivery.receivedByName,
      });
    } catch (err) {
      next(err);
    }
  }
);

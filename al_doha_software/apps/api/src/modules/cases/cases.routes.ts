import { Router } from "express";
import {
  ATTACHMENT_TYPES,
  calculateAgeAtRegDate,
  calculateExpiryDate,
  caseArchiveSchema,
  caseCreateSchema,
  caseListQuerySchema,
  caseUpdateSchema,
  generateUuidV7,
  normalizePassportNo,
  normalizeRegNo,
  PERMISSIONS,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";

export const casesRouter = Router();

casesRouter.use(requireAuth, requireCsrf);

function toUtcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function toIsoDate(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

casesRouter.get(
  "/check-reg-no",
  requirePermission(PERMISSIONS.CASE_VIEW),
  async (req, res, next) => {
    try {
      const raw = String(req.query.regNo ?? "");
      const excludeCaseId = req.query.excludeCaseId
        ? String(req.query.excludeCaseId)
        : null;
      const norm = normalizeRegNo(raw);

      if (!norm) {
        res.json({ available: false, normalizedRegNo: "", reason: "empty" });
        return;
      }

      const rows = await prisma.$queryRaw<
        Array<{ id: string; reg_no: string; full_name: string }>
      >`
        SELECT mc.id, mc.reg_no, p.full_name
        FROM medical_cases mc
        JOIN patients p ON p.id = mc.patient_id
        WHERE UPPER(TRIM(mc.reg_no)) = ${norm}
        LIMIT 1
      `;

      const match = rows[0];
      if (!match || (excludeCaseId && match.id === excludeCaseId)) {
        res.json({ available: true, normalizedRegNo: norm });
        return;
      }

      res.json({
        available: false,
        normalizedRegNo: norm,
        conflict: {
          caseId: match.id,
          regNo: match.reg_no,
          patientName: match.full_name,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

casesRouter.get(
  "/lookup-by-reg-no",
  requirePermission(PERMISSIONS.CASE_VIEW),
  async (req, res, next) => {
    try {
      const raw = String(req.query.regNo ?? "");
      const norm = normalizeRegNo(raw);
      if (!norm) {
        res.json({ found: false });
        return;
      }

      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM medical_cases
        WHERE UPPER(TRIM(reg_no)) = ${norm}
          AND is_archived = false
        LIMIT 1
      `;
      const id = rows[0]?.id;
      if (!id) {
        res.json({ found: false });
        return;
      }

      const mc = await prisma.medicalCase.findUnique({
        where: { id },
        include: {
          patient: { select: { fullName: true } },
          passport: { select: { passportNoRaw: true } },
          country: { select: { name: true } },
          attachments: true,
        },
      });
      if (!mc) {
        res.json({ found: false });
        return;
      }

      const attMap = new Map(mc.attachments.map((a) => [a.attachmentType, a]));
      const fp = attMap.get("FINGERPRINT");
      const ph = attMap.get("PHOTO");
      const xr = attMap.get("XRAY");

      res.json({
        found: true,
        case: {
          id: mc.id,
          regNo: mc.regNo,
          patientName: mc.patient.fullName,
          passportNo: mc.passport.passportNoRaw,
          countryName: mc.country.name,
          regDate: toIsoDate(mc.regDate),
          fingerprintStatus: fp?.computedStatus ?? "MISSING",
          fingerprintVersionId: fp?.activeVersionId ?? null,
          photoStatus: ph?.computedStatus ?? "MISSING",
          xrayStatus: xr?.computedStatus ?? "MISSING",
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

casesRouter.get(
  "/",
  requirePermission(PERMISSIONS.CASE_VIEW),
  async (req, res, next) => {
    try {
      const q = caseListQuerySchema.parse(req.query);
      const where: Prisma.MedicalCaseWhereInput = {};

      if (!q.includeArchived) {
        where.isArchived = false;
      }
      if (q.countryId) where.countryId = q.countryId;
      if (q.medicalTypeId) where.medicalTypeId = q.medicalTypeId;
      if (q.agencyId) where.agencyId = q.agencyId;
      if (q.referenceId) where.referenceId = q.referenceId;
      if (q.caseStatus) where.caseStatus = q.caseStatus;

      if (q.fromDate || q.toDate) {
        where.regDate = {
          ...(q.fromDate ? { gte: toUtcDate(q.fromDate) } : {}),
          ...(q.toDate ? { lte: toUtcDate(q.toDate) } : {}),
        };
      }

      if (q.attachmentStatus) {
        where.attachments = {
          some: { computedStatus: q.attachmentStatus },
        };
      }

      if (q.q && q.q.length > 0) {
        const passportNorm = normalizePassportNo(q.q);
        where.OR = [
          { regNo: { contains: q.q, mode: "insensitive" } },
          { patient: { fullName: { contains: q.q, mode: "insensitive" } } },
          { patient: { patientCode: { contains: q.q, mode: "insensitive" } } },
          ...(passportNorm
            ? [{ passport: { passportNoNorm: { contains: passportNorm } } }]
            : []),
        ];
      }

      const skip = (q.page - 1) * q.pageSize;
      const [total, rows] = await Promise.all([
        prisma.medicalCase.count({ where }),
        prisma.medicalCase.findMany({
          where,
          orderBy: [{ regDate: "desc" }, { createdAt: "desc" }],
          skip,
          take: q.pageSize,
          include: {
            patient: { select: { id: true, patientCode: true, fullName: true } },
            passport: { select: { passportNoRaw: true } },
            country: { select: { id: true, name: true } },
            medicalType: { select: { id: true, name: true } },
            agency: { select: { id: true, name: true } },
            reference: { select: { id: true, name: true } },
            attachments: {
              select: {
                attachmentType: true,
                computedStatus: true,
                activeVersionId: true,
              },
            },
          },
        }),
      ]);

      res.json({
        total,
        page: q.page,
        pageSize: q.pageSize,
        items: rows.map((mc) => {
          const attMap = new Map(
            mc.attachments.map((a) => [a.attachmentType, a])
          );
          return {
            id: mc.id,
            patientId: mc.patient.id,
            patientName: mc.patient.fullName,
            passportNo: mc.passport.passportNoRaw,
            patientCode: mc.patient.patientCode,
            regNo: mc.regNo,
            countryName: mc.country.name,
            medicalTypeName: mc.medicalType?.name ?? null,
            agencyName: mc.agency?.name ?? null,
            regDate: mc.regDate.toISOString().slice(0, 10),
            reportDate: (mc.examDate ?? mc.regDate).toISOString().slice(0, 10),
            referenceName: mc.reference?.name ?? null,
            photoStatus: attMap.get("PHOTO")?.computedStatus ?? "MISSING",
            fingerprintStatus: attMap.get("FINGERPRINT")?.computedStatus ?? "MISSING",
            xrayStatus: attMap.get("XRAY")?.computedStatus ?? "MISSING",
            medicalStatus: mc.medicalStatus,
            caseStatus: mc.caseStatus,
            deliveryStatus: mc.caseStatus === "DELIVERED" ? "DELIVERED" : "PENDING",
            isArchived: mc.isArchived,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

casesRouter.get(
  "/:id",
  requirePermission(PERMISSIONS.CASE_VIEW),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const mc = await prisma.medicalCase.findUnique({
        where: { id },
        include: {
          patient: true,
          passport: true,
          country: { select: { id: true, name: true } },
          medicalType: { select: { id: true, code: true, name: true } },
          agency: { select: { id: true, name: true } },
          reference: { select: { id: true, name: true } },
          exam: true,
          attachments: {
            include: {
              activeVersion: {
                select: {
                  id: true,
                  versionNo: true,
                  mimeType: true,
                  byteSize: true,
                  verificationStatus: true,
                  rejectionReason: true,
                  createdAt: true,
                },
              },
            },
          },
        },
      });
      if (!mc) throw new HttpError(404, "Medical case not found");

      res.json({
        id: mc.id,
        regNo: mc.regNo,
        regDate: mc.regDate.toISOString().slice(0, 10),
        examDate: toIsoDate(mc.examDate),
        expiryDate: toIsoDate(mc.expiryDate),
        countryId: mc.countryId,
        countryName: mc.country.name,
        medicalTypeId: mc.medicalTypeId,
        medicalTypeName: mc.medicalType?.name ?? null,
        agencyId: mc.agencyId,
        agencyName: mc.agency?.name ?? null,
        referenceId: mc.referenceId,
        referenceName: mc.reference?.name ?? null,
        companyName: mc.companyName,
        ageYears: mc.ageYears,
        medicalStatus: mc.medicalStatus,
        remarks: mc.remarks,
        receiptAmountText: mc.receiptAmountText,
        receiptPaidText: mc.receiptPaidText,
        receiptInWord: mc.receiptInWord,
        caseStatus: mc.caseStatus,
        isArchived: mc.isArchived,
        patient: {
          id: mc.patient.id,
          patientCode: mc.patient.patientCode,
          fullName: mc.patient.fullName,
          fatherName: mc.patient.fatherName,
          motherName: mc.patient.motherName,
          dateOfBirth: toIsoDate(mc.patient.dateOfBirth),
          gender: mc.patient.gender,
          maritalStatus: mc.patient.maritalStatus,
          religion: mc.patient.religion,
          nationality: mc.patient.nationality,
        },
        passport: {
          id: mc.passport.id,
          passportNo: mc.passport.passportNoRaw,
          issueDate: toIsoDate(mc.passport.issueDate),
          issuePlace: mc.passport.issuePlace,
        },
        exam: mc.exam,
        attachments: mc.attachments.map((a) => ({
          id: a.id,
          attachmentType: a.attachmentType,
          computedStatus: a.computedStatus,
          activeVersionId: a.activeVersionId,
          activeVersion: a.activeVersion
            ? {
                ...a.activeVersion,
                createdAt: a.activeVersion.createdAt.toISOString(),
              }
            : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

casesRouter.post(
  "/",
  requirePermission(PERMISSIONS.CASE_CREATE),
  async (req, res, next) => {
    try {
      const body = caseCreateSchema.parse(req.body);
      const regNoTrimmed = body.regNo.trim();
      const passportNorm = normalizePassportNo(body.passportNo);
      const expiryIso = body.expiryDate ?? calculateExpiryDate(body.regDate);
      let computedAge = body.ageYears ?? null;
      if (body.dateOfBirth) {
        try {
          computedAge = calculateAgeAtRegDate(body.dateOfBirth, body.regDate);
        } catch (err) {
          throw new HttpError(400, (err as Error).message);
        }
      }

      const created = await prisma.$transaction(async (tx) => {
        let patientId = body.existingPatientId ?? null;
        let passportId: string | null = null;

        if (patientId) {
          const existingPatient = await tx.patient.findUnique({
            where: { id: patientId },
          });
          if (!existingPatient) {
            throw new HttpError(404, "Selected existing patient not found");
          }

          await tx.patient.update({
            where: { id: patientId },
            data: {
              fullName: body.fullName,
              fatherName: body.fatherName,
              motherName: body.motherName,
              dateOfBirth: body.dateOfBirth ? toUtcDate(body.dateOfBirth) : existingPatient.dateOfBirth,
              gender: body.gender,
              maritalStatus: body.maritalStatus,
              religion: body.religion,
              nationality: body.nationality.trim(),
              primaryPassportNoNorm: passportNorm,
            },
          });

          const existingPassport = await tx.patientPassport.findFirst({
            where: {
              patientId,
              passportNoNorm: passportNorm,
              nationality: { equals: body.nationality.trim(), mode: "insensitive" },
            },
          });

          if (existingPassport) {
            const pp = await tx.patientPassport.update({
              where: { id: existingPassport.id },
              data: {
                passportNoRaw: body.passportNo.trim(),
                issueDate: body.passportIssueDate ? toUtcDate(body.passportIssueDate) : existingPassport.issueDate,
                issuePlace: body.passportIssuePlace ?? existingPassport.issuePlace,
                isCurrent: true,
              },
            });
            passportId = pp.id;
          } else {
            await tx.patientPassport.updateMany({
              where: { patientId, isCurrent: true },
              data: { isCurrent: false },
            });
            const newPp = await tx.patientPassport.create({
              data: {
                id: generateUuidV7(),
                patientId,
                passportNoRaw: body.passportNo.trim(),
                passportNoNorm: passportNorm,
                issueDate: body.passportIssueDate ? toUtcDate(body.passportIssueDate) : null,
                issuePlace: body.passportIssuePlace,
                nationality: body.nationality.trim(),
                isCurrent: true,
              },
            });
            passportId = newPp.id;
          }
        } else {
          const seqRows = await tx.$queryRaw<Array<{ nextval: bigint }>>`
            SELECT nextval('patient_code_seq')
          `;
          const seqNum = Number(seqRows[0]!.nextval);
          const patientCode = `PAT-${String(seqNum).padStart(6, "0")}`;

          const p = await tx.patient.create({
            data: {
              id: generateUuidV7(),
              patientCode,
              fullName: body.fullName,
              fatherName: body.fatherName,
              motherName: body.motherName,
              dateOfBirth: body.dateOfBirth ? toUtcDate(body.dateOfBirth) : null,
              gender: body.gender,
              maritalStatus: body.maritalStatus,
              religion: body.religion,
              nationality: body.nationality.trim(),
              primaryPassportNoNorm: passportNorm,
              createdById: req.auth!.id,
            },
          });
          patientId = p.id;

          const pp = await tx.patientPassport.create({
            data: {
              id: generateUuidV7(),
              patientId,
              passportNoRaw: body.passportNo.trim(),
              passportNoNorm: passportNorm,
              issueDate: body.passportIssueDate ? toUtcDate(body.passportIssueDate) : null,
              issuePlace: body.passportIssuePlace,
              nationality: body.nationality.trim(),
              isCurrent: true,
            },
          });
          passportId = pp.id;
        }

        const caseId = generateUuidV7();
        const mc = await tx.medicalCase.create({
          data: {
            id: caseId,
            regNo: regNoTrimmed,
            patientId,
            passportId,
            medicalTypeId: body.medicalTypeId,
            countryId: body.countryId,
            agencyId: body.agencyId,
            referenceId: body.referenceId,
            companyName: body.companyName,
            regDate: toUtcDate(body.regDate),
            examDate: body.examDate ? toUtcDate(body.examDate) : null,
            expiryDate: toUtcDate(expiryIso),
            ageYears: computedAge,
            medicalStatus: body.medicalStatus,
            remarks: body.remarks,
            receiptAmountText: body.receiptAmountText,
            receiptPaidText: body.receiptPaidText,
            receiptInWord: body.receiptInWord,
            caseStatus: body.saveAsDraft ? "DRAFT" : "AWAITING_ATTACHMENTS",
            createdById: req.auth!.id,
          },
        });

        await tx.medicalCaseExam.create({
          data: {
            caseId,
            heightCm: body.heightCm,
            weightKg: body.weightKg,
            bp: body.bp,
            pulseBpm: body.pulseBpm,
            chestXrayFinding: body.chestXrayFinding,
            urineSugar: body.urineSugar,
            urineAlbumin: body.urineAlbumin,
            malaria: body.malaria,
            microfilaria: body.microfilaria,
            bloodGroup: body.bloodGroup,
            haemoglobin: body.haemoglobin,
            rbs: body.rbs,
            sBilirubin: body.sBilirubin,
            sgpt: body.sgpt,
            sgot: body.sgot,
            creatinine: body.creatinine,
            hiv: body.hiv,
            hbsag: body.hbsag,
            antiHcv: body.antiHcv,
            vdrl: body.vdrl,
            tpha: body.tpha,
            pregnancy: body.pregnancy,
            opiates: body.opiates,
            amphetamine: body.amphetamine,
            cannabinoids: body.cannabinoids,
            leprosy: body.leprosy,
            singleTestName: body.singleTestName,
            singleTestResult: body.singleTestResult,
            singleTestComments: body.singleTestComments,
            medicines: body.medicines,
          },
        });

        await tx.attachment.createMany({
          data: ATTACHMENT_TYPES.map((attachmentType) => ({
            id: generateUuidV7(),
            caseId,
            attachmentType,
            computedStatus: "MISSING",
          })),
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "CASE_CREATED",
            entityType: "medical_case",
            entityId: caseId,
            afterSummary: {
              regNo: regNoTrimmed,
              patientId,
              caseStatus: mc.caseStatus,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return mc;
      });

      res.status(201).json({
        id: created.id,
        regNo: created.regNo,
        patientId: created.patientId,
        caseStatus: created.caseStatus,
        ageYears: created.ageYears,
        expiryDate: toIsoDate(created.expiryDate),
      });
    } catch (err) {
      next(err);
    }
  }
);

casesRouter.patch(
  "/:id",
  requirePermission(PERMISSIONS.CASE_EDIT),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = caseUpdateSchema.parse(req.body);

      const existing = await prisma.medicalCase.findUnique({
        where: { id },
        include: { patient: true, passport: true, exam: true },
      });
      if (!existing) throw new HttpError(404, "Medical case not found");
      if (existing.isArchived) {
        throw new HttpError(400, "Archived cases cannot be edited");
      }

      const effectiveRegDate = body.regDate ?? toIsoDate(existing.regDate)!;
      const effectiveDob =
        body.dateOfBirth !== undefined
          ? body.dateOfBirth
          : toIsoDate(existing.patient.dateOfBirth);

      let nextAgeYears =
        body.ageYears !== undefined ? body.ageYears : existing.ageYears;

      // Dynamic Age Recalculation whenever REG. DATE or DOB changes (or DOB exists & REG. DATE changed)
      if (effectiveDob && (body.regDate !== undefined || body.dateOfBirth !== undefined)) {
        try {
          nextAgeYears = calculateAgeAtRegDate(effectiveDob, effectiveRegDate);
        } catch (err) {
          throw new HttpError(400, (err as Error).message);
        }
      }

      let nextExpiryDate = existing.expiryDate;
      if (body.expiryDate !== undefined) {
        nextExpiryDate = body.expiryDate ? toUtcDate(body.expiryDate) : null;
      } else if (body.regDate !== undefined) {
        nextExpiryDate = toUtcDate(calculateExpiryDate(effectiveRegDate));
      }

      const nextCaseStatus =
        body.saveAsDraft === true
          ? "DRAFT"
          : body.saveAsDraft === false && existing.caseStatus === "DRAFT"
            ? "AWAITING_ATTACHMENTS"
            : existing.caseStatus;

      const updated = await prisma.$transaction(async (tx) => {
        const nextPassportNo = body.passportNo?.trim() ?? existing.passport.passportNoRaw;
        const nextPassportNorm = normalizePassportNo(nextPassportNo);
        const nextNationality = body.nationality?.trim() ?? existing.patient.nationality;

        await tx.patient.update({
          where: { id: existing.patientId },
          data: {
            fullName: body.fullName ?? existing.patient.fullName,
            fatherName:
              body.fatherName !== undefined ? body.fatherName : existing.patient.fatherName,
            motherName:
              body.motherName !== undefined ? body.motherName : existing.patient.motherName,
            dateOfBirth:
              body.dateOfBirth !== undefined
                ? body.dateOfBirth
                  ? toUtcDate(body.dateOfBirth)
                  : null
                : existing.patient.dateOfBirth,
            gender: body.gender ?? existing.patient.gender,
            maritalStatus: body.maritalStatus ?? existing.patient.maritalStatus,
            religion: body.religion !== undefined ? body.religion : existing.patient.religion,
            nationality: nextNationality,
            primaryPassportNoNorm: nextPassportNorm,
          },
        });

        await tx.patientPassport.update({
          where: { id: existing.passportId },
          data: {
            passportNoRaw: nextPassportNo,
            passportNoNorm: nextPassportNorm,
            issueDate:
              body.passportIssueDate !== undefined
                ? body.passportIssueDate
                  ? toUtcDate(body.passportIssueDate)
                  : null
                : existing.passport.issueDate,
            issuePlace:
              body.passportIssuePlace !== undefined
                ? body.passportIssuePlace
                : existing.passport.issuePlace,
            nationality: nextNationality,
          },
        });

        const mc = await tx.medicalCase.update({
          where: { id },
          data: {
            regNo: body.regNo?.trim() ?? existing.regNo,
            medicalTypeId:
              body.medicalTypeId !== undefined ? body.medicalTypeId : existing.medicalTypeId,
            countryId: body.countryId ?? existing.countryId,
            agencyId: body.agencyId !== undefined ? body.agencyId : existing.agencyId,
            referenceId:
              body.referenceId !== undefined ? body.referenceId : existing.referenceId,
            companyName:
              body.companyName !== undefined ? body.companyName : existing.companyName,
            regDate: toUtcDate(effectiveRegDate),
            examDate:
              body.examDate !== undefined
                ? body.examDate
                  ? toUtcDate(body.examDate)
                  : null
                : existing.examDate,
            expiryDate: nextExpiryDate,
            ageYears: nextAgeYears,
            medicalStatus: body.medicalStatus ?? existing.medicalStatus,
            remarks: body.remarks !== undefined ? body.remarks : existing.remarks,
            receiptAmountText:
              body.receiptAmountText !== undefined
                ? body.receiptAmountText
                : existing.receiptAmountText,
            receiptPaidText:
              body.receiptPaidText !== undefined
                ? body.receiptPaidText
                : existing.receiptPaidText,
            receiptInWord:
              body.receiptInWord !== undefined ? body.receiptInWord : existing.receiptInWord,
            caseStatus: nextCaseStatus,
          },
        });

        const ex = existing.exam;
        if (ex) {
          await tx.medicalCaseExam.update({
            where: { caseId: id },
            data: {
              heightCm: body.heightCm !== undefined ? body.heightCm : ex.heightCm,
              weightKg: body.weightKg !== undefined ? body.weightKg : ex.weightKg,
              bp: body.bp !== undefined ? body.bp : ex.bp,
              pulseBpm: body.pulseBpm !== undefined ? body.pulseBpm : ex.pulseBpm,
              chestXrayFinding:
                body.chestXrayFinding !== undefined
                  ? body.chestXrayFinding
                  : ex.chestXrayFinding,
              urineSugar: body.urineSugar !== undefined ? body.urineSugar : ex.urineSugar,
              urineAlbumin:
                body.urineAlbumin !== undefined ? body.urineAlbumin : ex.urineAlbumin,
              malaria: body.malaria !== undefined ? body.malaria : ex.malaria,
              microfilaria:
                body.microfilaria !== undefined ? body.microfilaria : ex.microfilaria,
              bloodGroup: body.bloodGroup !== undefined ? body.bloodGroup : ex.bloodGroup,
              haemoglobin: body.haemoglobin !== undefined ? body.haemoglobin : ex.haemoglobin,
              rbs: body.rbs !== undefined ? body.rbs : ex.rbs,
              sBilirubin: body.sBilirubin !== undefined ? body.sBilirubin : ex.sBilirubin,
              sgpt: body.sgpt !== undefined ? body.sgpt : ex.sgpt,
              sgot: body.sgot !== undefined ? body.sgot : ex.sgot,
              creatinine: body.creatinine !== undefined ? body.creatinine : ex.creatinine,
              hiv: body.hiv !== undefined ? body.hiv : ex.hiv,
              hbsag: body.hbsag !== undefined ? body.hbsag : ex.hbsag,
              antiHcv: body.antiHcv !== undefined ? body.antiHcv : ex.antiHcv,
              vdrl: body.vdrl ?? ex.vdrl,
              tpha: body.tpha ?? ex.tpha,
              pregnancy: body.pregnancy ?? ex.pregnancy,
              opiates: body.opiates ?? ex.opiates,
              amphetamine: body.amphetamine ?? ex.amphetamine,
              cannabinoids: body.cannabinoids ?? ex.cannabinoids,
              leprosy: body.leprosy ?? ex.leprosy,
              singleTestName:
                body.singleTestName !== undefined ? body.singleTestName : ex.singleTestName,
              singleTestResult:
                body.singleTestResult !== undefined ? body.singleTestResult : ex.singleTestResult,
              singleTestComments:
                body.singleTestComments !== undefined
                  ? body.singleTestComments
                  : ex.singleTestComments,
              medicines: body.medicines !== undefined ? body.medicines : (ex.medicines as Prisma.InputJsonValue),
            },
          });
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "CASE_UPDATED",
            entityType: "medical_case",
            entityId: id,
            beforeSummary: {
              regNo: existing.regNo,
              regDate: toIsoDate(existing.regDate),
              ageYears: existing.ageYears,
              medicalStatus: existing.medicalStatus,
            },
            afterSummary: {
              regNo: mc.regNo,
              regDate: toIsoDate(mc.regDate),
              ageYears: mc.ageYears,
              medicalStatus: mc.medicalStatus,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return mc;
      });

      res.json({
        id: updated.id,
        regNo: updated.regNo,
        regDate: toIsoDate(updated.regDate),
        expiryDate: toIsoDate(updated.expiryDate),
        ageYears: updated.ageYears,
        caseStatus: updated.caseStatus,
      });
    } catch (err) {
      next(err);
    }
  }
);

casesRouter.patch(
  "/:id/archive",
  requirePermission(PERMISSIONS.CASE_ARCHIVE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = caseArchiveSchema.parse(req.body);
      const existing = await prisma.medicalCase.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Medical case not found");

      const updated = await prisma.$transaction(async (tx) => {
        const mc = await tx.medicalCase.update({
          where: { id },
          data: {
            caseStatus: body.status,
            isArchived: body.status === "ARCHIVED",
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: body.status === "ARCHIVED" ? "CASE_ARCHIVED" : "CASE_CANCELLED",
            entityType: "medical_case",
            entityId: id,
            beforeSummary: { caseStatus: existing.caseStatus, isArchived: existing.isArchived },
            afterSummary: { caseStatus: mc.caseStatus, isArchived: mc.isArchived },
            reason: body.reason,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return mc;
      });

      res.json({
        id: updated.id,
        caseStatus: updated.caseStatus,
        isArchived: updated.isArchived,
      });
    } catch (err) {
      next(err);
    }
  }
);

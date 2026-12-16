import { Router } from "express";
import { normalizePassportNo, PERMISSIONS } from "@aldoha/shared";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";

export const patientsRouter = Router();

patientsRouter.use(requireAuth, requireCsrf);

patientsRouter.get(
  "/check-duplicate",
  requirePermission(PERMISSIONS.PATIENT_VIEW),
  async (req, res, next) => {
    try {
      const passportRaw = String(req.query.passportNo ?? "");
      const nationalityRaw = String(req.query.nationality ?? "").trim();
      const passportNorm = normalizePassportNo(passportRaw);

      if (!passportNorm || !nationalityRaw) {
        res.json({ duplicate: false });
        return;
      }

      const passportRow = await prisma.patientPassport.findFirst({
        where: {
          passportNoNorm: passportNorm,
          nationality: { equals: nationalityRaw, mode: "insensitive" },
        },
        include: {
          patient: {
            include: {
              _count: { select: { medicalCases: true } },
            },
          },
        },
      });

      if (!passportRow) {
        res.json({ duplicate: false });
        return;
      }

      const p = passportRow.patient;
      res.json({
        duplicate: true,
        patient: {
          id: p.id,
          patientCode: p.patientCode,
          fullName: p.fullName,
          fatherName: p.fatherName,
          motherName: p.motherName,
          dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
          gender: p.gender,
          maritalStatus: p.maritalStatus,
          religion: p.religion,
          nationality: p.nationality,
          passportNo: passportRow.passportNoRaw,
          passportIssueDate: passportRow.issueDate
            ? passportRow.issueDate.toISOString().slice(0, 10)
            : null,
          passportIssuePlace: passportRow.issuePlace,
          casesCount: p._count.medicalCases,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

patientsRouter.get(
  "/",
  requirePermission(PERMISSIONS.PATIENT_VIEW),
  async (req, res, next) => {
    try {
      const q = String(req.query.q ?? "").trim();
      const norm = normalizePassportNo(q);

      const items = await prisma.patient.findMany({
        where: q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { patientCode: { contains: q, mode: "insensitive" } },
                { primaryPassportNoNorm: { contains: norm } },
              ],
            }
          : undefined,
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          _count: { select: { medicalCases: true } },
        },
      });

      res.json({
        items: items.map((p) => ({
          id: p.id,
          patientCode: p.patientCode,
          fullName: p.fullName,
          primaryPassportNoNorm: p.primaryPassportNoNorm,
          nationality: p.nationality,
          gender: p.gender,
          dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
          casesCount: p._count.medicalCases,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

patientsRouter.get(
  "/:id",
  requirePermission(PERMISSIONS.PATIENT_VIEW),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const patient = await prisma.patient.findUnique({
        where: { id },
        include: {
          passports: { orderBy: { createdAt: "desc" } },
          medicalCases: {
            orderBy: { regDate: "desc" },
            include: {
              country: { select: { name: true } },
              medicalType: { select: { name: true } },
            },
          },
        },
      });
      if (!patient) throw new HttpError(404, "Patient not found");

      res.json({
        id: patient.id,
        patientCode: patient.patientCode,
        fullName: patient.fullName,
        fatherName: patient.fatherName,
        motherName: patient.motherName,
        dateOfBirth: patient.dateOfBirth
          ? patient.dateOfBirth.toISOString().slice(0, 10)
          : null,
        gender: patient.gender,
        maritalStatus: patient.maritalStatus,
        religion: patient.religion,
        nationality: patient.nationality,
        primaryPassportNoNorm: patient.primaryPassportNoNorm,
        passports: patient.passports.map((pp) => ({
          id: pp.id,
          passportNoRaw: pp.passportNoRaw,
          passportNoNorm: pp.passportNoNorm,
          issueDate: pp.issueDate ? pp.issueDate.toISOString().slice(0, 10) : null,
          issuePlace: pp.issuePlace,
          nationality: pp.nationality,
          isCurrent: pp.isCurrent,
        })),
        medicalCases: patient.medicalCases.map((mc) => ({
          id: mc.id,
          regNo: mc.regNo,
          regDate: mc.regDate.toISOString().slice(0, 10),
          countryName: mc.country.name,
          medicalTypeName: mc.medicalType?.name ?? null,
          medicalStatus: mc.medicalStatus,
          caseStatus: mc.caseStatus,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

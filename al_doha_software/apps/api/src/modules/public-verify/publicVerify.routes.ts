import crypto from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import {
  formatDateDDMMYYYY,
  normalizePassportNo,
  normalizeRegNo,
  type IssuedReportSnapshotV1,
} from "@aldoha/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";

export const publicVerifyRouter = Router();

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

const verifyRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 500 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification requests. Please try again later." },
});

const reportCheckRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 500 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many report check attempts. Please try again in a few minutes." },
});

const reportCheckSchema = z
  .object({
    query: z.string().trim().min(2).max(60).optional(),
    passportNo: z.string().trim().min(3).max(40).optional(),
    regNo: z.string().trim().min(2).max(60).optional(),
  })
  .refine(
    (d) => Boolean(d.query) || (Boolean(d.passportNo) && Boolean(d.regNo)),
    { message: "Please enter a Passport Number or Medical ID." }
  );

const ALLOWED_BRANDING_FILES: Record<string, string> = {
  "house82_letterhead_v1.jpg": "image/jpeg",
  "doctorsign_v1.png": "image/png",
  "officeseal_v1.png": "image/png",
};

const PUBLIC_MEDIA_TTL_SEC = 5 * 60; // 5 minutes per lookup; fresh token issued on every check

type PublicMediaPayload =
  | { kind: "branding"; file: string; exp: number }
  | { kind: "attachment"; versionId: string; exp: number };

function deriveMediaSignKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(`${env.credentialVaultKey}:public-media-v1`, "utf8")
    .digest();
}

function signPublicMediaToken(payload: PublicMediaPayload): string {
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", deriveMediaSignKey())
    .update(b64)
    .digest("base64url");
  return `${b64}.${sig}`;
}

function verifyPublicMediaToken(token: string): PublicMediaPayload | null {
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const b64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto
    .createHmac("sha256", deriveMediaSignKey())
    .update(b64)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as PublicMediaPayload;
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseDDMMYYYYToUtcMs(ddmmyyyy: string): number | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(ddmmyyyy);
  if (!m) return null;
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

function determinePublicReportFormat(regNo: string): "ONLINE_SIGN" | "ONLINE_QR" {
  return normalizeRegNo(regNo).startsWith("EM") ? "ONLINE_SIGN" : "ONLINE_QR";
}

function buildPublicMediaUrls(opts: {
  reportFormat: "ONLINE_SIGN" | "ONLINE_QR";
  letterheadKey: string;
  doctorSignKey: string;
  officeSealKey: string;
  photoVersionId: string | null;
  fingerprintVersionId: string | null;
  xrayVersionId: string | null;
}) {
  const exp = Math.floor(Date.now() / 1000) + PUBLIC_MEDIA_TTL_SEC;
  const lhFile = ALLOWED_BRANDING_FILES[opts.letterheadKey]
    ? opts.letterheadKey
    : "house82_letterhead_v1.jpg";
  const signFile = ALLOWED_BRANDING_FILES[opts.doctorSignKey]
    ? opts.doctorSignKey
    : "doctorsign_v1.png";
  const sealFile = ALLOWED_BRANDING_FILES[opts.officeSealKey]
    ? opts.officeSealKey
    : "officeseal_v1.png";

  const withSign = opts.reportFormat === "ONLINE_SIGN";

  return {
    letterheadUrl: `/api/public/media/${signPublicMediaToken({ kind: "branding", file: lhFile, exp })}`,
    photoUrl: opts.photoVersionId
      ? `/api/public/media/${signPublicMediaToken({ kind: "attachment", versionId: opts.photoVersionId, exp })}`
      : null,
    fingerprintUrl: opts.fingerprintVersionId
      ? `/api/public/media/${signPublicMediaToken({ kind: "attachment", versionId: opts.fingerprintVersionId, exp })}`
      : null,
    xrayUrl: opts.xrayVersionId
      ? `/api/public/media/${signPublicMediaToken({ kind: "attachment", versionId: opts.xrayVersionId, exp })}`
      : null,
    doctorSignUrl: withSign
      ? `/api/public/media/${signPublicMediaToken({ kind: "branding", file: signFile, exp })}`
      : null,
    officeSealUrl: withSign
      ? `/api/public/media/${signPublicMediaToken({ kind: "branding", file: sealFile, exp })}`
      : null,
  };
}

function stripReceiptFromReport(payload: IssuedReportSnapshotV1) {
  return {
    branding: {
      clinic_name: payload.branding.clinic_name,
      clinic_address: payload.branding.clinic_address,
    },
    case: {
      reg_no: payload.case.reg_no,
      reg_date: payload.case.reg_date,
      exam_date: payload.case.exam_date,
      expiry_date: payload.case.expiry_date,
      country: payload.case.country,
      company: payload.case.company,
      agency: payload.case.agency,
      medical_status: payload.case.medical_status,
      remarks: payload.case.remarks,
    },
    patient: payload.patient,
    vitals_and_lab: payload.vitals_and_lab,
    verification: {
      qr_url: payload.verification.qr_url,
    },
  };
}

// ============================================================
// 1. PUBLIC ONLINE REPORT CHECK (Single Box: Passport No OR Medical ID)
// ============================================================

publicVerifyRouter.post("/report-check", reportCheckRateLimiter, async (req, res, next) => {
  try {
    const parsed = reportCheckSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        found: false,
        status: "INVALID_INPUT",
        error: "Please enter your Passport Number or Medical ID.",
      });
      return;
    }

    let matchedIds: Array<{ id: string }> = [];

    if (parsed.data.query) {
      const normRegNo = normalizeRegNo(parsed.data.query);
      const normPassport = normalizePassportNo(parsed.data.query);

      // Try exact Medical ID (REG. NO) first, then latest case matching Passport Number
      matchedIds = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT mc.id
        FROM medical_cases mc
        WHERE mc.is_archived = false
          AND UPPER(TRIM(mc.reg_no)) = ${normRegNo}
        ORDER BY mc.created_at DESC
        LIMIT 1
      `;

      if (!matchedIds[0]?.id && normPassport.length >= 3) {
        matchedIds = await prisma.$queryRaw<Array<{ id: string }>>`
          SELECT mc.id
          FROM medical_cases mc
          INNER JOIN patient_passports pp ON pp.id = mc.passport_id
          WHERE mc.is_archived = false
            AND pp.passport_no_norm = ${normPassport}
          ORDER BY mc.created_at DESC
          LIMIT 1
        `;
      }
    } else if (parsed.data.regNo && parsed.data.passportNo) {
      const normRegNo = normalizeRegNo(parsed.data.regNo);
      const normPassport = normalizePassportNo(parsed.data.passportNo);
      matchedIds = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT mc.id
        FROM medical_cases mc
        INNER JOIN patient_passports pp ON pp.id = mc.passport_id
        WHERE mc.is_archived = false
          AND UPPER(TRIM(mc.reg_no)) = ${normRegNo}
          AND pp.passport_no_norm = ${normPassport}
        LIMIT 1
      `;
    }

    const caseId = matchedIds[0]?.id;
    if (!caseId) {
      res.json({ found: false, status: "NOT_FOUND" });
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
        snapshots: {
          where: {
            isRevoked: false,
            formatCode: { in: ["ONLINE_QR", "ONLINE_SIGN"] },
          },
          orderBy: { issuedAt: "desc" },
          take: 1,
          select: { verificationToken: true },
        },
      },
    });

    if (!mc || mc.isArchived) {
      res.json({ found: false, status: "NOT_FOUND" });
      return;
    }

    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: ["clinic_letterhead", "public_verify_base_url"] } },
    });
    const letterhead = (settings.find((s) => s.key === "clinic_letterhead")?.valueJson ??
      {}) as { clinicName?: string; address?: string; clinicAddress?: string };
    const verifyCfg = (settings.find((s) => s.key === "public_verify_base_url")?.valueJson ??
      {}) as { url?: string };
    const baseUrl = (verifyCfg.url ?? env.publicWebOrigin).replace(/\/+$/, "");

    const attMap = new Map(mc.attachments.map((a) => [a.attachmentType, a.activeVersionId]));
    const ex = mc.exam;
    const reportFormat = determinePublicReportFormat(mc.regNo);
    const existingToken = mc.snapshots[0]?.verificationToken;
    const qrUrl = existingToken ? `${baseUrl}/verify/${existingToken}` : `${baseUrl}/`;

    const expiryFormatted = formatDateDDMMYYYY(mc.expiryDate?.toISOString().slice(0, 10));
    const expMs = parseDDMMYYYYToUtcMs(expiryFormatted);
    const now = new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const validityStatus = expMs !== null && expMs < todayUtcMs ? "EXPIRED" : "VALID";
    const medicalStatusLabel = mc.medicalStatus.replace("_", " ");

    const media = buildPublicMediaUrls({
      reportFormat,
      letterheadKey: "house82_letterhead_v1.jpg",
      doctorSignKey: "doctorsign_v1.png",
      officeSealKey: "officeseal_v1.png",
      photoVersionId: attMap.get("PHOTO") ?? null,
      fingerprintVersionId: attMap.get("FINGERPRINT") ?? null,
      xrayVersionId: attMap.get("XRAY") ?? null,
    });

    const report = {
      branding: {
        clinic_name: letterhead.clinicName ?? "AL DOHA MEDICAL CENTER",
        clinic_address:
          letterhead.address ??
          letterhead.clinicAddress ??
          "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213",
      },
      case: {
        reg_no: mc.regNo,
        reg_date: formatDateDDMMYYYY(mc.regDate.toISOString().slice(0, 10)),
        exam_date: formatDateDDMMYYYY((mc.examDate ?? mc.regDate).toISOString().slice(0, 10)),
        expiry_date: expiryFormatted,
        country: mc.country.name,
        company: mc.companyName ?? "",
        agency: mc.agency?.name ?? "",
        medical_status: medicalStatusLabel,
        remarks: mc.remarks ?? "",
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
      verification: {
        qr_url: qrUrl,
      },
    };

    res.json({
      found: true,
      status: validityStatus,
      reportFormat,
      reg_no: report.case.reg_no,
      patient_name: report.patient.full_name,
      passport_no: report.patient.passport_no,
      destination_country: report.case.country,
      medical_status: report.case.medical_status,
      reg_date: report.case.reg_date,
      expiry_date: report.case.expiry_date,
      center_name: report.branding.clinic_name,
      media,
      report,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 2. QR TOKEN VERIFICATION (Preserves Phase 4 minimal fields + full Online report)
// ============================================================

publicVerifyRouter.get("/verify/:token", verifyRateLimiter, async (req, res, next) => {
  try {
    const token = String(req.params.token ?? "").trim();
    if (!token || token.length < 16 || token.length > 128) {
      res.json({ found: false, status: "NOT_FOUND" });
      return;
    }

    const snap = await prisma.issuedReportSnapshot.findUnique({
      where: { verificationToken: token },
      select: {
        isRevoked: true,
        payloadJson: true,
      },
    });

    if (!snap) {
      res.json({ found: false, status: "NOT_FOUND" });
      return;
    }

    const p = snap.payloadJson as unknown as IssuedReportSnapshotV1;

    if (snap.isRevoked) {
      res.json({
        found: true,
        status: "REVOKED",
        reg_no: p.case.reg_no,
        center_name: p.branding.clinic_name,
      });
      return;
    }

    const expMs = parseDDMMYYYYToUtcMs(p.case.expiry_date);
    const now = new Date();
    const todayUtcMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate()
    );
    const status = expMs !== null && expMs < todayUtcMs ? "EXPIRED" : "VALID";
    const reportFormat = determinePublicReportFormat(p.case.reg_no);

    const media = buildPublicMediaUrls({
      reportFormat,
      letterheadKey: p.branding.letterhead_key,
      doctorSignKey: p.branding.doctor_sign_key,
      officeSealKey: p.branding.office_seal_key,
      photoVersionId: p.media_versions.photo_version_id,
      fingerprintVersionId: p.media_versions.fingerprint_version_id,
      xrayVersionId: p.media_versions.xray_version_id,
    });

    res.json({
      found: true,
      status,
      reportFormat,
      reg_no: p.case.reg_no,
      patient_name: p.patient.full_name,
      passport_no: p.patient.passport_no,
      destination_country: p.case.country,
      medical_status: p.case.medical_status,
      reg_date: p.case.reg_date,
      expiry_date: p.case.expiry_date,
      center_name: p.branding.clinic_name,
      media,
      report: stripReceiptFromReport(p),
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 3. SHORT-LIVED HMAC-SIGNED PUBLIC MEDIA STREAM (Photo/Fingerprint/Letterhead only)
// ============================================================

publicVerifyRouter.get("/media/:mediaToken", verifyRateLimiter, async (req, res, next) => {
  try {
    const mediaToken = String(req.params.mediaToken ?? "").trim();
    const payload = verifyPublicMediaToken(mediaToken);
    if (!payload) {
      res.status(403).json({ error: "Invalid or expired media link" });
      return;
    }

    if (payload.kind === "branding") {
      const mime = ALLOWED_BRANDING_FILES[payload.file];
      if (!mime) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const key = `branding/${payload.file}`;
      const exists = await storageProvider.exists("vps_private", key);
      if (!exists) {
        res.status(404).json({ error: "Branding asset missing" });
        return;
      }
      const buf = await storageProvider.getObject("vps_private", key);
      res.setHeader("Content-Type", mime);
      res.setHeader("Cache-Control", "private, max-age=240");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(buf);
      return;
    }

    // Attachment version — strictly signed token required (PHOTO, FINGERPRINT, or XRAY thumbnail)
    const version = await prisma.attachmentVersion.findUnique({
      where: { id: payload.versionId },
      include: { attachment: { select: { attachmentType: true } } },
    });
    if (
      !version ||
      (version.attachment.attachmentType !== "PHOTO" &&
        version.attachment.attachmentType !== "FINGERPRINT" &&
        version.attachment.attachmentType !== "XRAY")
    ) {
      res.status(404).json({ error: "Media not found" });
      return;
    }

    const buf = await storageProvider.getObject("vps_private", version.relativeStorageKey);
    res.setHeader("Content-Type", version.mimeType);
    res.setHeader("Cache-Control", "private, max-age=240");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

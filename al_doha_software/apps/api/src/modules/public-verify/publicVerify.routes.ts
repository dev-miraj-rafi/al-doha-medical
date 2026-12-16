import { Router } from "express";
import rateLimit from "express-rate-limit";
import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";

export const publicVerifyRouter = Router();

const verifyRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 500 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification requests. Please try again later." },
});

function parseDDMMYYYYToUtcMs(ddmmyyyy: string): number | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(ddmmyyyy);
  if (!m) return null;
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

publicVerifyRouter.get("/verify/:token", verifyRateLimiter, async (req, res, next) => {
  try {
    const token = String(req.params.token ?? "").trim();
    if (!token || token.length < 16 || token.length > 128) {
      res.json({ status: "NOT_FOUND" });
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
      res.json({ status: "NOT_FOUND" });
      return;
    }

    const p = snap.payloadJson as unknown as IssuedReportSnapshotV1;

    if (snap.isRevoked) {
      res.json({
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

    // Strictly minimal verification payload (zero DB IDs, zero attachments, zero financials)
    res.json({
      status,
      reg_no: p.case.reg_no,
      patient_name: p.patient.full_name,
      passport_no: p.patient.passport_no,
      destination_country: p.case.country,
      medical_status: p.case.medical_status,
      reg_date: p.case.reg_date,
      expiry_date: p.case.expiry_date,
      center_name: p.branding.clinic_name,
    });
  } catch (err) {
    next(err);
  }
});

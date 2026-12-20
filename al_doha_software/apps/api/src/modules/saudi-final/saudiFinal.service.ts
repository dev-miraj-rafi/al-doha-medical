import type { IStorageProvider } from "../../lib/storage.js";
import { prisma } from "../../lib/prisma.js";
import { recordAudit } from "../audit/audit.service.js";
import { toDhakaWorkDateYmd } from "../hr/hr.service.js";

export const SAUDI_FINAL_KEEP_MONTHS = 3;

export function sanitizeExportSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned || "PASSENGER";
}

/**
 * Rolling calendar-month cutoff in Asia/Dhaka (+06:00).
 * Keeps the last 3 completed/active calendar months before deleting the 1st month
 * once the 4th month finishes (start of month 5).
 * Example: referenceDate = "2026-05-01" -> cutoffMonthYmd = "2026-02-01"
 *          (deletes everything captured before 2026-02-01 00:00:00+06:00, i.e., Jan and older).
 */
export function computeSaudiFinalCutoffUtc(
  referenceDate: Date | string = new Date(),
  keepMonths: number = SAUDI_FINAL_KEEP_MONTHS
): { cutoff: Date; cutoffMonthYmd: string } {
  const refYmd =
    typeof referenceDate === "string"
      ? referenceDate
      : toDhakaWorkDateYmd(referenceDate);
  const year = Number(refYmd.slice(0, 4));
  const month = Number(refYmd.slice(5, 7)); // 1..12

  const totalMonths = year * 12 + (month - 1) - keepMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const cutoffMonthYmd = `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-01`;
  const cutoff = new Date(`${cutoffMonthYmd}T00:00:00+06:00`);
  return { cutoff, cutoffMonthYmd };
}

export async function runSaudiFinalRetentionPurge(
  storageProvider: IStorageProvider,
  referenceDate?: Date | string,
  actor?: { userId: string | null; role: string; ip?: string | null }
): Promise<{
  purgedCount: number;
  purgedIds: string[];
  keepMonths: number;
  cutoffIso: string;
  cutoffMonthYmd: string;
}> {
  const { cutoff, cutoffMonthYmd } = computeSaudiFinalCutoffUtc(
    referenceDate ?? new Date(),
    SAUDI_FINAL_KEEP_MONTHS
  );

  const expired = await prisma.saudiFinalRecord.findMany({
    where: {
      capturedAt: { lt: cutoff },
    },
    select: {
      id: true,
      passengerName: true,
      passportNoNorm: true,
      storageKey: true,
      capturedAt: true,
    },
  });

  const purgedIds: string[] = [];

  for (const rec of expired) {
    await storageProvider
      .deleteObject("r2_saudi_final", rec.storageKey)
      .catch(() => undefined);

    await prisma.$transaction(async (tx) => {
      await tx.saudiFinalRecord.delete({
        where: { id: rec.id },
      });

      await recordAudit(
        {
          actorUserId: actor?.userId ?? null,
          actorRole: actor?.role ?? "SYSTEM_RETENTION",
          eventType: "SAUDI_FINAL_PHOTO_PURGED",
          entityType: "saudi_final_records",
          entityId: rec.id,
          beforeSummary: {
            storageKey: rec.storageKey,
            capturedAt: rec.capturedAt.toISOString(),
            passengerName: rec.passengerName,
            passportNoNorm: rec.passportNoNorm,
          },
          afterSummary: {
            deleted: true,
            keepMonths: SAUDI_FINAL_KEEP_MONTHS,
            cutoffMonthYmd,
          },
          ipAddress: actor?.ip ?? null,
        },
        tx
      );
    });

    purgedIds.push(rec.id);
  }

  return {
    purgedCount: purgedIds.length,
    purgedIds,
    keepMonths: SAUDI_FINAL_KEEP_MONTHS,
    cutoffIso: cutoff.toISOString(),
    cutoffMonthYmd,
  };
}

import type { IStorageProvider } from "../../lib/storage.js";
import { prisma } from "../../lib/prisma.js";
import { recordAudit } from "../audit/audit.service.js";

export function sanitizeExportSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned || "PASSENGER";
}

export async function runSaudiFinalRetentionPurge(
  storageProvider: IStorageProvider,
  retentionDays?: number,
  actor?: { userId: string | null; role: string; ip?: string | null }
): Promise<{
  purgedCount: number;
  purgedIds: string[];
  retentionDays: number;
  cutoffIso: string;
}> {
  let effectiveDays = retentionDays;
  if (effectiveDays === undefined) {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "saudi_final_retention" },
    });
    const val = (setting?.valueJson ?? {}) as { days?: unknown };
    effectiveDays = typeof val.days === "number" && val.days >= 1 ? val.days : 60;
  }

  const cutoff = new Date(Date.now() - effectiveDays * 24 * 60 * 60 * 1000);
  const expired = await prisma.saudiFinalRecord.findMany({
    where: {
      status: { in: ["ACTIVE", "EXPORTED"] },
      storageKey: { not: null },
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
  const purgedAt = new Date();

  for (const rec of expired) {
    if (rec.storageKey) {
      await storageProvider.deleteObject("r2_saudi_final", rec.storageKey);
    }

    await prisma.$transaction(async (tx) => {
      await tx.saudiFinalRecord.update({
        where: { id: rec.id },
        data: {
          status: "PURGED",
          storageKey: null,
          purgedAt,
        },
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
          },
          afterSummary: {
            status: "PURGED",
            storageKey: null,
            passengerName: rec.passengerName,
            passportNoNorm: rec.passportNoNorm,
            retentionDays: effectiveDays,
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
    retentionDays: effectiveDays,
    cutoffIso: cutoff.toISOString(),
  };
}

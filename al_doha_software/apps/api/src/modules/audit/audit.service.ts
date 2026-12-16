import type { Prisma, PrismaClient } from "@prisma/client";
import { redactSensitive } from "../../lib/redact.js";

export interface AuditEntryInput {
  actorUserId?: string | null;
  actorRole: string;
  eventType: string;
  entityType: string;
  entityId: string;
  beforeSummary?: unknown;
  afterSummary?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
}

export async function recordAudit(
  entry: AuditEntryInput,
  tx?: Prisma.TransactionClient | PrismaClient
): Promise<void> {
  const { prisma } = await import("../../lib/prisma.js");
  const client = tx ?? prisma;

  await client.auditLog.create({
    data: {
      actorUserId: entry.actorUserId ?? null,
      actorRole: entry.actorRole,
      eventType: entry.eventType,
      entityType: entry.entityType,
      entityId: entry.entityId,
      beforeSummary:
        entry.beforeSummary !== undefined
          ? (redactSensitive(entry.beforeSummary) as Prisma.InputJsonValue)
          : undefined,
      afterSummary:
        entry.afterSummary !== undefined
          ? (redactSensitive(entry.afterSummary) as Prisma.InputJsonValue)
          : undefined,
      reason: entry.reason ?? null,
      ipAddress: entry.ipAddress ?? null,
    },
  });
}

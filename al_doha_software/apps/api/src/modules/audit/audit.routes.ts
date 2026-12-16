import { Router } from "express";
import { auditLogQuerySchema, PERMISSIONS } from "@aldoha/shared";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireAnyPermission } from "../../middleware/rbac.js";

export const auditRouter = Router();

const SUPER_ADMIN_ONLY_EVENTS = [
  "USER_CREATED",
  "USER_UPDATED",
  "USER_DISABLED",
  "USER_PASSWORD_RESET",
  "PASSWORD_RESET_REQUESTED",
  "PASSWORD_RESET_REQUESTED_SELF",
  "PASSWORD_RESET_REJECTED",
  "SYSTEM_SETTING_UPDATED",
  "AUTH_LOGIN_FAILED",
  "AUTH_ACCOUNT_LOCKED",
  "ADMIN_SESSION_REVOKED",
  "ADMIN_USER_UNLOCKED",
  "ADMIN_CONFIG_UPDATED",
  "ADMIN_BRANDING_UPDATED",
  "ADMIN_BACKUP_TRIGGERED",
  "BRIDGE_INSTALLATION_CREATED",
  "BRIDGE_INSTALLATION_UPDATED",
  "BRIDGE_INSTALLATION_REVOKED",
  "MASTER_COUNTRY_CREATED",
  "MASTER_COUNTRY_UPDATED",
  "MASTER_AGENCY_CREATED",
  "MASTER_AGENCY_UPDATED",
  "MASTER_MEDICAL_TYPE_CREATED",
  "MASTER_MEDICAL_TYPE_UPDATED",
  "MEDICAL_PRICE_CHANGED",
  "SAUDI_FINAL_PHOTO_PURGED",
];

auditRouter.get(
  "/",
  requireAuth,
  requireAnyPermission(PERMISSIONS.AUDIT_VIEW_ALL, PERMISSIONS.AUDIT_VIEW_OPS),
  async (req, res, next) => {
    try {
      const query = auditLogQuerySchema.parse(req.query);
      const canViewAll = req.auth!.permissions.has(PERMISSIONS.AUDIT_VIEW_ALL);

      const where: Record<string, unknown> = {};
      if (!canViewAll) {
        if (query.eventType) {
          where.eventType = SUPER_ADMIN_ONLY_EVENTS.includes(query.eventType)
            ? "__FORBIDDEN_SUPER_ADMIN_EVENT__"
            : query.eventType;
        } else {
          where.eventType = { notIn: SUPER_ADMIN_ONLY_EVENTS };
        }
      } else if (query.eventType) {
        where.eventType = query.eventType;
      }

      if (query.entityType) {
        where.entityType = query.entityType;
      }

      if (query.fromDate || query.toDate) {
        const createdAt: { gte?: Date; lte?: Date } = {};
        if (query.fromDate) createdAt.gte = new Date(`${query.fromDate}T00:00:00.000Z`);
        if (query.toDate) createdAt.lte = new Date(`${query.toDate}T23:59:59.999Z`);
        where.createdAt = createdAt;
      }

      const logs = await prisma.auditLog.findMany({
        where,
        orderBy: { id: "desc" },
        take: query.limit,
        include: {
          actorUser: {
            select: { username: true, fullName: true },
          },
        },
      });

      res.json({
        items: logs.map((l) => ({
          id: l.id.toString(),
          actorUserId: l.actorUserId,
          actorUsername: l.actorUser?.username ?? null,
          actorRole: l.actorRole,
          eventType: l.eventType,
          entityType: l.entityType,
          entityId: l.entityId,
          beforeSummary: l.beforeSummary,
          afterSummary: l.afterSummary,
          reason: l.reason,
          ipAddress: l.ipAddress,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

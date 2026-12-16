import { Router } from "express";
import { PERMISSIONS } from "@aldoha/shared";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/rbac.js";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/summary",
  requireAuth,
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  async (req, res, next) => {
    try {
      const canViewOpsHealth =
        req.auth!.permissions.has(PERMISSIONS.AUDIT_VIEW_OPS) ||
        req.auth!.permissions.has(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE);
      const now = new Date();
      const todayIso = now.toISOString().slice(0, 10);
      const monthStartIso = `${todayIso.slice(0, 7)}-01`;
      const todayDate = new Date(`${todayIso}T00:00:00.000Z`);
      const monthStartDate = new Date(`${monthStartIso}T00:00:00.000Z`);
      const onlineCutoff = new Date(now.getTime() - 180 * 1000);

      const [
        todaysReports,
        thisMonthReports,
        totalReports,
        pendingReports,
        deliveredReports,
        attachmentsPending,
        lastBackup,
        onlineBridges,
        bridgeAgg,
      ] = await Promise.all([
        prisma.medicalCase.count({
          where: { isArchived: false, regDate: todayDate },
        }),
        prisma.medicalCase.count({
          where: { isArchived: false, regDate: { gte: monthStartDate } },
        }),
        prisma.medicalCase.count({
          where: { isArchived: false },
        }),
        prisma.medicalCase.count({
          where: {
            isArchived: false,
            caseStatus: {
              in: ["DRAFT", "AWAITING_ATTACHMENTS", "READY_FOR_REPORT", "REQUIRES_CORRECTION"],
            },
          },
        }),
        prisma.medicalCase.count({
          where: { isArchived: false, caseStatus: "DELIVERED" },
        }),
        prisma.attachment.count({
          where: {
            medicalCase: { isArchived: false },
            computedStatus: {
              in: ["MISSING", "UPLOAD_PENDING", "UPLOAD_FAILED", "REJECTED"],
            },
          },
        }),
        prisma.backupRun.findFirst({
          orderBy: { startedAt: "desc" },
        }),
        prisma.bridgeInstallation.count({
          where: {
            status: "ACTIVE",
            lastHeartbeatAt: { gte: onlineCutoff },
          },
        }),
        prisma.bridgeInstallation.aggregate({
          where: { status: "ACTIVE" },
          _sum: { pendingQueueCount: true },
        }),
      ]);

      // Strictly operational & non-financial KPIs only (Part 3)
      res.json({
        todaysReports,
        thisMonthReports,
        totalReports,
        pendingReports,
        deliveredReports,
        attachmentsPending,
        bridgeStatus: onlineBridges > 0 ? "ONLINE" : "OFFLINE",
        bridgePendingUploads: bridgeAgg._sum.pendingQueueCount ?? 0,
        systemHealth: {
          api: "ok",
          db: "connected",
          lastBackupAt: canViewOpsHealth ? (lastBackup?.completedAt?.toISOString() ?? null) : null,
          lastBackupStatus: canViewOpsHealth ? (lastBackup?.status ?? null) : null,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

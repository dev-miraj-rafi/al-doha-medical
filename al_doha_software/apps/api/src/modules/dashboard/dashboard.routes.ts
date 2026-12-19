import { Router } from "express";
import { PERMISSIONS } from "@aldoha/shared";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/rbac.js";
import { toDhakaWorkDateYmd } from "../hr/hr.service.js";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/summary",
  requireAuth,
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  async (_req, res, next) => {
    try {
      const now = new Date();
      const todayIso = toDhakaWorkDateYmd(now);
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
        onlineBridges,
        slk20rOnlineCount,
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
            caseStatus: { notIn: ["DELIVERED", "CANCELLED", "ARCHIVED"] },
          },
        }),
        prisma.medicalCase.count({
          where: { isArchived: false, caseStatus: "DELIVERED" },
        }),
        prisma.bridgeInstallation.count({
          where: {
            status: "ACTIVE",
            lastHeartbeatAt: { gte: onlineCutoff },
          },
        }),
        prisma.bridgeInstallation.count({
          where: {
            status: "ACTIVE",
            lastHeartbeatAt: { gte: onlineCutoff },
            slk20rConnected: true,
          },
        }),
        prisma.bridgeInstallation.aggregate({
          where: { status: "ACTIVE" },
          _sum: { pendingQueueCount: true },
        }),
      ]);

      // Strictly operational, non-financial KPIs + Windows Service & DB health
      res.json({
        todaysReports,
        thisMonthReports,
        totalReports,
        pendingReports,
        deliveredReports,
        bridgeStatus: onlineBridges > 0 ? "ONLINE" : "OFFLINE",
        slk20rConnected: slk20rOnlineCount > 0,
        bridgePendingUploads: bridgeAgg._sum.pendingQueueCount ?? 0,
        systemHealth: {
          db: "connected",
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

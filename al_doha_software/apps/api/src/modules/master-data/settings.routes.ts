import { Router } from "express";
import { PERMISSIONS, systemSettingUpdateSchema } from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";

const LOCKED_SETTING_KEYS = new Set(["clinic_letterhead", "public_verify_base_url"]);

export const settingsRouter = Router();

settingsRouter.use(requireAuth, requireCsrf);

settingsRouter.get("/", async (req, res, next) => {
  try {
    const isAdmin = req.auth!.permissions.has(PERMISSIONS.SETTINGS_MANAGE);
    const items = await prisma.systemSetting.findMany({
      where: isAdmin ? undefined : { key: "clinic_letterhead" },
      orderBy: { key: "asc" },
    });
    res.json({
      items: items.map((s) => ({
        key: s.key,
        valueJson: s.valueJson,
        updatedAt: s.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

settingsRouter.patch(
  "/:key",
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const key = String(req.params.key);
      if (LOCKED_SETTING_KEYS.has(key)) {
        throw new HttpError(
          403,
          "Clinic information, branding, and QR URL are developer-managed and cannot be modified in the application."
        );
      }
      const body = systemSettingUpdateSchema.parse(req.body);
      const existing = await prisma.systemSetting.findUnique({ where: { key } });

      const updated = await prisma.$transaction(async (tx) => {
        const s = await tx.systemSetting.upsert({
          where: { key },
          update: {
            valueJson: body.valueJson as Prisma.InputJsonValue,
            updatedById: req.auth!.id,
          },
          create: {
            key,
            valueJson: body.valueJson as Prisma.InputJsonValue,
            updatedById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "SYSTEM_SETTING_UPDATED",
            entityType: "system_setting",
            entityId: key,
            beforeSummary: existing?.valueJson ?? null,
            afterSummary: s.valueJson,
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return s;
      });

      res.json({
        key: updated.key,
        valueJson: updated.valueJson,
        updatedAt: updated.updatedAt.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

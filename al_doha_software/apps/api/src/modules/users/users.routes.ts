import { Router } from "express";
import {
  adminResetPasswordSchema,
  createUserSchema,
  generateUuidV7,
  PERMISSIONS,
  selfPasswordResetRequestSchema,
  updateUserSchema,
} from "@aldoha/shared";
import { hashPassword, validatePasswordPolicy } from "../../lib/password.js";
import {
  decryptPasswordFromVault,
  encryptPasswordForVault,
} from "../../lib/passwordVault.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";
import { computeMonthDateBounds, toDhakaWorkDateYmd } from "../hr/hr.service.js";

export const usersRouter = Router();

usersRouter.use(requireAuth, requireCsrf);

// Self-service profile
usersRouter.get("/me", async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.id },
      include: { role: true },
    });
    res.json({
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      roleCode: user.role.code,
      roleName: user.role.name,
      status: user.status,
      createdAt: user.createdAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.get("/me/stats", async (req, res, next) => {
  try {
    const todayDhaka = toDhakaWorkDateYmd(new Date());
    const todayDate = new Date(`${todayDhaka}T00:00:00.000Z`);
    const year = Number(todayDhaka.slice(0, 4));
    const month = Number(todayDhaka.slice(5, 7));
    const { startDate, endDate } = computeMonthDateBounds(year, month);

    const [daily, monthly, total] = await Promise.all([
      prisma.medicalCase.count({
        where: { createdById: req.auth!.id, isArchived: false, regDate: todayDate },
      }),
      prisma.medicalCase.count({
        where: {
          createdById: req.auth!.id,
          isArchived: false,
          regDate: { gte: startDate, lte: endDate },
        },
      }),
      prisma.medicalCase.count({
        where: { createdById: req.auth!.id, isArchived: false },
      }),
    ]);

    res.json({
      todayDhaka,
      currentMonth: todayDhaka.slice(0, 7),
      daily,
      monthly,
      total,
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.get("/me/password-reset-requests", async (req, res, next) => {
  try {
    const items = await prisma.passwordResetRequest.findMany({
      where: { userId: req.auth!.id },
      orderBy: { requestedAt: "desc" },
      take: 20,
      include: { handledBy: { select: { fullName: true } } },
    });
    res.json({
      items: items.map((r) => ({
        id: r.id,
        status: r.status,
        note: r.note,
        requestedAt: r.requestedAt.toISOString(),
        handledAt: r.handledAt ? r.handledAt.toISOString() : null,
        handledByName: r.handledBy?.fullName ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.post("/me/password-reset-requests", async (req, res, next) => {
  try {
    const body = selfPasswordResetRequestSchema.parse(req.body ?? {});
    const created = await prisma.$transaction(async (tx) => {
      const reqRow = await tx.passwordResetRequest.create({
        data: {
          id: generateUuidV7(),
          userId: req.auth!.id,
          status: "PENDING",
          note: body.note ?? null,
        },
      });
      await recordAudit(
        {
          actorUserId: req.auth!.id,
          actorRole: req.auth!.roleCode,
          eventType: "PASSWORD_RESET_REQUESTED_SELF",
          entityType: "password_reset_requests",
          entityId: reqRow.id,
          afterSummary: {
            username: req.auth!.username,
            note: body.note ?? null,
          },
          ipAddress: req.ip ?? null,
        },
        tx
      );
      return reqRow;
    });
    res.status(201).json({
      item: {
        id: created.id,
        status: created.status,
        note: created.note,
        requestedAt: created.requestedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Super Admin User & Password Reset Management
usersRouter.get(
  "/",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (_req, res, next) => {
    try {
      const users = await prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        include: { role: true },
      });
      res.json({
        items: users.map((u) => ({
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          roleCode: u.role.code,
          roleName: u.role.name,
          status: u.status,
          failedLoginCount: u.failedLoginCount,
          lockedUntil: u.lockedUntil?.toISOString() ?? null,
          hasStoredPassword: Boolean(u.passwordVault),
          createdAt: u.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.post(
  "/",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (req, res, next) => {
    try {
      const body = createUserSchema.parse(req.body);
      const policy = validatePasswordPolicy(body.password, body.roleCode);
      if (!policy.ok) {
        throw new HttpError(400, policy.message);
      }

      const role = await prisma.role.findUnique({ where: { code: body.roleCode } });
      if (!role) {
        throw new HttpError(400, "Invalid role");
      }

      const passwordHash = await hashPassword(body.password);
      const passwordVault = encryptPasswordForVault(body.password);
      const userId = generateUuidV7();

      const created = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            id: userId,
            username: body.username,
            fullName: body.fullName,
            passwordHash,
            passwordVault,
            roleId: role.id,
            status: "ACTIVE",
            createdById: req.auth!.id,
          },
          include: { role: true },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "USER_CREATED",
            entityType: "user",
            entityId: u.id,
            afterSummary: {
              username: u.username,
              roleCode: u.role.code,
              status: u.status,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return u;
      });

      res.status(201).json({
        id: created.id,
        username: created.username,
        fullName: created.fullName,
        roleCode: created.role.code,
        roleName: created.role.name,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.patch(
  "/:id",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (req, res, next) => {
    try {
      const userId = String(req.params.id);
      const body = updateUserSchema.parse(req.body);

      const existing = await prisma.user.findUnique({
        where: { id: userId },
        include: { role: true },
      });
      if (!existing) {
        throw new HttpError(404, "User not found");
      }

      if (
        userId === req.auth!.id &&
        (body.status === "DISABLED" || (body.roleCode && body.roleCode !== "SUPER_ADMIN"))
      ) {
        throw new HttpError(400, "Super Admin cannot disable or demote their own active account");
      }

      let nextRoleId = existing.roleId;
      if (body.roleCode) {
        const role = await prisma.role.findUnique({ where: { code: body.roleCode } });
        if (!role) throw new HttpError(400, "Invalid role");
        nextRoleId = role.id;
      }

      const updated = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: userId },
          data: {
            fullName: body.fullName ?? existing.fullName,
            roleId: nextRoleId,
            status: body.status ?? existing.status,
          },
          include: { role: true },
        });

        // Disabling a user or changing role immediately revokes all active sessions
        if (body.status === "DISABLED" || (body.roleCode && body.roleCode !== existing.role.code)) {
          await tx.session.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: body.status === "DISABLED" ? "USER_DISABLED" : "USER_UPDATED",
            entityType: "user",
            entityId: userId,
            beforeSummary: {
              roleCode: existing.role.code,
              status: existing.status,
            },
            afterSummary: {
              roleCode: u.role.code,
              status: u.status,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return u;
      });

      res.json({
        id: updated.id,
        username: updated.username,
        fullName: updated.fullName,
        roleCode: updated.role.code,
        roleName: updated.role.name,
        status: updated.status,
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.post(
  "/:id/reset-password",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (req, res, next) => {
    try {
      const userId = String(req.params.id);
      const body = adminResetPasswordSchema.parse(req.body);

      const target = await prisma.user.findUnique({
        where: { id: userId },
        include: { role: true },
      });
      if (!target) {
        throw new HttpError(404, "User not found");
      }

      const policy = validatePasswordPolicy(body.newPassword, target.role.code);
      if (!policy.ok) {
        throw new HttpError(400, policy.message);
      }

      const passwordHash = await hashPassword(body.newPassword);
      const passwordVault = encryptPasswordForVault(body.newPassword);
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: {
            passwordHash,
            passwordVault,
            failedLoginCount: 0,
            lockedUntil: null,
          },
        });

        await tx.session.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now },
        });

        await tx.passwordResetRequest.updateMany({
          where: { userId, status: "PENDING" },
          data: {
            status: "COMPLETED",
            handledById: req.auth!.id,
            handledAt: now,
            note: body.note ?? "Completed by Super Admin",
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "USER_PASSWORD_RESET",
            entityType: "user",
            entityId: userId,
            reason: body.note ?? null,
            ipAddress: req.ip ?? null,
          },
          tx
        );
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.post(
  "/:id/reveal-password",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (req, res, next) => {
    try {
      const userId = String(req.params.id);
      const target = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, passwordVault: true },
      });
      if (!target) {
        throw new HttpError(404, "User not found");
      }

      const plain = decryptPasswordFromVault(target.passwordVault);

      await recordAudit({
        actorUserId: req.auth!.id,
        actorRole: req.auth!.roleCode,
        eventType: "USER_PASSWORD_VIEWED",
        entityType: "user",
        entityId: target.id,
        afterSummary: {
          targetUsername: target.username,
          available: Boolean(plain),
        },
        ipAddress: req.ip ?? null,
      });

      res.json({
        id: target.id,
        username: target.username,
        password: plain,
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.delete(
  "/:id",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (req, res, next) => {
    try {
      const userId = String(req.params.id);
      if (userId === req.auth!.id) {
        throw new HttpError(400, "Super Admin cannot delete their own active account");
      }

      const target = await prisma.user.findUnique({
        where: { id: userId },
        include: { role: true },
      });
      if (!target) {
        throw new HttpError(404, "User not found");
      }

      if (target.role.code === "SUPER_ADMIN") {
        const otherActiveSuperAdmins = await prisma.user.count({
          where: {
            id: { not: userId },
            status: "ACTIVE",
            role: { code: "SUPER_ADMIN" },
          },
        });
        if (otherActiveSuperAdmins < 1) {
          throw new HttpError(400, "Cannot delete the last active Super Admin account");
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.session.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "USER_DELETED",
            entityType: "user",
            entityId: userId,
            beforeSummary: {
              username: target.username,
              fullName: target.fullName,
              roleCode: target.role.code,
              status: target.status,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );
      });

      res.json({ ok: true, id: userId });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.get(
  "/password-reset-requests",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (_req, res, next) => {
    try {
      const rows = await prisma.passwordResetRequest.findMany({
        orderBy: { requestedAt: "desc" },
        take: 100,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              fullName: true,
              role: { select: { code: true, name: true } },
            },
          },
          handledBy: { select: { username: true } },
        },
      });

      res.json({
        items: rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          username: r.user.username,
          fullName: r.user.fullName,
          roleCode: r.user.role.code,
          status: r.status,
          note: r.note,
          requestedAt: r.requestedAt.toISOString(),
          handledBy: r.handledBy?.username ?? null,
          handledAt: r.handledAt?.toISOString() ?? null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.patch(
  "/password-reset-requests/:id/reject",
  requirePermission(PERMISSIONS.USER_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.passwordResetRequest.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Reset request not found");

      const updated = await prisma.$transaction(async (tx) => {
        const row = await tx.passwordResetRequest.update({
          where: { id },
          data: {
            status: "REJECTED",
            handledById: req.auth!.id,
            handledAt: new Date(),
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "PASSWORD_RESET_REJECTED",
            entityType: "password_reset_request",
            entityId: id,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return row;
      });

      res.json({ id: updated.id, status: updated.status });
    } catch (err) {
      next(err);
    }
  }
);

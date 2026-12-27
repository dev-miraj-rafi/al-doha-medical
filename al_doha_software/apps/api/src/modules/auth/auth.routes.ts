import crypto from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  generateUuidV7,
  loginSchema,
  passwordResetRequestSchema,
} from "@aldoha/shared";
import { env } from "../../config/env.js";
import { verifyPassword } from "../../lib/password.js";
import { prisma } from "../../lib/prisma.js";
import { hashSessionToken, requireAuth, requireCsrf } from "../../middleware/auth.js";
import { recordAudit } from "../audit/audit.service.js";

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const SESSION_MAX_MS = 10 * 60 * 60 * 1000;

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 200 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please wait and try again." },
});

const resetRequestRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 100 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many reset requests. Please try again later." },
});

authRouter.post("/login", loginRateLimiter, async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const ipAddress = req.ip ?? null;
    const userAgent = req.header("user-agent")?.slice(0, 300) ?? null;

    const user = await prisma.user.findFirst({
      where: { username: { equals: body.username, mode: "insensitive" } },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!user) {
      await recordAudit({
        actorUserId: null,
        actorRole: "ANONYMOUS",
        eventType: "AUTH_LOGIN_FAILED",
        entityType: "user",
        entityId: body.username,
        afterSummary: { reason: "unknown_username" },
        ipAddress,
      });
      res.status(401).json({ error: "Invalid username or password" });
      return;
    }

    if (user.status !== "ACTIVE") {
      await recordAudit({
        actorUserId: user.id,
        actorRole: user.role.code,
        eventType: "AUTH_LOGIN_FAILED",
        entityType: "user",
        entityId: user.id,
        afterSummary: { reason: "account_disabled" },
        ipAddress,
      });
      res.status(403).json({ error: "Account is disabled. Contact Super Admin." });
      return;
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
      res.status(423).json({
        error: "Account temporarily locked due to repeated failed attempts.",
        lockedUntil: user.lockedUntil.toISOString(),
      });
      return;
    }

    const valid = await verifyPassword(user.passwordHash, body.password);
    if (!valid) {
      const nextCount = user.failedLoginCount + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;
      const lockedUntil = shouldLock ? new Date(now.getTime() + LOCK_DURATION_MS) : null;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount,
          lockedUntil,
        },
      });

      await recordAudit({
        actorUserId: user.id,
        actorRole: user.role.code,
        eventType: shouldLock ? "AUTH_ACCOUNT_LOCKED" : "AUTH_LOGIN_FAILED",
        entityType: "user",
        entityId: user.id,
        afterSummary: { failedLoginCount: nextCount, locked: shouldLock },
        ipAddress,
      });

      if (shouldLock) {
        res.status(423).json({
          error: "Account temporarily locked due to repeated failed attempts.",
          lockedUntil: lockedUntil!.toISOString(),
        });
        return;
      }

      res.status(401).json({ error: "Invalid username or password" });
      return;
    }

    // Success: reset failed counter & create server-backed session
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(rawToken);
    const csrfToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(now.getTime() + SESSION_MAX_MS);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });

      await tx.session.create({
        data: {
          id: generateUuidV7(),
          userId: user.id,
          tokenHash,
          csrfToken,
          ipAddress,
          userAgent,
          lastActiveAt: now,
          expiresAt,
        },
      });

      await recordAudit(
        {
          actorUserId: user.id,
          actorRole: user.role.code,
          eventType: "AUTH_LOGIN_SUCCESS",
          entityType: "user",
          entityId: user.id,
          ipAddress,
        },
        tx
      );
    });

    const cookieSameSite = env.crossSiteCookies ? ("none" as const) : ("lax" as const);
    const cookieSecure = env.isProduction || env.crossSiteCookies;

    res.cookie(env.sessionCookieName, rawToken, {
      httpOnly: true,
      sameSite: cookieSameSite,
      secure: cookieSecure,
      expires: expiresAt,
      path: "/",
    });

    const permissions = user.role.rolePermissions.map((rp) => rp.permission.code);
    res.json({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        roleCode: user.role.code,
        roleName: user.role.name,
        permissions,
      },
      csrfToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    const auth = req.auth!;
    await prisma.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: auth.sessionId },
        data: { revokedAt: new Date() },
      });
      await recordAudit(
        {
          actorUserId: auth.id,
          actorRole: auth.roleCode,
          eventType: "AUTH_LOGOUT",
          entityType: "session",
          entityId: auth.sessionId,
          ipAddress: req.ip ?? null,
        },
        tx
      );
    });

    res.clearCookie(env.sessionCookieName, {
      path: "/",
      sameSite: env.crossSiteCookies ? "none" : "lax",
      secure: env.isProduction || env.crossSiteCookies,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, (req, res) => {
  const auth = req.auth!;
  res.json({
    user: {
      id: auth.id,
      username: auth.username,
      fullName: auth.fullName,
      roleCode: auth.roleCode,
      roleName: auth.roleName,
      permissions: Array.from(auth.permissions),
    },
    csrfToken: auth.csrfToken,
  });
});

authRouter.post(
  "/password-reset-requests",
  resetRequestRateLimiter,
  async (req, res, next) => {
    try {
      const body = passwordResetRequestSchema.parse(req.body);
      const user = await prisma.user.findFirst({
        where: {
          username: { equals: body.username, mode: "insensitive" },
          status: "ACTIVE",
        },
        include: { role: true },
      });

      if (user) {
        const reqId = generateUuidV7();
        await prisma.$transaction(async (tx) => {
          await tx.passwordResetRequest.create({
            data: {
              id: reqId,
              userId: user.id,
              status: "PENDING",
              note: body.note ?? null,
            },
          });
          await recordAudit(
            {
              actorUserId: user.id,
              actorRole: user.role.code,
              eventType: "PASSWORD_RESET_REQUESTED",
              entityType: "password_reset_request",
              entityId: reqId,
              ipAddress: req.ip ?? null,
            },
            tx
          );
        });
      }

      // Uniform response avoids username enumeration
      res.json({
        message:
          "If the account is active, your password reset request has been sent to the Super Admin.",
      });
    } catch (err) {
      next(err);
    }
  }
);

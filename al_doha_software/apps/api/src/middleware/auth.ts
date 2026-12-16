import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { PermissionCode, RoleCode, ThemePreference } from "@aldoha/shared";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

export interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  themePreference: ThemePreference;
  permissions: Set<PermissionCode>;
  sessionId: string;
  csrfToken: string;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      auth?: AuthenticatedUser;
    }
  }
}

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const rawToken = req.cookies?.[env.sessionCookieName] as string | undefined;
  if (!rawToken) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          role: {
            include: {
              rolePermissions: {
                include: { permission: true },
              },
            },
          },
        },
      },
    },
  });

  const now = new Date();
  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= now.getTime() ||
    now.getTime() - session.lastActiveAt.getTime() > IDLE_TIMEOUT_MS ||
    session.user.status !== "ACTIVE"
  ) {
    if (session && session.revokedAt === null) {
      await prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: now },
      }).catch(() => undefined);
    }
    res.clearCookie(env.sessionCookieName);
    res.status(401).json({ error: "Session invalid or expired" });
    return;
  }

  // Throttle lastActiveAt writes to once per minute per active session
  if (now.getTime() - session.lastActiveAt.getTime() > 60_000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastActiveAt: now },
    });
  }

  const permSet = new Set<PermissionCode>(
    session.user.role.rolePermissions.map((rp) => rp.permission.code as PermissionCode)
  );

  req.auth = {
    id: session.user.id,
    username: session.user.username,
    fullName: session.user.fullName,
    roleCode: session.user.role.code as RoleCode,
    roleName: session.user.role.name,
    themePreference: session.user.themePreference as ThemePreference,
    permissions: permSet,
    sessionId: session.id,
    csrfToken: session.csrfToken,
  };

  next();
}

export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const expected = req.auth?.csrfToken;
  const provided = req.header("x-csrf-token");
  if (!expected || !provided || expected.length !== provided.length) {
    res.status(403).json({ error: "Invalid CSRF token" });
    return;
  }

  const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  if (!ok) {
    res.status(403).json({ error: "Invalid CSRF token" });
    return;
  }

  next();
}

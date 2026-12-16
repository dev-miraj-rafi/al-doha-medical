import type { NextFunction, Request, Response } from "express";
import type { PermissionCode } from "@aldoha/shared";

export function requirePermission(...required: PermissionCode[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const hasAll = required.every((perm) => auth.permissions.has(perm));
    if (!hasAll) {
      res.status(403).json({ error: "Forbidden: insufficient permission" });
      return;
    }

    next();
  };
}

export function requireAnyPermission(...options: PermissionCode[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const hasOne = options.some((perm) => auth.permissions.has(perm));
    if (!hasOne) {
      res.status(403).json({ error: "Forbidden: insufficient permission" });
      return;
    }

    next();
  };
}

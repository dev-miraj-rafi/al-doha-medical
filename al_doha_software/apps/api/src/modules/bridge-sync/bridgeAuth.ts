import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { BridgeInstallation } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";

declare global {
  namespace Express {
    interface Request {
      bridgeInstallation?: BridgeInstallation;
    }
  }
}

export function hashBridgeToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function requireBridgeAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.header("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Bridge Bearer token required" });
    return;
  }

  const rawToken = header.slice("Bearer ".length).trim();
  if (!rawToken) {
    res.status(401).json({ error: "Bridge Bearer token required" });
    return;
  }

  const tokenHash = hashBridgeToken(rawToken);
  const installation = await prisma.bridgeInstallation.findUnique({
    where: { apiTokenHash: tokenHash },
  });

  if (!installation || installation.status !== "ACTIVE") {
    res.status(401).json({ error: "Invalid or revoked bridge token" });
    return;
  }

  req.bridgeInstallation = installation;
  next();
}

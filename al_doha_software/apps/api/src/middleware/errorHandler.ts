import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { prisma } from "../lib/prisma.js";
import { redactSensitive } from "../lib/redact.js";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string
  ) {
    super(message);
  }
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "Duplicate record conflict" });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "Record not found" });
      return;
    }
  }

  // Raw PostgreSQL unique constraint (23505) on functional indexes
  const pgCode = (err as { code?: string })?.code;
  if (pgCode === "23505") {
    res.status(409).json({ error: "Duplicate record conflict" });
    return;
  }

  const rawMessage = err instanceof Error ? err.message : "Internal server error";
  const sanitizedMsg = String(redactSensitive(rawMessage)).slice(0, 480);
  const sanitizedStack =
    err instanceof Error && err.stack
      ? String(redactSensitive(err.stack)).slice(0, 4000)
      : null;

  void prisma.applicationError
    .create({
      data: {
        severity: "ERROR",
        source: "API",
        errorCode: "UNHANDLED_ERROR",
        sanitizedMessage: sanitizedMsg,
        stackTrace: sanitizedStack,
        requestId: req.requestId ?? null,
      },
    })
    .catch(() => undefined);

  res.status(500).json({ error: "Internal server error", requestId: req.requestId });
}

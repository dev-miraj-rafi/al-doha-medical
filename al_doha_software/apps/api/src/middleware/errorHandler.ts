import type { NextFunction, Request, Response } from "express";
import multer from "multer";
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

function mapUniqueConflictMessage(err: unknown): string {
  const errObj = err as {
    message?: string;
    constraint?: string;
    meta?: { target?: unknown };
  };
  const target = Array.isArray(errObj?.meta?.target) ? errObj.meta.target.join(",") : "";
  const combined = `${errObj?.message ?? ""} ${errObj?.constraint ?? ""} ${target}`.toLowerCase();

  if (combined.includes("medical_cases_reg_no") || combined.includes("reg_no")) {
    return "REG. NO already exists";
  }
  if (combined.includes("patient_passports_norm_nat") || combined.includes("passport_no_norm")) {
    return "A patient with this Passport + Nationality already exists — select 'Use Existing Patient'";
  }
  if (combined.includes("users_username") || combined.includes("username")) {
    return "Username already exists";
  }
  return "Duplicate record conflict";
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    const first = details[0];
    const readable = first
      ? first.path
        ? `${first.path}: ${first.message}`
        : first.message
      : "Validation failed";
    res.status(400).json({
      error: readable,
      details,
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file exceeds maximum allowed size"
        : err.message;
    res.status(status).json({ error: message, code: err.code });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: mapUniqueConflictMessage(err) });
      return;
    }
    if (err.code === "P2003") {
      res.status(400).json({ error: "Invalid related record reference" });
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
    res.status(409).json({ error: mapUniqueConflictMessage(err) });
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

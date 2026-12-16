import type { NextFunction, Request, Response } from "express";
import { generateUuidV7 } from "@aldoha/shared";

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const id = generateUuidV7();
  req.requestId = id;
  res.setHeader("X-Request-Id", id);
  next();
}

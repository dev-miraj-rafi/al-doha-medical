import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { auditRouter } from "./modules/audit/audit.routes.js";
import { adminControlRouter } from "./modules/admin-control/adminControl.routes.js";
import { accountsRouter } from "./modules/accounts/accounts.routes.js";
import { attachmentsRouter } from "./modules/attachments/attachments.routes.js";
import { hrRouter } from "./modules/hr/hr.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { bridgeRouter } from "./modules/bridge-sync/bridgeSync.routes.js";
import { casesRouter } from "./modules/cases/cases.routes.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { masterDataRouter } from "./modules/master-data/masterData.routes.js";
import { settingsRouter } from "./modules/master-data/settings.routes.js";
import { patientsRouter } from "./modules/patients/patients.routes.js";
import { printingRouter } from "./modules/printing/printing.routes.js";
import { publicVerifyRouter } from "./modules/public-verify/publicVerify.routes.js";
import { saudiFinalRouter } from "./modules/saudi-final/saudiFinal.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  const allowedOrigins = new Set(
    [env.webOrigin, env.publicWebOrigin]
      .flatMap((v) => v.split(","))
      .map((v) => v.trim().replace(/\/+$/, ""))
      .filter(Boolean)
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.use("/api/health", healthRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/master", masterDataRouter);
  app.use("/api/settings", settingsRouter);
  app.use("/api/patients", patientsRouter);
  app.use("/api/cases", casesRouter);
  app.use("/api/attachments", attachmentsRouter);
  app.use("/api/bridge", bridgeRouter);
  app.use("/api/print", printingRouter);
  app.use("/api/public", publicVerifyRouter);
  app.use("/api/accounts", accountsRouter);
  app.use("/api/hr", hrRouter);
  app.use("/api/saudi-final", saudiFinalRouter);
  app.use("/api/admin", adminControlRouter);
  app.use("/api/audit-logs", auditRouter);

  app.use(errorHandler);
  return app;
}

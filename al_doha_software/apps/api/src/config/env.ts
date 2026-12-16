import "dotenv/config";
import path from "node:path";

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5432/aldoha_dev?schema=public",
  sessionCookieName: process.env.SESSION_COOKIE_NAME ?? "aldoha_sid",
  storageVpsLocalDir: path.resolve(
    process.env.STORAGE_VPS_LOCAL_DIR ??
      "e:/Projects/al_doha_medical/al_doha_storage/vps_local"
  ),
  storageR2LocalDir: path.resolve(
    process.env.STORAGE_R2_LOCAL_DIR ??
      "e:/Projects/al_doha_medical/al_doha_storage/r2_local"
  ),
  isProduction: process.env.NODE_ENV === "production",
  isTest: process.env.NODE_ENV === "test",
};

import "dotenv/config";
import path from "node:path";

export type StorageDriver = "local" | "s3" | "hybrid";

function parseStorageDriver(raw: string | undefined): StorageDriver {
  const v = (raw ?? "local").trim().toLowerCase();
  if (v === "s3" || v === "hybrid") return v;
  return "local";
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  publicWebOrigin: process.env.PUBLIC_WEB_ORIGIN ?? "http://localhost:5174",
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5432/aldoha_dev?schema=public",
  sessionCookieName: process.env.SESSION_COOKIE_NAME ?? "aldoha_sid",
  crossSiteCookies: process.env.CROSS_SITE_COOKIES === "true",
  storageDriver: parseStorageDriver(process.env.STORAGE_DRIVER),
  storageVpsLocalDir: path.resolve(
    process.env.STORAGE_VPS_LOCAL_DIR ??
      "e:/Projects/al_doha_medical/al_doha_storage/vps_local"
  ),
  storageR2LocalDir: path.resolve(
    process.env.STORAGE_R2_LOCAL_DIR ??
      "e:/Projects/al_doha_medical/al_doha_storage/r2_local"
  ),
  s3Endpoint: process.env.S3_ENDPOINT ?? "",
  s3Region: process.env.S3_REGION ?? "auto",
  s3Bucket: process.env.S3_BUCKET ?? "",
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
  credentialVaultKey:
    process.env.CREDENTIAL_VAULT_KEY ??
    "aldoha-local-dev-credential-vault-key-change-in-production-2026",
  isProduction: process.env.NODE_ENV === "production",
  isTest: process.env.NODE_ENV === "test",
};

import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../src/config/env.js";
import { createStorageProvider } from "../src/lib/storage.js";

const BRANDING_FILES = [
  "house82_letterhead_v1.jpg",
  "doctorsign_v1.png",
  "officeseal_v1.png",
] as const;

async function main() {
  if (env.storageDriver !== "s3") {
    console.log(
      `STORAGE_DRIVER is "${env.storageDriver}". Set STORAGE_DRIVER=s3 with S3/R2 env vars to upload branding assets to cloud storage.`
    );
    return;
  }

  const storage = createStorageProvider();
  const localBrandingDir = path.join(env.storageVpsLocalDir, "branding");

  for (const file of BRANDING_FILES) {
    const localPath = path.join(localBrandingDir, file);
    const buf = await fs.readFile(localPath);
    await storage.putObject("vps_private", `branding/${file}`, buf);
    console.log(`Uploaded branding/${file} (${buf.byteLength} bytes) -> S3/R2 bucket "${env.s3Bucket}"`);
  }

  const installerPath = path.join(
    env.storageVpsLocalDir,
    "bridge_installer",
    "ALDoha-Bridge-Setup.zip"
  );
  try {
    const zipBuf = await fs.readFile(installerPath);
    await storage.putObject("vps_private", "bridge_installer/ALDoha-Bridge-Setup.zip", zipBuf);
    console.log(
      `Uploaded bridge_installer/ALDoha-Bridge-Setup.zip (${zipBuf.byteLength} bytes) -> S3/R2 bucket "${env.s3Bucket}"`
    );
  } catch {
    console.log("Skipped ALDoha-Bridge-Setup.zip (not built locally yet).");
  }

  console.log("All official branding & bridge installer assets uploaded successfully.");
}

main().catch((err) => {
  console.error("Failed to upload branding assets:", err);
  process.exit(1);
});

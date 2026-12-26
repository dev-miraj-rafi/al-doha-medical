import fs from "node:fs/promises";
import path from "node:path";

export type StorageDomain = "vps_private" | "r2_saudi_final" | "r2_backups";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * Builds a clean, human-readable VPS storage key grouped by Year / MonthName:
 *   photos/2026/December/F-26-2135_a1b2c3d4.jpg
 *   fingerprints/2026/December/F-26-2135_a1b2c3d4.png
 *   xrays/2026/December/F-26-2135_a1b2c3d4.jpg
 * Uses Asia/Dhaka (+06:00) calendar year and month name.
 */
export function buildVpsAttachmentStorageKey(
  attachmentType: "PHOTO" | "FINGERPRINT" | "XRAY",
  regNo: string,
  versionId: string,
  ext: string,
  now: Date = new Date()
): string {
  const dhakaNow = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = String(dhakaNow.getUTCFullYear());
  const monthName = MONTH_NAMES[dhakaNow.getUTCMonth()] ?? "Unknown";
  const folder =
    attachmentType === "PHOTO"
      ? "photos"
      : attachmentType === "FINGERPRINT"
        ? "fingerprints"
        : "xrays";
  const safeReg =
    regNo
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9._-]+/g, "_")
      .replace(/\.{2,}/g, "_")
      .replace(/^[_.-]+|[_.-]+$/g, "")
      .slice(0, 60) || "CASE";
  const shortVer = versionId.replace(/-/g, "").slice(-8).toLowerCase();
  const safeExt = ext.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "bin";
  return `${folder}/${yyyy}/${monthName}/${safeReg}_${shortVer}.${safeExt}`;
}

export interface IStorageProvider {
  putObject(domain: StorageDomain, relativeKey: string, data: Buffer): Promise<void>;
  getObject(domain: StorageDomain, relativeKey: string): Promise<Buffer>;
  deleteObject(domain: StorageDomain, relativeKey: string): Promise<void>;
  exists(domain: StorageDomain, relativeKey: string): Promise<boolean>;
}

/**
 * Local disk storage adapter mirroring VPS private disk + R2 buckets via .env paths.
 * Production switches R2 domains to Cloudflare R2 S3 SDK without altering module code.
 */
export class LocalDiskStorageProvider implements IStorageProvider {
  constructor(
    private readonly vpsLocalDir: string,
    private readonly r2LocalDir: string
  ) {}

  private resolveSafePath(domain: StorageDomain, relativeKey: string): string {
    const cleanKey = relativeKey.replace(/^[/\\]+/, "");
    const baseDir =
      domain === "vps_private"
        ? this.vpsLocalDir
        : domain === "r2_saudi_final"
          ? path.join(this.r2LocalDir, "saudi_final")
          : path.join(this.r2LocalDir, "backups");

    const resolved = path.resolve(baseDir, cleanKey);
    const normalizedBase = path.resolve(baseDir) + path.sep;
    if (!resolved.startsWith(normalizedBase)) {
      throw new Error("Invalid storage key path traversal attempt");
    }
    return resolved;
  }

  async putObject(domain: StorageDomain, relativeKey: string, data: Buffer): Promise<void> {
    const target = this.resolveSafePath(domain, relativeKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data);
  }

  async getObject(domain: StorageDomain, relativeKey: string): Promise<Buffer> {
    const target = this.resolveSafePath(domain, relativeKey);
    return fs.readFile(target);
  }

  async deleteObject(domain: StorageDomain, relativeKey: string): Promise<void> {
    const target = this.resolveSafePath(domain, relativeKey);
    await fs.rm(target, { force: true });
  }

  async exists(domain: StorageDomain, relativeKey: string): Promise<boolean> {
    const target = this.resolveSafePath(domain, relativeKey);
    try {
      await fs.access(target);
      return true;
    } catch {
      return false;
    }
  }
}

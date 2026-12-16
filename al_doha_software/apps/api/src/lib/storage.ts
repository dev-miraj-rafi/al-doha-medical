import fs from "node:fs/promises";
import path from "node:path";

export type StorageDomain = "vps_private" | "r2_saudi_final" | "r2_backups";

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

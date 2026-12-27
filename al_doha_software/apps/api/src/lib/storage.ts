import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env } from "../config/env.js";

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

function guessContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".gz") || lower.endsWith(".dump")) return "application/octet-stream";
  return "application/octet-stream";
}

/**
 * S3-compatible private bucket storage adapter (works with Cloudflare R2 AND Supabase Storage S3).
 */
export class S3StorageProvider implements IStorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(opts: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
  }) {
    if (!opts.endpoint || !opts.bucket || !opts.accessKeyId || !opts.secretAccessKey) {
      throw new Error(
        "S3/R2 storage selected but S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, or S3_SECRET_ACCESS_KEY is missing."
      );
    }
    this.bucket = opts.bucket;
    this.client = new S3Client({
      region: opts.region || "auto",
      endpoint: opts.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: opts.accessKeyId,
        secretAccessKey: opts.secretAccessKey,
      },
    });
  }

  private resolveObjectKey(domain: StorageDomain, relativeKey: string): string {
    const clean = relativeKey.replace(/^[/\\]+/, "").replace(/\\/g, "/");
    if (clean.includes("..")) {
      throw new Error("Invalid storage key path traversal attempt");
    }
    const prefix =
      domain === "vps_private"
        ? "vps_private"
        : domain === "r2_saudi_final"
          ? "saudi_final"
          : "backups";
    return `${prefix}/${clean}`;
  }

  async putObject(domain: StorageDomain, relativeKey: string, data: Buffer): Promise<void> {
    const Key = this.resolveObjectKey(domain, relativeKey);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key,
        Body: data,
        ContentType: guessContentType(Key),
      })
    );
  }

  async getObject(domain: StorageDomain, relativeKey: string): Promise<Buffer> {
    const Key = this.resolveObjectKey(domain, relativeKey);
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key,
      })
    );
    if (!res.Body) {
      throw new Error(`Empty S3 object body for ${Key}`);
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteObject(domain: StorageDomain, relativeKey: string): Promise<void> {
    const Key = this.resolveObjectKey(domain, relativeKey);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key,
      })
    );
  }

  async exists(domain: StorageDomain, relativeKey: string): Promise<boolean> {
    const Key = this.resolveObjectKey(domain, relativeKey);
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key,
        })
      );
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Hybrid VPS + R2 storage adapter:
 * - vps_private (Photos, Fingerprints, X-Rays, Branding) -> Fast local VPS NVMe disk
 * - r2_saudi_final & r2_backups -> Cloudflare R2 / S3 private bucket
 */
export class HybridStorageProvider implements IStorageProvider {
  constructor(
    private readonly local: LocalDiskStorageProvider,
    private readonly s3: S3StorageProvider
  ) {}

  private target(domain: StorageDomain): IStorageProvider {
    return domain === "vps_private" ? this.local : this.s3;
  }

  putObject(domain: StorageDomain, relativeKey: string, data: Buffer): Promise<void> {
    return this.target(domain).putObject(domain, relativeKey, data);
  }

  getObject(domain: StorageDomain, relativeKey: string): Promise<Buffer> {
    return this.target(domain).getObject(domain, relativeKey);
  }

  deleteObject(domain: StorageDomain, relativeKey: string): Promise<void> {
    return this.target(domain).deleteObject(domain, relativeKey);
  }

  exists(domain: StorageDomain, relativeKey: string): Promise<boolean> {
    return this.target(domain).exists(domain, relativeKey);
  }
}

let cachedProvider: IStorageProvider | null = null;

/**
 * Returns the configured storage provider:
 * - STORAGE_DRIVER=local  -> Local disk (dev & local testing)
 * - STORAGE_DRIVER=s3     -> All domains in Cloudflare R2 / Supabase Storage S3 (Render free staging)
 * - STORAGE_DRIVER=hybrid -> VPS private disk + Cloudflare R2 for Saudi Final & Backups (Spaceship VPS)
 */
export function createStorageProvider(): IStorageProvider {
  if (cachedProvider) return cachedProvider;

  if (env.storageDriver === "s3" && !env.isTest) {
    cachedProvider = new S3StorageProvider({
      endpoint: env.s3Endpoint,
      region: env.s3Region,
      bucket: env.s3Bucket,
      accessKeyId: env.s3AccessKeyId,
      secretAccessKey: env.s3SecretAccessKey,
    });
    return cachedProvider;
  }

  const local = new LocalDiskStorageProvider(env.storageVpsLocalDir, env.storageR2LocalDir);

  if (env.storageDriver === "hybrid" && !env.isTest) {
    const s3 = new S3StorageProvider({
      endpoint: env.s3Endpoint,
      region: env.s3Region,
      bucket: env.s3Bucket,
      accessKeyId: env.s3AccessKeyId,
      secretAccessKey: env.s3SecretAccessKey,
    });
    cachedProvider = new HybridStorageProvider(local, s3);
    return cachedProvider;
  }

  cachedProvider = local;
  return cachedProvider;
}

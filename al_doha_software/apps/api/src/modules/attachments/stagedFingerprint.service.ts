import crypto from "node:crypto";
import sharp from "sharp";
import { generateUuidV7, normalizeRegNo } from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { LocalDiskStorageProvider } from "../../lib/storage.js";
import { recordAudit } from "../audit/audit.service.js";

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

export const SAFE_STAGED_REG_NO_RE = /^[A-Z0-9._-]{2,60}$/;

export function buildStagedFingerprintKey(
  rawRegNo: string
): { normRegNo: string; storageKey: string } | null {
  const normRegNo = normalizeRegNo(rawRegNo);
  if (!normRegNo || normRegNo.includes("..") || !SAFE_STAGED_REG_NO_RE.test(normRegNo)) {
    return null;
  }
  return {
    normRegNo,
    storageKey: `fingerprints/staged/${normRegNo}.png`,
  };
}

export async function hasStagedFingerprint(regNo: string): Promise<boolean> {
  const target = buildStagedFingerprintKey(regNo);
  if (!target) return false;
  return storageProvider.exists("vps_private", target.storageKey);
}

export async function saveStagedFingerprint(
  regNo: string,
  pngBuffer: Buffer
): Promise<{ normRegNo: string; storageKey: string }> {
  const target = buildStagedFingerprintKey(regNo);
  if (!target) {
    throw new Error("Invalid REG. NO format (use letters, numbers, -, _, .)");
  }
  await storageProvider.putObject("vps_private", target.storageKey, pngBuffer);
  return target;
}

export async function deleteStagedFingerprintIfExists(regNo: string): Promise<void> {
  const target = buildStagedFingerprintKey(regNo);
  if (!target) return;
  await storageProvider.deleteObject("vps_private", target.storageKey).catch(() => undefined);
}

export async function deleteStorageKeyBestEffort(storageKey: string | null): Promise<void> {
  if (!storageKey) return;
  await storageProvider.deleteObject("vps_private", storageKey).catch(() => undefined);
}

export async function promoteStagedFingerprintForCase(
  tx: Prisma.TransactionClient,
  params: {
    caseId: string;
    regNo: string;
    actorUserId: string;
    actorRole: string;
    ipAddress: string | null;
  }
): Promise<{
  matched: boolean;
  stagedKeyToDelete: string | null;
  attachmentVersionId: string | null;
}> {
  const target = buildStagedFingerprintKey(params.regNo);
  if (!target) {
    return { matched: false, stagedKeyToDelete: null, attachmentVersionId: null };
  }

  const exists = await storageProvider.exists("vps_private", target.storageKey);
  if (!exists) {
    return { matched: false, stagedKeyToDelete: null, attachmentVersionId: null };
  }

  let att = await tx.attachment.findUnique({
    where: {
      caseId_attachmentType: {
        caseId: params.caseId,
        attachmentType: "FINGERPRINT",
      },
    },
  });

  // Never clobber an already-attached fingerprint when editing an existing case
  if (att?.activeVersionId) {
    return { matched: false, stagedKeyToDelete: null, attachmentVersionId: null };
  }

  const buf = await storageProvider.getObject("vps_private", target.storageKey);
  const sha256Hex = crypto.createHash("sha256").update(buf).digest("hex");
  const meta = await sharp(buf).metadata();
  const widthPx = meta.width ?? null;
  const heightPx = meta.height ?? null;

  if (!att) {
    att = await tx.attachment.create({
      data: {
        id: generateUuidV7(),
        caseId: params.caseId,
        attachmentType: "FINGERPRINT",
        computedStatus: "MISSING",
      },
    });
  }

  const latest = await tx.attachmentVersion.findFirst({
    where: { attachmentId: att.id },
    orderBy: { versionNo: "desc" },
    select: { versionNo: true },
  });
  const versionNo = (latest?.versionNo ?? 0) + 1;

  const versionId = generateUuidV7();
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const relativeStorageKey = `fingerprints/${yyyy}/${mm}/${params.caseId}/${versionId}.png`;

  await storageProvider.putObject("vps_private", relativeStorageKey, buf);

  const ver = await tx.attachmentVersion.create({
    data: {
      id: versionId,
      attachmentId: att.id,
      versionNo,
      storageProvider: "LOCAL_VPS",
      relativeStorageKey,
      mimeType: "image/png",
      byteSize: buf.length,
      sha256Hex,
      widthPx,
      heightPx,
      source: "BRIDGE_SLK20R",
      originalFilenameSanitized: `${target.normRegNo}.png`,
      verificationStatus: "UPLOADED",
    },
  });

  await tx.attachment.update({
    where: { id: att.id },
    data: {
      activeVersionId: ver.id,
      computedStatus: "UPLOADED",
    },
  });

  await recordAudit(
    {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      eventType: "FINGERPRINT_AUTO_MATCHED",
      entityType: "attachment_version",
      entityId: ver.id,
      afterSummary: {
        caseId: params.caseId,
        regNo: target.normRegNo,
        fromStagedKey: target.storageKey,
        byteSize: buf.length,
      },
      ipAddress: params.ipAddress,
    },
    tx
  );

  return {
    matched: true,
    stagedKeyToDelete: target.storageKey,
    attachmentVersionId: ver.id,
  };
}

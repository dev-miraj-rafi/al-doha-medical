import crypto from "node:crypto";
import sharp from "sharp";
import type { AttachmentType } from "@aldoha/shared";
import { HttpError } from "../middleware/errorHandler.js";

// Cap sharp memory/CPU spikes to 2 concurrent tasks for 1 vCPU / 2 GB RAM VPS safety
sharp.concurrency(1);

let activeSharpTasks = 0;
const sharpQueue: Array<() => void> = [];

async function withSharpSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeSharpTasks >= 2) {
    await new Promise<void>((resolve) => sharpQueue.push(resolve));
  }
  activeSharpTasks += 1;
  try {
    return await fn();
  } finally {
    activeSharpTasks -= 1;
    const next = sharpQueue.shift();
    if (next) next();
  }
}

export type DetectedKind = "JPEG" | "PNG" | "WEBP" | "BMP" | "TIFF" | "PDF" | "UNKNOWN";

export function detectFileKind(buf: Buffer): DetectedKind {
  if (buf.length < 12) return "UNKNOWN";

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "JPEG";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "PNG";
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "WEBP";
  }
  // BMP: 42 4D
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return "BMP";
  }
  // TIFF: II*\0 or MM\0*
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return "TIFF";
  }
  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "PDF";
  }

  return "UNKNOWN";
}

export interface ProcessedAttachment {
  buffer: Buffer;
  mimeType: string;
  ext: string;
  widthPx: number | null;
  heightPx: number | null;
  byteSize: number;
  sha256Hex: string;
}

export async function processAttachmentBuffer(
  type: AttachmentType,
  rawBuffer: Buffer
): Promise<ProcessedAttachment> {
  const kind = detectFileKind(rawBuffer);
  if (kind === "UNKNOWN") {
    throw new HttpError(400, "Invalid or unsupported file format (magic-byte check failed)");
  }

  if (kind === "PDF") {
    if (type !== "XRAY") {
      throw new HttpError(400, "PDF files are only supported for X-Ray attachments");
    }
    const sha256Hex = crypto.createHash("sha256").update(rawBuffer).digest("hex");
    return {
      buffer: rawBuffer,
      mimeType: "application/pdf",
      ext: "pdf",
      widthPx: null,
      heightPx: null,
      byteSize: rawBuffer.length,
      sha256Hex,
    };
  }

  if (kind === "BMP") {
    throw new HttpError(
      400,
      "Uncompressed BMP upload via web is not allowed; please upload JPEG, PNG, WEBP, or TIFF"
    );
  }

  return withSharpSlot(async () => {
    try {
      if (type === "PHOTO") {
        const { data, info } = await sharp(rawBuffer)
          .rotate()
          .toColourspace("srgb")
          .resize({ width: 600, height: 720, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 89, chromaSubsampling: "4:4:4" })
          .toBuffer({ resolveWithObject: true });

        return {
          buffer: data,
          mimeType: "image/jpeg",
          ext: "jpg",
          widthPx: info.width,
          heightPx: info.height,
          byteSize: data.length,
          sha256Hex: crypto.createHash("sha256").update(data).digest("hex"),
        };
      }

      if (type === "XRAY") {
        const { data, info } = await sharp(rawBuffer)
          .rotate()
          .grayscale()
          .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 88 })
          .toBuffer({ resolveWithObject: true });

        return {
          buffer: data,
          mimeType: "image/jpeg",
          ext: "jpg",
          widthPx: info.width,
          heightPx: info.height,
          byteSize: data.length,
          sha256Hex: crypto.createHash("sha256").update(data).digest("hex"),
        };
      }

      // FINGERPRINT: lossless 8-bit grayscale PNG
      const { data, info } = await sharp(rawBuffer)
        .grayscale()
        .png({ compressionLevel: 9, palette: false })
        .toBuffer({ resolveWithObject: true });

      return {
        buffer: data,
        mimeType: "image/png",
        ext: "png",
        widthPx: info.width,
        heightPx: info.height,
        byteSize: data.length,
        sha256Hex: crypto.createHash("sha256").update(data).digest("hex"),
      };
    } catch {
      throw new HttpError(400, "Corrupt or unreadable image file");
    }
  });
}

/**
 * High-quality color JPEG for Saudi Final live webcam captures (q93, max 1200x1600 px).
 */
export async function processSaudiFinalPhotoBuffer(
  rawBuffer: Buffer
): Promise<ProcessedAttachment> {
  const kind = detectFileKind(rawBuffer);
  if (kind === "UNKNOWN" || kind === "PDF" || kind === "BMP") {
    throw new HttpError(
      400,
      "Saudi Final photo must be a valid JPEG, PNG, WEBP, or TIFF image"
    );
  }

  return withSharpSlot(async () => {
    try {
      const { data, info } = await sharp(rawBuffer)
        .rotate()
        .toColourspace("srgb")
        .resize({ width: 1200, height: 1600, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 93, mozjpeg: true, chromaSubsampling: "4:4:4" })
        .toBuffer({ resolveWithObject: true });

      return {
        buffer: data,
        mimeType: "image/jpeg",
        ext: "jpg",
        widthPx: info.width,
        heightPx: info.height,
        byteSize: data.length,
        sha256Hex: crypto.createHash("sha256").update(data).digest("hex"),
      };
    } catch {
      throw new HttpError(400, "Corrupt or unreadable Saudi Final image");
    }
  });
}

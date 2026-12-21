import { z } from "zod";

export const BRIDGE_INSTALLATION_STATUSES = ["ACTIVE", "REVOKED"] as const;
export type BridgeInstallationStatus = (typeof BRIDGE_INSTALLATION_STATUSES)[number];

export const BRIDGE_DEVICE_TYPES = [
  "SLK20R_FINGERPRINT",
  "ZK_ATTENDANCE",
  "PHOTO_FOLDER",
  "XRAY_FOLDER",
] as const;
export type BridgeDeviceType = (typeof BRIDGE_DEVICE_TYPES)[number];

export const SYNC_OP_TYPES = [
  "FINGERPRINT_UPLOAD",
  "PHOTO_UPLOAD",
  "XRAY_UPLOAD",
  "ATTENDANCE_BATCH",
] as const;
export type SyncOpType = (typeof SYNC_OP_TYPES)[number];

export const bridgeRegisterSchema = z.object({
  workstationName: z.string().trim().min(2).max(100),
  machineFingerprint: z.string().trim().min(2).max(160).optional().default("MANUAL-REG"),
  watchedPhotoDir: z
    .union([z.string().trim().max(260), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  watchedXrayDir: z
    .union([z.string().trim().max(260), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
});

export const bridgeUpdateSchema = z.object({
  workstationName: z.string().trim().min(2).max(100).optional(),
  watchedPhotoDir: z
    .union([z.string().trim().max(260), z.null()])
    .optional()
    .transform((v) => (v === "" ? null : v)),
  watchedXrayDir: z
    .union([z.string().trim().max(260), z.null()])
    .optional()
    .transform((v) => (v === "" ? null : v)),
  status: z.enum(BRIDGE_INSTALLATION_STATUSES).optional(),
});

export const bridgeHeartbeatSchema = z.object({
  bridgeVersion: z.string().trim().min(1).max(40),
  machineFingerprint: z.string().trim().max(160).optional(),
  slk20rConnected: z.boolean().default(false),
  attendanceConnected: z.boolean().default(false),
  photoFolderActive: z.boolean().default(false),
  xrayFolderActive: z.boolean().default(false),
  pendingQueueCount: z.coerce.number().int().min(0).default(0),
  lastError: z
    .union([z.string().trim().max(400), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
});

export const bridgeCaptureTicketRequestSchema = z
  .object({
    caseId: z.string().uuid().optional(),
    regNo: z.string().trim().min(2).max(60).optional(),
    installationId: z.string().uuid().optional(),
  })
  .refine((v) => Boolean(v.caseId || v.regNo), {
    message: "Either caseId or regNo is required",
  });

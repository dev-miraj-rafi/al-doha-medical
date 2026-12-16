import { z } from "zod";

export const SAUDI_FINAL_STATUSES = ["ACTIVE", "EXPORTED", "PURGED"] as const;
export type SaudiFinalStatus = (typeof SAUDI_FINAL_STATUSES)[number];

const uuidSchema = z.string().uuid("Invalid identifier");

const optionalUuidSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  uuidSchema.nullable().optional()
);

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

export const saudiFinalCreateFieldsSchema = z.object({
  passengerName: z.string().trim().min(2, "Passenger name is required").max(160),
  passportNo: z.string().trim().min(3, "Passport number is required").max(60),
  patientId: optionalUuidSchema,
  referenceId: optionalUuidSchema,
  notes: optionalTrimmedString(500),
});

export const saudiFinalUpdateSchema = z.object({
  passengerName: z.string().trim().min(2, "Passenger name is required").max(160).optional(),
  passportNo: z.string().trim().min(3, "Passport number is required").max(60).optional(),
  referenceId: optionalUuidSchema,
  notes: optionalTrimmedString(500),
});

export const saudiFinalExportZipSchema = z.object({
  recordIds: z
    .array(uuidSchema)
    .min(1, "Select at least one passenger record to export")
    .max(200),
});

export const saudiFinalPurgeSchema = z.object({
  retentionDays: z.coerce.number().int().min(1).max(3650).default(60),
});

export type SaudiFinalCreateFieldsInput = z.infer<typeof saudiFinalCreateFieldsSchema>;
export type SaudiFinalUpdateInput = z.infer<typeof saudiFinalUpdateSchema>;
export type SaudiFinalExportZipInput = z.infer<typeof saudiFinalExportZipSchema>;
export type SaudiFinalPurgeInput = z.infer<typeof saudiFinalPurgeSchema>;

import { z } from "zod";
import {
  ATTACHMENT_COMPUTED_STATUSES,
  CASE_STATUSES,
  GENDER_OPTIONS,
  LEPROSY_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  MEDICAL_STATUSES,
  PREGNANCY_OPTIONS,
  TOXICOLOGY_OPTIONS,
  TPHA_OPTIONS,
  VDRL_OPTIONS,
} from "./caseTypes.js";

const isoDateRequired = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

const isoDateOptional = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : v));

const optText = (max = 200) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v));

const optUuid = z
  .union([z.string().uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : v));

export const caseCreateSchema = z.object({
  existingPatientId: optUuid,
  saveAsDraft: z.boolean().optional().default(false),

  // 1. Case & Registration
  regNo: z.string().trim().min(2).max(60),
  regDate: isoDateRequired,
  examDate: isoDateOptional,
  expiryDate: isoDateOptional,
  countryId: z.string().uuid(),
  medicalTypeId: optUuid,
  agencyId: optUuid,
  referenceId: optUuid,
  companyName: optText(160),

  // 2. Personal Info
  fullName: z.string().trim().min(2).max(160),
  fatherName: optText(160),
  motherName: optText(160),
  dateOfBirth: isoDateOptional,
  ageYears: z
    .union([z.coerce.number().int().min(0).max(120), z.literal(""), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  gender: z.enum(GENDER_OPTIONS).default("MALE"),
  maritalStatus: z.enum(MARITAL_STATUS_OPTIONS).default("UNMARRIED"),
  religion: optText(60),
  nationality: z.string().trim().min(2).max(80),

  // 3. Passport Info
  passportNo: z.string().trim().min(3).max(40),
  passportIssueDate: isoDateOptional,
  passportIssuePlace: optText(100),

  // 4. Physical & Radiology
  heightCm: optText(20),
  weightKg: optText(20),
  bp: optText(30),
  pulseBpm: optText(20),
  chestXrayFinding: optText(120),

  // 5. Lab Results
  urineSugar: optText(60),
  urineAlbumin: optText(60),
  malaria: optText(60),
  microfilaria: optText(60),
  bloodGroup: optText(30),
  haemoglobin: optText(30),
  rbs: optText(30),
  sBilirubin: optText(30),
  sgpt: optText(30),
  sgot: optText(30),
  creatinine: optText(30),
  hiv: optText(60),
  hbsag: optText(60),
  antiHcv: optText(60),
  vdrl: z.enum(VDRL_OPTIONS).default("NON-REACTIVE"),
  tpha: z.enum(TPHA_OPTIONS).default("NEGATIVE"),
  pregnancy: z.enum(PREGNANCY_OPTIONS).default("NOT APPLICABLE"),
  opiates: z.enum(TOXICOLOGY_OPTIONS).default("NEGATIVE"),
  amphetamine: z.enum(TOXICOLOGY_OPTIONS).default("NEGATIVE"),
  cannabinoids: z.enum(TOXICOLOGY_OPTIONS).default("NEGATIVE"),
  leprosy: z.enum(LEPROSY_OPTIONS).default("Not Applicable"),

  // 6. Verdict & Standalone Receipt (D-07)
  medicalStatus: z.enum(MEDICAL_STATUSES).default("PENDING"),
  remarks: optText(250),
  receiptAmountText: optText(60),
  receiptPaidText: optText(60),
  receiptInWord: optText(250),

  // 7. Single Test & 4-Line Medicines
  singleTestName: optText(160),
  singleTestResult: optText(160),
  singleTestComments: optText(300),
  medicines: z
    .array(z.string().trim().max(250))
    .max(4)
    .optional()
    .default(["", "", "", ""])
    .transform((arr) => [
      arr[0] ?? "",
      arr[1] ?? "",
      arr[2] ?? "",
      arr[3] ?? "",
    ] as [string, string, string, string]),
});

export const caseUpdateSchema = caseCreateSchema.partial();

export const caseListQuerySchema = z.object({
  q: z.string().trim().optional(),
  fromDate: isoDateOptional,
  toDate: isoDateOptional,
  countryId: optUuid,
  medicalTypeId: optUuid,
  agencyId: optUuid,
  referenceId: optUuid,
  caseStatus: z.enum(CASE_STATUSES).optional(),
  attachmentStatus: z.enum(ATTACHMENT_COMPUTED_STATUSES).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const caseArchiveSchema = z.object({
  status: z.enum(["ARCHIVED", "CANCELLED"]),
  reason: z.string().trim().min(3).max(300),
});

export const attachmentVerifySchema = z
  .object({
    status: z.enum(["VERIFIED", "REJECTED"]),
    rejectionReason: z.string().trim().max(300).optional(),
  })
  .refine(
    (v) => v.status !== "REJECTED" || (v.rejectionReason && v.rejectionReason.length >= 3),
    {
      message: "Rejection reason (min 3 characters) is required when rejecting.",
      path: ["rejectionReason"],
    }
  );

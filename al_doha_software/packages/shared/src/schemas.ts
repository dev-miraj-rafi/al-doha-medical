import { z } from "zod";
import { ROLE_CODES, THEME_PREFERENCES, USER_STATUSES } from "./permissions.js";

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

export const loginSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(1).max(200),
});

export const passwordResetRequestSchema = z.object({
  username: z.string().trim().min(2).max(64),
  note: z.string().trim().max(300).optional(),
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/, "Only letters, digits, dots, underscores, hyphens allowed"),
  fullName: z.string().trim().min(2).max(120),
  roleCode: z.enum(ROLE_CODES),
  password: z.string().min(8).max(200),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  roleCode: z.enum(ROLE_CODES).optional(),
  status: z.enum(USER_STATUSES).optional(),
});

export const adminResetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(200),
  note: z.string().trim().max(300).optional(),
});

export const updateThemeSchema = z.object({
  themePreference: z.enum(THEME_PREFERENCES),
});

export const countryCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  isoCode: z.string().trim().max(10).optional().nullable(),
});

export const countryUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  isoCode: z.string().trim().max(10).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const agencyCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  rlNumber: z.string().trim().max(60).optional().nullable(),
  contact: z.string().trim().max(120).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
});

export const agencyUpdateSchema = agencyCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const referenceCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  officeName: z.string().trim().max(160).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  defaultAgencyId: z.string().uuid().optional().nullable(),
  openingBalance: z.coerce.number().min(-99999999).max(99999999).default(0),
});

export const referenceUpdateSchema = referenceCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const medicalTypeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9_]+$/, "Use uppercase letters, digits, or underscores"),
  name: z.string().trim().min(2).max(120),
  defaultCountryId: z.string().uuid().optional().nullable(),
  initialPrice: z.coerce.number().min(0).max(9999999).optional(),
  effectiveFrom: isoDateSchema.optional(),
});

export const medicalTypeUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  defaultCountryId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional(),
});

export const medicalPriceCreateSchema = z.object({
  unitPrice: z.coerce.number().min(0).max(9999999),
  effectiveFrom: isoDateSchema,
});

export const systemSettingUpdateSchema = z.object({
  valueJson: z.record(z.unknown()),
});

export const auditLogQuerySchema = z.object({
  eventType: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const selfPasswordResetRequestSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const adminClinicConfigSchema = z.object({
  clinicName: z.string().trim().min(2, "Clinic name is required").max(160),
  clinicAddress: z.string().trim().min(5, "Clinic address is required").max(300),
  clinicPhone: z.string().trim().max(80).optional().nullable(),
  clinicEmail: z.string().trim().max(120).optional().nullable(),
  publicVerifyBaseUrl: z.string().trim().max(300),
  saudiFinalRetentionDays: z.coerce.number().int().min(1).max(3650).default(60),
});

export type SelfPasswordResetRequestInput = z.infer<typeof selfPasswordResetRequestSchema>;
export type AdminClinicConfigInput = z.infer<typeof adminClinicConfigSchema>;

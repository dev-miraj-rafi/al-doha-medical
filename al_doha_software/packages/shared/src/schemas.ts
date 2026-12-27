import { z } from "zod";
import { ROLE_CODES, USER_STATUSES } from "./permissions.js";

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
    .min(2, "Username must be at least 2 characters")
    .max(50, "Username must be at most 50 characters")
    .regex(
      /^[a-zA-Z0-9 ._-]+$/,
      "Username may contain letters, numbers, spaces, dots, underscores, or hyphens"
    ),
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
  roleCode: z.enum(ROLE_CODES),
  password: z.string().min(4, "Password must be at least 4 characters").max(200),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  roleCode: z.enum(ROLE_CODES).optional(),
  status: z.enum(USER_STATUSES).optional(),
});

export const adminResetPasswordSchema = z.object({
  newPassword: z.string().min(4, "Password must be at least 4 characters").max(200),
  note: z.string().trim().max(300).optional(),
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
    .regex(/^[A-Z0-9_]+$/, "Use uppercase letters, digits, or underscores")
    .optional(),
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

export type SelfPasswordResetRequestInput = z.infer<typeof selfPasswordResetRequestSchema>;

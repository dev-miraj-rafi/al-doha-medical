import { z } from "zod";

const isoDateYmdSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null(), z.undefined()])
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v === null || v === "") return null;
      return v;
    });

const optionalDate = z
  .union([isoDateYmdSchema, z.literal(""), z.null(), z.undefined()])
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    return v;
  });

const optionalAmount = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v, ctx) => {
    if (v === undefined) return undefined;
    if (v === null || (typeof v === "string" && v.trim() === "")) return null;
    const n = typeof v === "number" ? v : Number(v.trim());
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Amount must be a valid non-negative number" });
      return z.NEVER;
    }
    return n;
  });

export const saudiFinalCreateFieldsSchema = z.object({
  recordCode: optionalText(60),
  passengerName: z.string().trim().min(2, "Passenger name is required").max(160),
  passportNo: z.string().trim().min(3, "Passport number is required").max(60),
  dateOfBirth: optionalDate,
  referenceName: optionalText(160),
  amountPaid: optionalAmount,
});

export const saudiFinalUpdateSchema = z.object({
  recordCode: optionalText(60),
  passengerName: z.string().trim().min(2, "Passenger name is required").max(160).optional(),
  passportNo: z.string().trim().min(3, "Passport number is required").max(60).optional(),
  dateOfBirth: optionalDate,
  referenceName: optionalText(160),
  amountPaid: optionalAmount,
});

export const saudiFinalPurgeSchema = z.object({
  referenceDate: isoDateYmdSchema.optional(),
});

export type SaudiFinalCreateFieldsInput = z.infer<typeof saudiFinalCreateFieldsSchema>;
export type SaudiFinalUpdateInput = z.infer<typeof saudiFinalUpdateSchema>;
export type SaudiFinalPurgeInput = z.infer<typeof saudiFinalPurgeSchema>;

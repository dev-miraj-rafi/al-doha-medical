import { z } from "zod";

const isoDateYmdSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

export const saudiFinalCreateFieldsSchema = z.object({
  passengerName: z.string().trim().min(2, "Passenger name is required").max(160),
  passportNo: z.string().trim().min(3, "Passport number is required").max(60),
});

export const saudiFinalUpdateSchema = z.object({
  passengerName: z.string().trim().min(2, "Passenger name is required").max(160).optional(),
  passportNo: z.string().trim().min(3, "Passport number is required").max(60).optional(),
});

export const saudiFinalPurgeSchema = z.object({
  referenceDate: isoDateYmdSchema.optional(),
});

export type SaudiFinalCreateFieldsInput = z.infer<typeof saudiFinalCreateFieldsSchema>;
export type SaudiFinalUpdateInput = z.infer<typeof saudiFinalUpdateSchema>;
export type SaudiFinalPurgeInput = z.infer<typeof saudiFinalPurgeSchema>;

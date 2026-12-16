import { z } from "zod";

export const CHARGE_SOURCES = ["DAILY_COUNT", "OTHER_SELF_TEST", "REVERSAL"] as const;
export type ChargeSource = (typeof CHARGE_SOURCES)[number];

export const COLLECTION_SOURCES = ["RECEPTION", "DIRECT_REFERENCE"] as const;
export type CollectionSource = (typeof COLLECTION_SOURCES)[number];

export const EXPENSE_PAYMENT_STATUSES = ["PAID", "UNPAID"] as const;
export type ExpensePaymentStatus = (typeof EXPENSE_PAYMENT_STATUSES)[number];

export const DAILY_CLOSING_STATUSES = ["DRAFT", "REVIEWED", "CLOSED"] as const;
export type DailyClosingStatus = (typeof DAILY_CLOSING_STATUSES)[number];

const dateYmdSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const uuidSchema = z.string().uuid("Invalid identifier");

const optionalUuidSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  uuidSchema.nullable()
);

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

export const dailyCountAllocationItemSchema = z.object({
  referenceId: optionalUuidSchema,
  passengerCount: z.coerce.number().int().positive("Passenger count must be at least 1").max(100000),
  notes: optionalTrimmedString(500),
});

export const dailyCountPostSchema = z.object({
  businessDate: dateYmdSchema,
  medicalTypeId: uuidSchema,
  totalPassengers: z.coerce.number().int().positive("Total passengers must be at least 1").max(100000),
  notes: optionalTrimmedString(500),
  allocations: z
    .array(dailyCountAllocationItemSchema)
    .min(1, "At least one reference/walk-in allocation line is required")
    .max(200),
});

export const otherChargeCreateSchema = z.object({
  businessDate: dateYmdSchema,
  referenceId: optionalUuidSchema,
  medicalTypeId: optionalUuidSchema.optional(),
  serviceLabel: z.string().trim().min(2, "Service type/label is required").max(160),
  quantity: z.coerce.number().int().positive("Quantity must be at least 1").max(100000).default(1),
  unitPrice: z.coerce.number().positive("Amount/unit price must be greater than 0").max(10000000),
  description: z.string().trim().min(2, "Description is required").max(500),
  reasonNotes: optionalTrimmedString(500),
});

export const paymentAllocationInputSchema = z.object({
  chargeId: uuidSchema,
  allocatedAmount: z.coerce.number().positive("Allocated amount must be positive").max(100000000),
});

export const paymentCreateSchema = z.object({
  paymentDate: dateYmdSchema,
  referenceId: optionalUuidSchema,
  payerName: z.string().trim().min(2, "Payer name is required").max(160),
  collectionSource: z.enum(COLLECTION_SOURCES),
  amount: z.coerce.number().positive("Payment amount must be greater than 0").max(100000000),
  description: optionalTrimmedString(500),
  allocations: z.array(paymentAllocationInputSchema).max(200).optional(),
});

export const expenseCreateSchema = z.object({
  effectiveBusinessDate: dateYmdSchema,
  category: z.string().trim().min(2, "Expense category is required").max(120),
  amount: z.coerce.number().positive("Expense amount must be greater than 0").max(100000000),
  description: z.string().trim().min(2, "Description is required").max(500),
  paymentStatus: z.enum(EXPENSE_PAYMENT_STATUSES).default("PAID"),
  notes: optionalTrimmedString(500),
});

export const expenseDateCorrectionSchema = z.object({
  effectiveBusinessDate: dateYmdSchema,
  reason: z.string().trim().min(3, "Audit reason is required (min 3 characters)").max(500),
});

export const reversalSchema = z.object({
  reason: z.string().trim().min(3, "Reversal reason is required (min 3 characters)").max(500),
});

export const dailyClosingSaveSchema = z.object({
  openingCash: z.coerce.number().min(-100000000).max(100000000).optional(),
  otherCashMovement: z.coerce.number().min(-100000000).max(100000000).default(0),
  actualCashInHand: z.coerce.number().min(-100000000).max(100000000),
  notes: optionalTrimmedString(1000),
  targetStatus: z.enum(DAILY_CLOSING_STATUSES),
});

export const dailyClosingReopenSchema = z.object({
  reason: z.string().trim().min(5, "Reopen audit reason is required (min 5 characters)").max(500),
});

export type DailyCountPostInput = z.infer<typeof dailyCountPostSchema>;
export type OtherChargeCreateInput = z.infer<typeof otherChargeCreateSchema>;
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;
export type ExpenseCreateInput = z.infer<typeof expenseCreateSchema>;
export type ExpenseDateCorrectionInput = z.infer<typeof expenseDateCorrectionSchema>;
export type ReversalInput = z.infer<typeof reversalSchema>;
export type DailyClosingSaveInput = z.infer<typeof dailyClosingSaveSchema>;
export type DailyClosingReopenInput = z.infer<typeof dailyClosingReopenSchema>;

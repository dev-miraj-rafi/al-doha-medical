import { z } from "zod";

export const EXPENSE_SOURCE_TYPES = ["MANUAL", "HR_ADVANCE", "HR_SALARY"] as const;
export type ExpenseSourceType = (typeof EXPENSE_SOURCE_TYPES)[number];

const dateYmdSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const optionalDateYmdSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : v),
  dateYmdSchema.optional()
);

const uuidSchema = z.string().uuid("Invalid identifier");

const positiveMoneySchema = z.preprocess(
  (v) => {
    if (typeof v === "string" && v.trim() === "") return NaN;
    return Number(v);
  },
  z
    .number({ invalid_type_error: "Enter a valid number" })
    .finite("Enter a valid number")
    .positive("Amount must be greater than 0")
    .max(100000000, "Amount is too large")
);

const positiveIntSchema = z.preprocess(
  (v) => {
    if (typeof v === "string" && v.trim() === "") return NaN;
    return Number(v);
  },
  z
    .number({ invalid_type_error: "Enter a valid whole number" })
    .int("Passenger count must be a whole number")
    .positive("Passenger count must be at least 1")
    .max(100000, "Passenger count is too large")
);

const optionalNoteSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.string().trim().max(300).nullable().optional()
);

// 1. Add Accounts (Reference + Medical Type + Passengers -> Bill)
export const accountEntryCreateSchema = z.object({
  businessDate: optionalDateYmdSchema,
  referenceId: uuidSchema,
  medicalTypeId: uuidSchema,
  passengerCount: positiveIntSchema,
});

export const accountEntryUpdateSchema = z.object({
  businessDate: dateYmdSchema.optional(),
  referenceId: uuidSchema.optional(),
  medicalTypeId: uuidSchema.optional(),
  passengerCount: positiveIntSchema.optional(),
});

// 2. Cash Collection (Cash-only via Reference)
export const cashCollectionCreateSchema = z.object({
  paymentDate: optionalDateYmdSchema,
  referenceId: uuidSchema,
  amount: positiveMoneySchema,
  note: optionalNoteSchema,
});

export const cashCollectionUpdateSchema = z.object({
  paymentDate: dateYmdSchema.optional(),
  referenceId: uuidSchema.optional(),
  amount: positiveMoneySchema.optional(),
  note: optionalNoteSchema,
});

// 3. Expenses (Description + Amount; HR advances/salary auto-sync in Phase 6)
export const expenseCreateSchema = z.object({
  expenseDate: optionalDateYmdSchema,
  description: z.string().trim().min(1, "Description is required").max(300),
  amount: positiveMoneySchema,
});

export const expenseUpdateSchema = z.object({
  expenseDate: dateYmdSchema.optional(),
  description: z.string().trim().min(1, "Description is required").max(300).optional(),
  amount: positiveMoneySchema.optional(),
});

export type AccountEntryCreateInput = z.infer<typeof accountEntryCreateSchema>;
export type AccountEntryUpdateInput = z.infer<typeof accountEntryUpdateSchema>;
export type CashCollectionCreateInput = z.infer<typeof cashCollectionCreateSchema>;
export type CashCollectionUpdateInput = z.infer<typeof cashCollectionUpdateSchema>;
export type ExpenseCreateInput = z.infer<typeof expenseCreateSchema>;
export type ExpenseUpdateInput = z.infer<typeof expenseUpdateSchema>;

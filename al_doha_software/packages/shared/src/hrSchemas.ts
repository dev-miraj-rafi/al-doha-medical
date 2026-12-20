import { z } from "zod";

export const EMPLOYMENT_STATUSES = ["ACTIVE", "INACTIVE", "TERMINATED"] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export const ADVANCE_STATUSES = ["OPEN", "PARTIALLY_SETTLED", "SETTLED"] as const;
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];

export const REPAYMENT_METHODS = ["PAYROLL_DEDUCTION", "CASH_RETURN"] as const;
export type RepaymentMethod = (typeof REPAYMENT_METHODS)[number];

export const PAYROLL_CYCLE_STATUSES = ["DRAFT", "APPROVED", "CLOSED"] as const;
export type PayrollCycleStatus = (typeof PAYROLL_CYCLE_STATUSES)[number];

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

const dateYmdSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const uuidSchema = z.string().uuid("Invalid identifier");

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

export const employeeCreateSchema = z.object({
  employeeCode: optionalTrimmedString(40),
  fullName: z.string().trim().min(2, "Full name is required").max(160),
  phone: optionalTrimmedString(40),
  address: optionalTrimmedString(250),
  designation: z.string().trim().min(2, "Designation is required").max(120),
  joiningDate: dateYmdSchema,
  employmentStatus: z.enum(EMPLOYMENT_STATUSES).default("ACTIVE"),
  zkDeviceUserId: optionalTrimmedString(32),
  baseSalary: z.coerce.number().min(0, "Salary cannot be negative").max(100000000).optional(),
});

export const employeeUpdateSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(160).optional(),
  phone: optionalTrimmedString(40),
  address: optionalTrimmedString(250),
  designation: z.string().trim().min(2, "Designation is required").max(120).optional(),
  joiningDate: dateYmdSchema.optional(),
  employmentStatus: z.enum(EMPLOYMENT_STATUSES).optional(),
  zkDeviceUserId: optionalTrimmedString(32),
});

export const salaryAllowanceItemSchema = z.object({
  name: z.string().trim().min(1, "Allowance name required").max(80),
  amount: z.coerce.number().min(0, "Allowance cannot be negative").max(100000000),
});

export const salaryStructureCreateSchema = z.object({
  baseSalary: z.coerce.number().min(0, "Base salary cannot be negative").max(100000000),
  allowances: z.array(salaryAllowanceItemSchema).max(30).default([]),
  effectiveFrom: dateYmdSchema,
});

export const salaryAdvanceCreateSchema = z.object({
  employeeId: uuidSchema,
  advanceDate: dateYmdSchema.optional(),
  principalAmount: z.coerce.number().positive("Advance amount must be greater than 0").max(100000000),
  notes: optionalTrimmedString(500),
});

export const salaryAdvanceUpdateSchema = z.object({
  advanceDate: dateYmdSchema.optional(),
  principalAmount: z.coerce.number().positive("Advance amount must be greater than 0").max(100000000).optional(),
  notes: optionalTrimmedString(500),
});

export const giveSalarySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  paymentDate: dateYmdSchema.optional(),
});

export const advanceCashReturnSchema = z.object({
  repaymentDate: dateYmdSchema,
  amount: z.coerce.number().positive("Repayment amount must be greater than 0").max(100000000),
  notes: optionalTrimmedString(500),
});

export const attendanceMarkSchema = z.object({
  employeeId: uuidSchema,
  workDate: dateYmdSchema,
  status: z.enum(ATTENDANCE_STATUSES),
  reason: optionalTrimmedString(500),
});

export const attendanceBulkMarkSchema = z.object({
  workDate: dateYmdSchema,
  entries: z
    .array(
      z.object({
        employeeId: uuidSchema,
        status: z.enum(ATTENDANCE_STATUSES),
      })
    )
    .min(1, "At least one employee entry is required")
    .max(500),
});

export const bridgeAttendanceBatchSchema = z.object({
  operationId: uuidSchema,
  deviceModel: optionalTrimmedString(80),
  serialNumber: optionalTrimmedString(80),
  punches: z
    .array(
      z.object({
        zkDeviceUserId: z.string().trim().min(1).max(32),
        punchTime: z.string().datetime({ offset: true }),
        deviceEventId: optionalTrimmedString(80),
      })
    )
    .min(1, "At least one punch record is required")
    .max(5000),
});

export const payrollCycleCreateSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

export const plannedAdvanceDeductionSchema = z.object({
  advanceId: uuidSchema,
  amount: z.coerce.number().positive("Deduction amount must be greater than 0").max(100000000),
});

export const payrollItemUpdateSchema = z.object({
  attendanceAdjustment: z.coerce.number().min(-10000000).max(10000000).default(0),
  otherDeductions: z.coerce.number().min(0).max(10000000).default(0),
  plannedAdvanceDeductions: z.array(plannedAdvanceDeductionSchema).max(50).optional(),
});

export const payrollPaymentCreateSchema = z.object({
  paymentDate: dateYmdSchema,
  amount: z.coerce.number().positive("Payment amount must be greater than 0").max(100000000),
  notes: optionalTrimmedString(500),
});

export type EmployeeCreateInput = z.infer<typeof employeeCreateSchema>;
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateSchema>;
export type SalaryStructureCreateInput = z.infer<typeof salaryStructureCreateSchema>;
export type SalaryAdvanceCreateInput = z.infer<typeof salaryAdvanceCreateSchema>;
export type SalaryAdvanceUpdateInput = z.infer<typeof salaryAdvanceUpdateSchema>;
export type GiveSalaryInput = z.infer<typeof giveSalarySchema>;
export type AdvanceCashReturnInput = z.infer<typeof advanceCashReturnSchema>;
export type AttendanceMarkInput = z.infer<typeof attendanceMarkSchema>;
export type AttendanceBulkMarkInput = z.infer<typeof attendanceBulkMarkSchema>;
export type BridgeAttendanceBatchInput = z.infer<typeof bridgeAttendanceBatchSchema>;
export type PayrollCycleCreateInput = z.infer<typeof payrollCycleCreateSchema>;
export type PayrollItemUpdateInput = z.infer<typeof payrollItemUpdateSchema>;
export type PayrollPaymentCreateInput = z.infer<typeof payrollPaymentCreateSchema>;

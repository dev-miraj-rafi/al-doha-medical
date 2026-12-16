import { generateUuidV7 } from "@aldoha/shared";
import { Prisma, type PrismaClient } from "@prisma/client";
import { HttpError } from "../../middleware/errorHandler.js";
import {
  decToNumber,
  formatUtcDateYmd,
  parseYmdToUtcDate,
} from "../accounts/accounts.service.js";

export type HrDbClient = Prisma.TransactionClient | PrismaClient;

export interface PlannedAdvanceDeduction {
  advanceId: string;
  amount: number;
}

export async function nextEmployeeCode(tx: HrDbClient): Promise<string> {
  const rows = await tx.$queryRawUnsafe<{ val: bigint }[]>(
    `SELECT nextval('employee_code_seq') AS val`
  );
  const num = rows[0]?.val ?? 1n;
  return `EMP-${num.toString().padStart(4, "0")}`;
}

export function computeMonthDateBounds(year: number, month: number): {
  startDate: Date;
  endDate: Date;
  totalCalendarDays: number;
} {
  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0));
  const totalCalendarDays = endDate.getUTCDate();
  return { startDate, endDate, totalCalendarDays };
}

export function toDhakaWorkDateYmd(punchTime: Date): string {
  // Asia/Dhaka is permanently UTC+6 (no DST)
  const dhakaMs = punchTime.getTime() + 6 * 60 * 60 * 1000;
  return new Date(dhakaMs).toISOString().slice(0, 10);
}

export async function resolveActiveSalaryStructure(
  tx: HrDbClient,
  employeeId: string,
  asOfDate: Date
) {
  return tx.salaryStructure.findFirst({
    where: {
      employeeId,
      effectiveFrom: { lte: asOfDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOfDate } }],
    },
    orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
  });
}

export async function countPresentDaysForMonth(
  tx: HrDbClient,
  employeeId: string,
  year: number,
  month: number
): Promise<number> {
  const { startDate, endDate } = computeMonthDateBounds(year, month);
  return tx.attendanceDaily.count({
    where: {
      employeeId,
      workDate: { gte: startDate, lte: endDate },
      status: "PRESENT",
    },
  });
}

export async function syncDraftPayrollItem(
  tx: HrDbClient,
  cycleId: string,
  employeeId: string,
  year: number,
  month: number
) {
  const { endDate } = computeMonthDateBounds(year, month);
  const [presentDays, salaryStruct, existingItem] = await Promise.all([
    countPresentDaysForMonth(tx, employeeId, year, month),
    resolveActiveSalaryStructure(tx, employeeId, endDate),
    tx.payrollItem.findUnique({
      where: { cycleId_employeeId: { cycleId, employeeId } },
    }),
  ]);

  const baseDec = salaryStruct?.baseSalary ?? new Prisma.Decimal(0);
  const allowancesDec = salaryStruct?.allowancesTotal ?? new Prisma.Decimal(0);
  const allowancesList = salaryStruct?.allowancesJson ?? [];

  const existingSnap = (existingItem?.snapshotJson ?? {}) as {
    plannedAdvanceDeductions?: PlannedAdvanceDeduction[];
  };

  let plannedDeductions: PlannedAdvanceDeduction[] = Array.isArray(
    existingSnap.plannedAdvanceDeductions
  )
    ? existingSnap.plannedAdvanceDeductions
    : [];

  // Re-validate planned deductions against live remainingBalance
  if (plannedDeductions.length > 0) {
    const advances = await tx.salaryAdvance.findMany({
      where: {
        employeeId,
        id: { in: plannedDeductions.map((d) => d.advanceId) },
      },
      select: { id: true, remainingBalance: true },
    });
    const balMap = new Map(advances.map((a) => [a.id, decToNumber(a.remainingBalance)]));
    plannedDeductions = plannedDeductions
      .map((d) => {
        const rem = balMap.get(d.advanceId) ?? 0;
        return { advanceId: d.advanceId, amount: Math.min(d.amount, rem) };
      })
      .filter((d) => d.amount > 0);
  }

  const advDedDec = plannedDeductions.reduce(
    (s, d) => s.plus(new Prisma.Decimal(d.amount)),
    new Prisma.Decimal(0)
  );
  const attAdjDec = existingItem?.attendanceAdjustment ?? new Prisma.Decimal(0);
  const otherDedDec = existingItem?.otherDeductions ?? new Prisma.Decimal(0);

  const netPayDec = baseDec
    .plus(allowancesDec)
    .plus(attAdjDec)
    .minus(advDedDec)
    .minus(otherDedDec);

  if (netPayDec.lt(0)) {
    throw new HttpError(400, "Net pay cannot be negative after deductions");
  }

  const paidDec = existingItem?.paidAmount ?? new Prisma.Decimal(0);
  const remPayableDec = netPayDec.minus(paidDec);

  const snapshotJson: Prisma.InputJsonValue = {
    allowances: allowancesList as Prisma.InputJsonValue,
    salaryStructureId: salaryStruct?.id ?? null,
    salaryEffectiveFrom: salaryStruct ? formatUtcDateYmd(salaryStruct.effectiveFrom) : null,
    plannedAdvanceDeductions: plannedDeductions as unknown as Prisma.InputJsonValue,
    asOfDate: formatUtcDateYmd(endDate),
  };

  if (existingItem) {
    return tx.payrollItem.update({
      where: { id: existingItem.id },
      data: {
        totalPresentDays: presentDays,
        baseSalarySnap: baseDec,
        allowancesSnap: allowancesDec,
        advanceDeduction: advDedDec,
        netPay: netPayDec,
        remainingPayable: remPayableDec,
        snapshotJson,
      },
    });
  }

  return tx.payrollItem.create({
    data: {
      id: generateUuidV7(),
      cycleId,
      employeeId,
      totalPresentDays: presentDays,
      baseSalarySnap: baseDec,
      allowancesSnap: allowancesDec,
      attendanceAdjustment: attAdjDec,
      advanceDeduction: advDedDec,
      otherDeductions: otherDedDec,
      netPay: netPayDec,
      paidAmount: paidDec,
      remainingPayable: remPayableDec,
      snapshotJson,
    },
  });
}

export function extractPlannedDeductions(snapshotJson: unknown): PlannedAdvanceDeduction[] {
  if (!snapshotJson || typeof snapshotJson !== "object") return [];
  const raw = (snapshotJson as { plannedAdvanceDeductions?: unknown }).plannedAdvanceDeductions;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (x): x is PlannedAdvanceDeduction =>
      Boolean(x) &&
      typeof x === "object" &&
      typeof (x as PlannedAdvanceDeduction).advanceId === "string" &&
      typeof (x as PlannedAdvanceDeduction).amount === "number"
  );
}

export { decToNumber, formatUtcDateYmd, parseYmdToUtcDate };

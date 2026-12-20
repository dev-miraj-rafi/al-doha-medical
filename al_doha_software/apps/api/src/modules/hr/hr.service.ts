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

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function diffDaysInclusive(startYmd: string, endYmd: string): number {
  const s = parseYmdToUtcDate(startYmd).getTime();
  const e = parseYmdToUtcDate(endYmd).getTime();
  if (e < s) return 0;
  return Math.floor((e - s) / 86_400_000) + 1;
}

export async function computeAttendanceStats(
  tx: HrDbClient,
  employeeId: string,
  joiningDateYmd: string,
  todayDhakaYmd: string
) {
  const monthStartYmd = `${todayDhakaYmd.slice(0, 7)}-01`;
  const effectiveMonthStart = joiningDateYmd > monthStartYmd ? joiningDateYmd : monthStartYmd;
  const monthTotalDays = Math.max(1, diffDaysInclusive(effectiveMonthStart, todayDhakaYmd));
  const overallTotalDays = Math.max(1, diffDaysInclusive(joiningDateYmd, todayDhakaYmd));

  const [monthPresent, overallPresent] = await Promise.all([
    tx.attendanceDaily.count({
      where: {
        employeeId,
        workDate: {
          gte: parseYmdToUtcDate(effectiveMonthStart),
          lte: parseYmdToUtcDate(todayDhakaYmd),
        },
        status: "PRESENT",
      },
    }),
    tx.attendanceDaily.count({
      where: {
        employeeId,
        workDate: {
          gte: parseYmdToUtcDate(joiningDateYmd),
          lte: parseYmdToUtcDate(todayDhakaYmd),
        },
        status: "PRESENT",
      },
    }),
  ]);

  const monthPct = Math.min(100, Math.round((monthPresent / monthTotalDays) * 100));
  const overallPct = Math.min(100, Math.round((overallPresent / overallTotalDays) * 100));

  return {
    thisMonth: {
      presentDays: monthPresent,
      totalDays: monthTotalDays,
      percentage: monthPct,
    },
    overall: {
      presentDays: overallPresent,
      totalDays: overallTotalDays,
      percentage: overallPct,
    },
  };
}

export function listCompletedMonths(
  joiningDateYmd: string,
  todayDhakaYmd: string,
  maxMonths = 12
): Array<{ year: number; month: number; label: string }> {
  const curY = Number(todayDhakaYmd.slice(0, 4));
  const curM = Number(todayDhakaYmd.slice(5, 7));
  const joinY = Number(joiningDateYmd.slice(0, 4));
  const joinM = Number(joiningDateYmd.slice(5, 7));

  const curIdx = curY * 12 + (curM - 1);
  const joinIdx = joinY * 12 + (joinM - 1);

  const out: Array<{ year: number; month: number; label: string }> = [];
  for (let idx = curIdx - 1; idx >= joinIdx && out.length < maxMonths; idx -= 1) {
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    out.push({
      year,
      month,
      label: `${MONTH_NAMES[month - 1]} ${year}`,
    });
  }
  return out;
}

export async function deleteSalaryAdvanceTx(
  tx: HrDbClient,
  advanceId: string
): Promise<{ employeeId: string; amount: number; description: string }> {
  const adv = await tx.salaryAdvance.findUnique({
    where: { id: advanceId },
    include: {
      repayments: { select: { id: true } },
      employee: { select: { fullName: true } },
    },
  });
  if (!adv) {
    throw new HttpError(404, "Salary advance not found");
  }
  if (adv.repayments.length > 0) {
    throw new HttpError(
      400,
      "Cannot delete this advance because it was already deducted from a paid salary. Delete that salary payout first."
    );
  }

  await tx.expense.deleteMany({
    where: { sourceType: "HR_ADVANCE", sourceRefId: advanceId },
  });
  await tx.salaryAdvance.delete({ where: { id: advanceId } });

  return {
    employeeId: adv.employeeId,
    amount: decToNumber(adv.principalAmount),
    description: `Salary Advance - ${adv.employee.fullName}`,
  };
}

export async function deleteSalaryPaymentTx(
  tx: HrDbClient,
  paymentId: string
): Promise<{ employeeId: string; year: number; month: number; amount: number }> {
  const payment = await tx.payrollPayment.findUnique({
    where: { id: paymentId },
    include: {
      payrollItem: {
        include: {
          cycle: true,
          advanceRepayments: true,
        },
      },
    },
  });
  if (!payment) {
    throw new HttpError(404, "Salary payment not found");
  }

  const item = payment.payrollItem;

  // Restore any deducted advances back to remainingBalance
  for (const rep of item.advanceRepayments) {
    const adv = await tx.salaryAdvance.findUnique({ where: { id: rep.advanceId } });
    if (adv) {
      const nextRem = adv.remainingBalance.plus(rep.amount);
      const capped = nextRem.gt(adv.principalAmount) ? adv.principalAmount : nextRem;
      const nextStatus = capped.eq(adv.principalAmount)
        ? "OPEN"
        : capped.gt(0)
          ? "PARTIALLY_SETTLED"
          : "SETTLED";
      await tx.salaryAdvance.update({
        where: { id: adv.id },
        data: { remainingBalance: capped, status: nextStatus },
      });
    }
    await tx.advanceRepayment.delete({ where: { id: rep.id } });
  }

  await tx.expense.deleteMany({
    where: { sourceType: "HR_SALARY", sourceRefId: paymentId },
  });
  await tx.payrollPayment.delete({ where: { id: paymentId } });

  // Remove the payroll item if no other payments remain on it
  const remainingPayments = await tx.payrollPayment.count({
    where: { payrollItemId: item.id },
  });
  if (remainingPayments === 0) {
    await tx.payrollItem.delete({ where: { id: item.id } });
  } else {
    const nextPaid = item.paidAmount.minus(payment.amount);
    const nextRemPayable = item.netPay.minus(nextPaid);
    await tx.payrollItem.update({
      where: { id: item.id },
      data: { paidAmount: nextPaid, remainingPayable: nextRemPayable },
    });
  }

  return {
    employeeId: item.employeeId,
    year: item.cycle.year,
    month: item.cycle.month,
    amount: decToNumber(payment.amount),
  };
}

export { decToNumber, formatUtcDateYmd, parseYmdToUtcDate };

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

export const ATTENDANCE_KEEP_MONTHS = 6;

export function isFridayUtcDate(d: Date): boolean {
  return d.getUTCDay() === 5;
}

export function isFridayYmd(ymd: string): boolean {
  return isFridayUtcDate(parseYmdToUtcDate(ymd));
}

export function countWorkingDaysExcludingFridays(startYmd: string, endYmd: string): number {
  const s = parseYmdToUtcDate(startYmd).getTime();
  const e = parseYmdToUtcDate(endYmd).getTime();
  if (e < s) return 0;
  let count = 0;
  for (let ms = s; ms <= e; ms += 86_400_000) {
    if (new Date(ms).getUTCDay() !== 5) {
      count += 1;
    }
  }
  return count;
}

export async function computeAttendanceStats(
  tx: HrDbClient,
  employeeId: string,
  joiningDateYmd: string,
  todayDhakaYmd: string
) {
  const monthStartYmd = `${todayDhakaYmd.slice(0, 7)}-01`;
  const effectiveMonthStart = joiningDateYmd > monthStartYmd ? joiningDateYmd : monthStartYmd;
  const monthWorkingDays = countWorkingDaysExcludingFridays(effectiveMonthStart, todayDhakaYmd);
  const overallWorkingDays = countWorkingDaysExcludingFridays(joiningDateYmd, todayDhakaYmd);

  const presentRows = await tx.attendanceDaily.findMany({
    where: {
      employeeId,
      workDate: {
        gte: parseYmdToUtcDate(joiningDateYmd),
        lte: parseYmdToUtcDate(todayDhakaYmd),
      },
      status: "PRESENT",
    },
    select: { workDate: true },
  });

  let monthPresent = 0;
  let overallPresent = 0;
  for (const r of presentRows) {
    if (isFridayUtcDate(r.workDate)) continue;
    overallPresent += 1;
    if (formatUtcDateYmd(r.workDate) >= effectiveMonthStart) {
      monthPresent += 1;
    }
  }

  const monthPct =
    monthWorkingDays > 0 ? Math.min(100, Math.round((monthPresent / monthWorkingDays) * 100)) : 0;
  const overallPct =
    overallWorkingDays > 0
      ? Math.min(100, Math.round((overallPresent / overallWorkingDays) * 100))
      : 0;

  return {
    thisMonth: {
      presentDays: monthPresent,
      totalDays: monthWorkingDays,
      percentage: monthPct,
    },
    overall: {
      presentDays: overallPresent,
      totalDays: overallWorkingDays,
      percentage: overallPct,
    },
  };
}

export function computeAttendanceRetentionCutoff(
  referenceYmd: string,
  keepMonths: number = ATTENDANCE_KEEP_MONTHS
): { cutoffMonthYmd: string; cutoffWorkDate: Date; cutoffPunchUtc: Date } {
  const year = Number(referenceYmd.slice(0, 4));
  const month = Number(referenceYmd.slice(5, 7));
  const totalMonths = year * 12 + (month - 1) - keepMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const cutoffMonthYmd = `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-01`;
  return {
    cutoffMonthYmd,
    cutoffWorkDate: parseYmdToUtcDate(cutoffMonthYmd),
    cutoffPunchUtc: new Date(`${cutoffMonthYmd}T00:00:00+06:00`),
  };
}

export async function purgeOldAttendanceRecords(
  tx: HrDbClient,
  referenceYmd?: string,
  keepMonths: number = ATTENDANCE_KEEP_MONTHS
): Promise<{
  cutoffMonthYmd: string;
  keepMonths: number;
  deletedDailyCount: number;
  deletedLogCount: number;
}> {
  const ref = referenceYmd ?? toDhakaWorkDateYmd(new Date());
  const { cutoffMonthYmd, cutoffWorkDate, cutoffPunchUtc } =
    computeAttendanceRetentionCutoff(ref, keepMonths);

  const [dailyRes, logRes] = await Promise.all([
    tx.attendanceDaily.deleteMany({
      where: { workDate: { lt: cutoffWorkDate } },
    }),
    tx.attendanceLog.deleteMany({
      where: { punchTime: { lt: cutoffPunchUtc } },
    }),
  ]);

  return {
    cutoffMonthYmd,
    keepMonths,
    deletedDailyCount: dailyRes.count,
    deletedLogCount: logRes.count,
  };
}

export type CalendarDayStatus =
  | "PRESENT"
  | "ABSENT"
  | "FRIDAY"
  | "FUTURE"
  | "BEFORE_JOINING";

export interface AttendanceCalendarDay {
  date: string;
  day: number;
  weekday: number;
  isFriday: boolean;
  status: CalendarDayStatus;
}

export interface AttendanceCalendarMonth {
  year: number;
  month: number;
  label: string;
  shortLabel: string;
  leadingEmptySlots: number;
  workingDays: number;
  presentDays: number;
  absentDays: number;
  fridayCount: number;
  percentage: number;
  days: AttendanceCalendarDay[];
}

export async function buildEmployeeAttendanceCalendar(
  tx: HrDbClient,
  employeeId: string,
  joiningDateYmd: string,
  todayDhakaYmd: string,
  months: number = ATTENDANCE_KEEP_MONTHS
): Promise<{
  todayDhaka: string;
  keepMonths: number;
  months: AttendanceCalendarMonth[];
}> {
  const clampedMonths = Math.max(1, Math.min(ATTENDANCE_KEEP_MONTHS, months));
  const curY = Number(todayDhakaYmd.slice(0, 4));
  const curM = Number(todayDhakaYmd.slice(5, 7));
  const curIdx = curY * 12 + (curM - 1);

  const periodList: Array<{ year: number; month: number }> = [];
  for (let i = 0; i < clampedMonths; i += 1) {
    const idx = curIdx - i;
    periodList.push({
      year: Math.floor(idx / 12),
      month: (idx % 12) + 1,
    });
  }

  const oldest = periodList[periodList.length - 1]!;
  const newest = periodList[0]!;
  const { startDate: rangeStart } = computeMonthDateBounds(oldest.year, oldest.month);
  const { endDate: rangeEnd } = computeMonthDateBounds(newest.year, newest.month);

  const rows = await tx.attendanceDaily.findMany({
    where: {
      employeeId,
      workDate: { gte: rangeStart, lte: rangeEnd },
    },
    select: { workDate: true, status: true },
  });

  const statusMap = new Map<string, "PRESENT" | "ABSENT">();
  for (const r of rows) {
    statusMap.set(formatUtcDateYmd(r.workDate), r.status);
  }

  const builtMonths: AttendanceCalendarMonth[] = periodList.map(({ year, month }) => {
    const { startDate, totalCalendarDays } = computeMonthDateBounds(year, month);
    const leadingEmptySlots = startDate.getUTCDay();
    const days: AttendanceCalendarDay[] = [];
    let workingDays = 0;
    let presentDays = 0;
    let absentDays = 0;
    let fridayCount = 0;

    const ymPrefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
    for (let day = 1; day <= totalCalendarDays; day += 1) {
      const dateStr = `${ymPrefix}-${String(day).padStart(2, "0")}`;
      const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      const isFriday = weekday === 5;
      let status: CalendarDayStatus;

      if (isFriday) {
        status = "FRIDAY";
        fridayCount += 1;
      } else if (dateStr > todayDhakaYmd) {
        status = "FUTURE";
      } else if (dateStr < joiningDateYmd) {
        status = "BEFORE_JOINING";
      } else {
        workingDays += 1;
        if (statusMap.get(dateStr) === "PRESENT") {
          status = "PRESENT";
          presentDays += 1;
        } else {
          status = "ABSENT";
          absentDays += 1;
        }
      }

      days.push({
        date: dateStr,
        day,
        weekday,
        isFriday,
        status,
      });
    }

    const percentage =
      workingDays > 0 ? Math.min(100, Math.round((presentDays / workingDays) * 100)) : 0;

    return {
      year,
      month,
      label: `${MONTH_NAMES[month - 1]} ${year}`,
      shortLabel: `${MONTH_NAMES[month - 1]!.slice(0, 3)} ${String(year).slice(2)}`,
      leadingEmptySlots,
      workingDays,
      presentDays,
      absentDays,
      fridayCount,
      percentage,
      days,
    };
  });

  return {
    todayDhaka: todayDhakaYmd,
    keepMonths: clampedMonths,
    months: builtMonths,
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

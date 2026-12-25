import { Prisma, type PrismaClient } from "@prisma/client";
import { HttpError } from "../../middleware/errorHandler.js";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export function parseYmdToUtcDate(ymd: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    throw new HttpError(400, `Invalid date format "${ymd}". Expected YYYY-MM-DD.`);
  }
  const parts = ymd.split("-").map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const d = parts[2] ?? 0;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new HttpError(400, `Invalid calendar date "${ymd}".`);
  }
  return dt;
}

export function formatUtcDateYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function decToNumber(val: Prisma.Decimal | number | string | null | undefined): number {
  if (val === null || val === undefined) return 0;
  return Number(new Prisma.Decimal(val).toFixed(2));
}

export function decToFixed(val: Prisma.Decimal | number | string | null | undefined): string {
  if (val === null || val === undefined) return "0.00";
  return new Prisma.Decimal(val).toFixed(2);
}

export async function resolveEffectiveMedicalPrice(
  tx: DbClient,
  medicalTypeId: string,
  businessDate: Date
): Promise<{
  medicalType: { id: string; code: string; name: string; isActive: boolean };
  unitPrice: Prisma.Decimal;
}> {
  const medicalType = await tx.medicalType.findUnique({
    where: { id: medicalTypeId },
    select: { id: true, code: true, name: true, isActive: true },
  });

  if (!medicalType) {
    throw new HttpError(404, "Selected medical type was not found");
  }

  const priceRow = await tx.medicalPriceHistory.findFirst({
    where: {
      medicalTypeId,
      effectiveFrom: { lte: businessDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: businessDate } }],
    },
    orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
    select: { unitPrice: true },
  });

  if (!priceRow) {
    throw new HttpError(
      400,
      `No price set for ${medicalType.name} on or before ${formatUtcDateYmd(businessDate)}`
    );
  }

  return { medicalType, unitPrice: priceRow.unitPrice };
}

export interface ReferenceDueRow {
  referenceId: string;
  name: string;
  officeName: string | null;
  phone: string | null;
  isActive: boolean;
  openingBalance: number;
  totalBill: number;
  totalPaid: number;
  due: number;
  todayPassengers: number;
  todayBilling: number;
  todayCollection: number;
}

export interface PeriodSummary {
  totalCollection: number;
  totalExpense: number;
  totalBilling: number;
  totalPassengers: number;
  passengersByType: Array<{
    medicalTypeId: string;
    medicalTypeName: string;
    passengers: number;
    amount: number;
  }>;
}

export async function computeReferenceDueList(tx: DbClient): Promise<ReferenceDueRow[]> {
  const [refs, chargesByRef, paymentsByRef] = await Promise.all([
    tx.reference.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    tx.financialCharge.groupBy({
      by: ["referenceId"],
      _sum: { totalAmount: true },
    }),
    tx.financialPayment.groupBy({
      by: ["referenceId"],
      _sum: { amount: true },
    }),
  ]);

  const billMap = new Map(
    chargesByRef.map((r) => [r.referenceId, new Prisma.Decimal(r._sum.totalAmount ?? 0)])
  );
  const paidMap = new Map(
    paymentsByRef.map((r) => [r.referenceId, new Prisma.Decimal(r._sum.amount ?? 0)])
  );

  return refs.map((ref) => {
    const opening = new Prisma.Decimal(ref.openingBalance);
    const totalBill = billMap.get(ref.id) ?? new Prisma.Decimal(0);
    const totalPaid = paidMap.get(ref.id) ?? new Prisma.Decimal(0);
    const due = opening.plus(totalBill).minus(totalPaid);

    return {
      referenceId: ref.id,
      name: ref.name,
      officeName: ref.officeName,
      phone: ref.phone,
      isActive: ref.isActive,
      openingBalance: decToNumber(opening),
      totalBill: decToNumber(totalBill),
      totalPaid: decToNumber(totalPaid),
      due: decToNumber(due),
      todayPassengers: 0,
      todayBilling: 0,
      todayCollection: 0,
    };
  });
}

async function computePeriodSummary(
  tx: DbClient,
  startDate: Date,
  endDate: Date,
  medicalTypeNames: Map<string, string>
): Promise<PeriodSummary> {
  const [collectionsAgg, expensesAgg, chargesByType] = await Promise.all([
    tx.financialPayment.aggregate({
      where: { paymentDate: { gte: startDate, lte: endDate } },
      _sum: { amount: true },
    }),
    tx.expense.aggregate({
      where: { expenseDate: { gte: startDate, lte: endDate } },
      _sum: { amount: true },
    }),
    tx.financialCharge.groupBy({
      by: ["medicalTypeId"],
      where: { businessDate: { gte: startDate, lte: endDate } },
      _sum: { passengerCount: true, totalAmount: true },
    }),
  ]);

  let totalPassengers = 0;
  let totalBillingDec = new Prisma.Decimal(0);

  const passengersByType = chargesByType
    .map((row) => {
      const passengers = row._sum.passengerCount ?? 0;
      const amountDec = new Prisma.Decimal(row._sum.totalAmount ?? 0);
      totalPassengers += passengers;
      totalBillingDec = totalBillingDec.plus(amountDec);
      return {
        medicalTypeId: row.medicalTypeId,
        medicalTypeName: medicalTypeNames.get(row.medicalTypeId) ?? "Unknown",
        passengers,
        amount: decToNumber(amountDec),
      };
    })
    .sort((a, b) => a.medicalTypeName.localeCompare(b.medicalTypeName));

  return {
    totalCollection: decToNumber(collectionsAgg._sum.amount ?? 0),
    totalExpense: decToNumber(expensesAgg._sum.amount ?? 0),
    totalBilling: decToNumber(totalBillingDec),
    totalPassengers,
    passengersByType,
  };
}

export async function computeAccountsOverview(
  tx: DbClient,
  selectedDateYmd: string,
  todayDhaka: string
) {
  const dayDate = parseYmdToUtcDate(selectedDateYmd);
  const year = Number(selectedDateYmd.slice(0, 4));
  const month = Number(selectedDateYmd.slice(5, 7)); // 1..12

  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 0));
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31));

  const [
    allCollectionsAgg,
    allExpensesAgg,
    allPassengersAgg,
    referencesBase,
    medicalTypes,
    dayChargesByRef,
    dayPaymentsByRef,
  ] = await Promise.all([
    tx.financialPayment.aggregate({ _sum: { amount: true } }),
    tx.expense.aggregate({ _sum: { amount: true } }),
    tx.financialCharge.aggregate({ _sum: { passengerCount: true } }),
    computeReferenceDueList(tx),
    tx.medicalType.findMany({ select: { id: true, name: true } }),
    tx.financialCharge.groupBy({
      by: ["referenceId"],
      where: { businessDate: dayDate },
      _sum: { passengerCount: true, totalAmount: true },
    }),
    tx.financialPayment.groupBy({
      by: ["referenceId"],
      where: { paymentDate: dayDate },
      _sum: { amount: true },
    }),
  ]);

  const dayChargeMap = new Map(
    dayChargesByRef.map((r) => [
      r.referenceId,
      {
        passengers: r._sum.passengerCount ?? 0,
        billing: decToNumber(r._sum.totalAmount ?? 0),
      },
    ])
  );
  const dayPayMap = new Map(
    dayPaymentsByRef.map((r) => [r.referenceId, decToNumber(r._sum.amount ?? 0)])
  );

  const references = referencesBase.map((r) => {
    const dc = dayChargeMap.get(r.referenceId);
    return {
      ...r,
      todayPassengers: dc?.passengers ?? 0,
      todayBilling: dc?.billing ?? 0,
      todayCollection: dayPayMap.get(r.referenceId) ?? 0,
    };
  });

  const typeNameMap = new Map(medicalTypes.map((m) => [m.id, m.name]));

  const [daily, monthly, yearly] = await Promise.all([
    computePeriodSummary(tx, dayDate, dayDate, typeNameMap),
    computePeriodSummary(tx, monthStart, monthEnd, typeNameMap),
    computePeriodSummary(tx, yearStart, yearEnd, typeNameMap),
  ]);

  const totalCashInHand = decToNumber(
    new Prisma.Decimal(allCollectionsAgg._sum.amount ?? 0).minus(
      new Prisma.Decimal(allExpensesAgg._sum.amount ?? 0)
    )
  );

  const totalReferenceDue = decToNumber(
    references.reduce(
      (sum, r) => sum.plus(new Prisma.Decimal(r.due)),
      new Prisma.Decimal(0)
    )
  );

  return {
    selectedDate: selectedDateYmd,
    todayDhaka,
    totalCashInHand,
    totalReferenceDue,
    allTimeTotalPassengers: allPassengersAgg._sum.passengerCount ?? 0,
    daily,
    monthly,
    yearly,
    references,
  };
}

export async function computeAccountsHistory(
  tx: DbClient,
  params: {
    mode: "year" | "month" | "date";
    year?: number;
    month?: string;
    date?: string;
    todayDhaka: string;
  }
) {
  let startDate: Date;
  let endDate: Date;
  let label: string;
  let selectedValue: string;

  if (params.mode === "year") {
    const y = params.year && Number.isInteger(params.year) && params.year >= 2000 && params.year <= 2100
      ? params.year
      : Number(params.todayDhaka.slice(0, 4));
    startDate = new Date(Date.UTC(y, 0, 1));
    endDate = new Date(Date.UTC(y, 11, 31));
    label = String(y);
    selectedValue = String(y);
  } else if (params.mode === "month") {
    const mStr =
      params.month && /^\d{4}-\d{2}$/.test(params.month)
        ? params.month
        : params.todayDhaka.slice(0, 7);
    const y = Number(mStr.slice(0, 4));
    const m = Number(mStr.slice(5, 7));
    if (m < 1 || m > 12) throw new HttpError(400, "Invalid month parameter (use YYYY-MM)");
    startDate = new Date(Date.UTC(y, m - 1, 1));
    endDate = new Date(Date.UTC(y, m, 0));
    label = new Intl.DateTimeFormat("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(startDate);
    selectedValue = mStr;
  } else {
    const dStr = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? params.date
      : params.todayDhaka;
    startDate = parseYmdToUtcDate(dStr);
    endDate = startDate;
    label = dStr;
    selectedValue = dStr;
  }

  const [
    allCollectionsAgg,
    allExpensesAgg,
    allPassengersAgg,
    allReferences,
    medicalTypes,
    periodChargesByRef,
    periodPaymentsByRef,
    periodEntries,
    periodCollections,
    periodExpenses,
  ] = await Promise.all([
    tx.financialPayment.aggregate({ _sum: { amount: true } }),
    tx.expense.aggregate({ _sum: { amount: true } }),
    tx.financialCharge.aggregate({ _sum: { passengerCount: true } }),
    computeReferenceDueList(tx),
    tx.medicalType.findMany({ select: { id: true, name: true } }),
    tx.financialCharge.groupBy({
      by: ["referenceId"],
      where: { businessDate: { gte: startDate, lte: endDate } },
      _sum: { passengerCount: true, totalAmount: true },
    }),
    tx.financialPayment.groupBy({
      by: ["referenceId"],
      where: { paymentDate: { gte: startDate, lte: endDate } },
      _sum: { amount: true },
    }),
    tx.financialCharge.findMany({
      where: { businessDate: { gte: startDate, lte: endDate } },
      include: {
        reference: { select: { name: true } },
        medicalType: { select: { name: true } },
      },
      orderBy: [{ businessDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    }),
    tx.financialPayment.findMany({
      where: { paymentDate: { gte: startDate, lte: endDate } },
      include: { reference: { select: { name: true } } },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    }),
    tx.expense.findMany({
      where: { expenseDate: { gte: startDate, lte: endDate } },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    }),
  ]);

  const typeNameMap = new Map(medicalTypes.map((m) => [m.id, m.name]));
  const periodSummary = await computePeriodSummary(tx, startDate, endDate, typeNameMap);

  const profit = decToNumber(
    new Prisma.Decimal(periodSummary.totalCollection).minus(
      new Prisma.Decimal(periodSummary.totalExpense)
    )
  );
  const expectedProfit = decToNumber(
    new Prisma.Decimal(periodSummary.totalBilling).minus(
      new Prisma.Decimal(periodSummary.totalExpense)
    )
  );

  const chargeRefMap = new Map(
    periodChargesByRef.map((r) => [
      r.referenceId,
      {
        passengers: r._sum.passengerCount ?? 0,
        billing: decToNumber(r._sum.totalAmount ?? 0),
      },
    ])
  );
  const payRefMap = new Map(
    periodPaymentsByRef.map((r) => [r.referenceId, decToNumber(r._sum.amount ?? 0)])
  );

  const references = allReferences.map((r) => {
    const c = chargeRefMap.get(r.referenceId);
    return {
      referenceId: r.referenceId,
      name: r.name,
      passengers: c?.passengers ?? 0,
      billing: c?.billing ?? 0,
      collection: payRefMap.get(r.referenceId) ?? 0,
      currentDue: r.due,
    };
  });

  const totalCashInHand = decToNumber(
    new Prisma.Decimal(allCollectionsAgg._sum.amount ?? 0).minus(
      new Prisma.Decimal(allExpensesAgg._sum.amount ?? 0)
    )
  );
  const totalDue = decToNumber(
    allReferences.reduce(
      (sum, r) => sum.plus(new Prisma.Decimal(r.due)),
      new Prisma.Decimal(0)
    )
  );

  return {
    mode: params.mode,
    selectedValue,
    label,
    startDate: formatUtcDateYmd(startDate),
    endDate: formatUtcDateYmd(endDate),
    todayDhaka: params.todayDhaka,
    overall: {
      totalPassengers: allPassengersAgg._sum.passengerCount ?? 0,
      totalDue,
      totalCashInHand,
    },
    period: {
      ...periodSummary,
      profit,
      expectedProfit,
    },
    references,
    entries: periodEntries.map((c) => ({
      id: c.id,
      businessDate: formatUtcDateYmd(c.businessDate),
      referenceName: c.reference.name,
      medicalTypeName: c.medicalType.name,
      passengerCount: c.passengerCount,
      totalAmount: decToNumber(c.totalAmount),
    })),
    collections: periodCollections.map((p) => ({
      id: p.id,
      paymentDate: formatUtcDateYmd(p.paymentDate),
      referenceName: p.reference.name,
      amount: decToNumber(p.amount),
    })),
    expenses: periodExpenses.map((e) => ({
      id: e.id,
      expenseDate: formatUtcDateYmd(e.expenseDate),
      description: e.description,
      amount: decToNumber(e.amount),
      sourceType: e.sourceType,
    })),
  };
}

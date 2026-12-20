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
    references,
    medicalTypes,
  ] = await Promise.all([
    tx.financialPayment.aggregate({ _sum: { amount: true } }),
    tx.expense.aggregate({ _sum: { amount: true } }),
    computeReferenceDueList(tx),
    tx.medicalType.findMany({ select: { id: true, name: true } }),
  ]);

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
    daily,
    monthly,
    yearly,
    references,
  };
}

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

export async function nextLedgerNumber(
  tx: DbClient,
  seqName: "charge_no_seq" | "payment_no_seq" | "expense_no_seq",
  prefix: "CHG" | "PAY" | "EXP",
  businessDateYmd: string
): Promise<string> {
  const rows = await tx.$queryRawUnsafe<{ val: bigint }[]>(
    `SELECT nextval('${seqName}') AS val`
  );
  const num = rows[0]?.val ?? 1n;
  const compactDate = businessDateYmd.replace(/-/g, "");
  return `${prefix}-${compactDate}-${num.toString().padStart(4, "0")}`;
}

export async function ensureBusinessDateOpen(
  tx: DbClient,
  businessDate: Date | string
): Promise<void> {
  const ymd = typeof businessDate === "string" ? businessDate : formatUtcDateYmd(businessDate);
  const dateObj = parseYmdToUtcDate(ymd);

  const closing = await tx.dailyClosing.findUnique({
    where: { businessDate: dateObj },
    select: { status: true },
  });

  if (closing?.status === "CLOSED") {
    throw new HttpError(
      409,
      `Business date ${ymd} is CLOSED. Reopen the daily closing with an audit reason before modifying transactions.`,
      "BUSINESS_DATE_CLOSED"
    );
  }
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
      `No effective price configured for ${medicalType.name} on or before ${formatUtcDateYmd(businessDate)}`
    );
  }

  return { medicalType, unitPrice: priceRow.unitPrice };
}

export interface ReferenceLedgerRow {
  referenceId: string;
  name: string;
  officeName: string | null;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  openingBalance: number;
  totalBillings: number;
  totalPayments: number;
  currentDue: number;
  periodBillings: number;
  periodPayments: number;
}

export async function computeReferenceLedger(
  tx: DbClient,
  filters?: { fromDate?: Date; toDate?: Date; search?: string }
): Promise<ReferenceLedgerRow[]> {
  const whereRef: Prisma.ReferenceWhereInput = filters?.search
    ? {
        OR: [
          { name: { contains: filters.search, mode: "insensitive" } },
          { officeName: { contains: filters.search, mode: "insensitive" } },
          { phone: { contains: filters.search, mode: "insensitive" } },
        ],
      }
    : {};

  const refs = await tx.reference.findMany({
    where: whereRef,
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });

  const allChargesByRef = await tx.financialCharge.groupBy({
    by: ["referenceId"],
    where: { referenceId: { not: null } },
    _sum: { lineTotal: true },
  });

  const allPaymentsByRef = await tx.financialPayment.groupBy({
    by: ["referenceId"],
    where: { referenceId: { not: null } },
    _sum: { amount: true },
  });

  const hasPeriod = Boolean(filters?.fromDate || filters?.toDate);
  const chargeDateWhere: Prisma.DateTimeFilter = {};
  const paymentDateWhere: Prisma.DateTimeFilter = {};
  if (filters?.fromDate) {
    chargeDateWhere.gte = filters.fromDate;
    paymentDateWhere.gte = filters.fromDate;
  }
  if (filters?.toDate) {
    chargeDateWhere.lte = filters.toDate;
    paymentDateWhere.lte = filters.toDate;
  }

  const periodChargesByRef = hasPeriod
    ? await tx.financialCharge.groupBy({
        by: ["referenceId"],
        where: { referenceId: { not: null }, businessDate: chargeDateWhere },
        _sum: { lineTotal: true },
      })
    : allChargesByRef;

  const periodPaymentsByRef = hasPeriod
    ? await tx.financialPayment.groupBy({
        by: ["referenceId"],
        where: { referenceId: { not: null }, paymentDate: paymentDateWhere },
        _sum: { amount: true },
      })
    : allPaymentsByRef;

  const allChargeMap = new Map(
    allChargesByRef.map((r) => [r.referenceId!, new Prisma.Decimal(r._sum.lineTotal ?? 0)])
  );
  const allPaymentMap = new Map(
    allPaymentsByRef.map((r) => [r.referenceId!, new Prisma.Decimal(r._sum.amount ?? 0)])
  );
  const periodChargeMap = new Map(
    periodChargesByRef.map((r) => [r.referenceId!, new Prisma.Decimal(r._sum.lineTotal ?? 0)])
  );
  const periodPaymentMap = new Map(
    periodPaymentsByRef.map((r) => [r.referenceId!, new Prisma.Decimal(r._sum.amount ?? 0)])
  );

  return refs.map((ref) => {
    const opening = new Prisma.Decimal(ref.openingBalance);
    const totalBillings = allChargeMap.get(ref.id) ?? new Prisma.Decimal(0);
    const totalPayments = allPaymentMap.get(ref.id) ?? new Prisma.Decimal(0);
    const currentDue = opening.plus(totalBillings).minus(totalPayments);
    const periodBillings = periodChargeMap.get(ref.id) ?? new Prisma.Decimal(0);
    const periodPayments = periodPaymentMap.get(ref.id) ?? new Prisma.Decimal(0);

    return {
      referenceId: ref.id,
      name: ref.name,
      officeName: ref.officeName,
      phone: ref.phone,
      address: ref.address,
      isActive: ref.isActive,
      openingBalance: decToNumber(opening),
      totalBillings: decToNumber(totalBillings),
      totalPayments: decToNumber(totalPayments),
      currentDue: decToNumber(currentDue),
      periodBillings: decToNumber(periodBillings),
      periodPayments: decToNumber(periodPayments),
    };
  });
}

export async function computeTotalReferenceDue(tx: DbClient): Promise<Prisma.Decimal> {
  const rows = await computeReferenceLedger(tx);
  return rows.reduce(
    (sum, r) => sum.plus(new Prisma.Decimal(r.currentDue)),
    new Prisma.Decimal(0)
  );
}

export async function computeDailyClosingMetrics(
  tx: DbClient,
  businessDate: Date,
  overrides?: {
    openingCash?: number;
    otherCashMovement?: number;
    actualCashInHand?: number;
  }
) {
  const [
    billingsAgg,
    receptionCashAgg,
    referenceCashAgg,
    paidExpensesAgg,
    unpaidExpensesAgg,
    existingClosing,
    priorClosing,
    totalRefDueDec,
  ] = await Promise.all([
    tx.financialCharge.aggregate({
      where: { businessDate },
      _sum: { lineTotal: true },
    }),
    tx.financialPayment.aggregate({
      where: { paymentDate: businessDate, collectionSource: "RECEPTION" },
      _sum: { amount: true },
    }),
    tx.financialPayment.aggregate({
      where: { paymentDate: businessDate, collectionSource: "DIRECT_REFERENCE" },
      _sum: { amount: true },
    }),
    tx.expense.aggregate({
      where: { effectiveBusinessDate: businessDate, paymentStatus: "PAID" },
      _sum: { amount: true },
    }),
    tx.expense.aggregate({
      where: { effectiveBusinessDate: businessDate, paymentStatus: "UNPAID" },
      _sum: { amount: true },
    }),
    tx.dailyClosing.findUnique({ where: { businessDate } }),
    tx.dailyClosing.findFirst({
      where: { businessDate: { lt: businessDate } },
      orderBy: { businessDate: "desc" },
      select: { actualCashInHand: true },
    }),
    computeTotalReferenceDue(tx),
  ]);

  const openingCashDec =
    overrides?.openingCash !== undefined
      ? new Prisma.Decimal(overrides.openingCash)
      : existingClosing
        ? existingClosing.openingCash
        : priorClosing?.actualCashInHand ?? new Prisma.Decimal(0);

  const otherCashMovementDec =
    overrides?.otherCashMovement !== undefined
      ? new Prisma.Decimal(overrides.otherCashMovement)
      : existingClosing?.otherCashMovement ?? new Prisma.Decimal(0);

  const dailyBillingsDec = new Prisma.Decimal(billingsAgg._sum.lineTotal ?? 0);
  const cashFromReceptionDec = new Prisma.Decimal(receptionCashAgg._sum.amount ?? 0);
  const cashFromReferencesDec = new Prisma.Decimal(referenceCashAgg._sum.amount ?? 0);
  const totalCashReceivedDec = cashFromReceptionDec.plus(cashFromReferencesDec);
  const totalExpensesDec = new Prisma.Decimal(paidExpensesAgg._sum.amount ?? 0);
  const unpaidExpensesDec = new Prisma.Decimal(unpaidExpensesAgg._sum.amount ?? 0);

  const expectedCashInHandDec = openingCashDec
    .plus(totalCashReceivedDec)
    .minus(totalExpensesDec)
    .plus(otherCashMovementDec);

  const actualCashInHandDec =
    overrides?.actualCashInHand !== undefined
      ? new Prisma.Decimal(overrides.actualCashInHand)
      : existingClosing?.actualCashInHand ?? expectedCashInHandDec;

  const cashDifferenceDec = actualCashInHandDec.minus(expectedCashInHandDec);

  return {
    decimals: {
      openingCash: openingCashDec,
      dailyBillings: dailyBillingsDec,
      cashFromReception: cashFromReceptionDec,
      cashFromReferences: cashFromReferencesDec,
      totalCashReceived: totalCashReceivedDec,
      totalExpenses: totalExpensesDec,
      otherCashMovement: otherCashMovementDec,
      expectedCashInHand: expectedCashInHandDec,
      actualCashInHand: actualCashInHandDec,
      cashDifference: cashDifferenceDec,
      totalReferenceDue: totalRefDueDec,
    },
    summary: {
      businessDate: formatUtcDateYmd(businessDate),
      openingCash: decToNumber(openingCashDec),
      dailyBillings: decToNumber(dailyBillingsDec),
      cashFromReception: decToNumber(cashFromReceptionDec),
      cashFromReferences: decToNumber(cashFromReferencesDec),
      totalCashReceived: decToNumber(totalCashReceivedDec),
      totalExpenses: decToNumber(totalExpensesDec),
      unpaidExpenses: decToNumber(unpaidExpensesDec),
      otherCashMovement: decToNumber(otherCashMovementDec),
      expectedCashInHand: decToNumber(expectedCashInHandDec),
      actualCashInHand: decToNumber(actualCashInHandDec),
      cashDifference: decToNumber(cashDifferenceDec),
      totalReferenceDue: decToNumber(totalRefDueDec),
    },
    existingClosing,
  };
}

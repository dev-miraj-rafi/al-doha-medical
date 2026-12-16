import { Router } from "express";
import {
  dailyClosingReopenSchema,
  dailyClosingSaveSchema,
  dailyCountPostSchema,
  expenseCreateSchema,
  expenseDateCorrectionSchema,
  generateUuidV7,
  otherChargeCreateSchema,
  paymentCreateSchema,
  PERMISSIONS,
  reversalSchema,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";
import {
  computeDailyClosingMetrics,
  computeReferenceLedger,
  computeTotalReferenceDue,
  decToNumber,
  ensureBusinessDateOpen,
  formatUtcDateYmd,
  nextLedgerNumber,
  parseYmdToUtcDate,
  resolveEffectiveMedicalPrice,
} from "./accounts.service.js";

export const accountsRouter = Router();

accountsRouter.use(requireAuth, requireCsrf);

function serializeCharge(c: any) {
  return {
    id: c.id,
    chargeNo: c.chargeNo,
    chargeSource: c.chargeSource,
    dailyCountBatchId: c.dailyCountBatchId,
    businessDate: formatUtcDateYmd(c.businessDate),
    referenceId: c.referenceId,
    referenceName: c.reference?.name ?? null,
    medicalTypeId: c.medicalTypeId,
    medicalTypeName: c.medicalType?.name ?? null,
    serviceLabel: c.serviceLabel,
    quantity: c.quantity,
    unitPrice: decToNumber(c.unitPrice),
    lineTotal: decToNumber(c.lineTotal),
    description: c.description,
    reasonNotes: c.reasonNotes,
    isReversal: c.isReversal,
    reversesChargeId: c.reversesChargeId,
    reversesChargeNo: c.reversesCharge?.chargeNo ?? null,
    reversedByChargeId: c.reversedBy?.id ?? null,
    reversedByChargeNo: c.reversedBy?.chargeNo ?? null,
    reversalReason: c.reversalReason,
    createdById: c.createdById,
    createdByName: c.createdBy?.fullName ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}

function serializePayment(p: any) {
  return {
    id: p.id,
    paymentNo: p.paymentNo,
    paymentDate: formatUtcDateYmd(p.paymentDate),
    referenceId: p.referenceId,
    referenceName: p.reference?.name ?? null,
    payerName: p.payerName,
    collectionSource: p.collectionSource,
    amount: decToNumber(p.amount),
    description: p.description,
    isReversal: p.isReversal,
    reversesPaymentId: p.reversesPaymentId,
    reversesPaymentNo: p.reversesPayment?.paymentNo ?? null,
    reversedByPaymentId: p.reversedBy?.id ?? null,
    reversedByPaymentNo: p.reversedBy?.paymentNo ?? null,
    reversalReason: p.reversalReason,
    receivedById: p.receivedById,
    receivedByName: p.receivedBy?.fullName ?? null,
    allocations: (p.allocations ?? []).map((a: any) => ({
      id: a.id,
      chargeId: a.chargeId,
      chargeNo: a.charge?.chargeNo ?? null,
      allocatedAmount: decToNumber(a.allocatedAmount),
    })),
    createdAt: p.createdAt.toISOString(),
  };
}

function serializeExpense(e: any) {
  return {
    id: e.id,
    expenseNo: e.expenseNo,
    effectiveBusinessDate: formatUtcDateYmd(e.effectiveBusinessDate),
    category: e.category,
    amount: decToNumber(e.amount),
    description: e.description,
    paymentStatus: e.paymentStatus,
    notes: e.notes,
    isReversal: e.isReversal,
    reversesExpenseId: e.reversesExpenseId,
    reversesExpenseNo: e.reversesExpense?.expenseNo ?? null,
    reversedByExpenseId: e.reversedBy?.id ?? null,
    reversedByExpenseNo: e.reversedBy?.expenseNo ?? null,
    reversalReason: e.reversalReason,
    recordedById: e.recordedById,
    recordedByName: e.recordedBy?.fullName ?? null,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

function buildDateFilter(fromDateRaw: unknown, toDateRaw: unknown): Prisma.DateTimeFilter | undefined {
  const filter: Prisma.DateTimeFilter = {};
  if (typeof fromDateRaw === "string" && fromDateRaw.trim()) {
    filter.gte = parseYmdToUtcDate(fromDateRaw.trim());
  }
  if (typeof toDateRaw === "string" && toDateRaw.trim()) {
    filter.lte = parseYmdToUtcDate(toDateRaw.trim());
  }
  return Object.keys(filter).length > 0 ? filter : undefined;
}

// ============================================================
// DAILY COUNTS (Evening Manual Entry) & OTHER / SELF-TEST
// ============================================================

accountsRouter.post(
  "/daily-counts",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const input = dailyCountPostSchema.parse(req.body);
      const businessDate = parseYmdToUtcDate(input.businessDate);

      const allocSum = input.allocations.reduce((sum, item) => sum + item.passengerCount, 0);
      if (allocSum !== input.totalPassengers) {
        throw new HttpError(
          400,
          `Allocation sum (${allocSum}) must exactly equal Total Passengers (${input.totalPassengers})`
        );
      }

      const refIds = [
        ...new Set(input.allocations.map((a) => a.referenceId).filter((v): v is string => Boolean(v))),
      ];

      const result = await prisma.$transaction(async (tx) => {
        await ensureBusinessDateOpen(tx, businessDate);
        const { medicalType, unitPrice } = await resolveEffectiveMedicalPrice(
          tx,
          input.medicalTypeId,
          businessDate
        );

        if (refIds.length > 0) {
          const foundRefs = await tx.reference.findMany({
            where: { id: { in: refIds } },
            select: { id: true },
          });
          if (foundRefs.length !== refIds.length) {
            throw new HttpError(400, "One or more selected references do not exist");
          }
        }

        const batchId = generateUuidV7();
        const batch = await tx.dailyCountBatch.create({
          data: {
            id: batchId,
            businessDate,
            medicalTypeId: medicalType.id,
            totalPassengers: input.totalPassengers,
            unitPriceSnapshot: unitPrice,
            notes: input.notes ?? null,
            enteredById: req.auth!.id,
          },
        });

        const createdCharges = [];
        for (const alloc of input.allocations) {
          const chargeNo = await nextLedgerNumber(tx, "charge_no_seq", "CHG", input.businessDate);
          const lineTotal = unitPrice.mul(alloc.passengerCount);
          const charge = await tx.financialCharge.create({
            data: {
              id: generateUuidV7(),
              chargeNo,
              chargeSource: "DAILY_COUNT",
              dailyCountBatchId: batch.id,
              businessDate,
              referenceId: alloc.referenceId ?? null,
              medicalTypeId: medicalType.id,
              serviceLabel: medicalType.name,
              quantity: alloc.passengerCount,
              unitPrice,
              lineTotal,
              description: alloc.notes ?? input.notes ?? `Daily count (${medicalType.name})`,
              createdById: req.auth!.id,
            },
            include: {
              reference: { select: { name: true } },
              medicalType: { select: { name: true } },
              createdBy: { select: { fullName: true } },
            },
          });
          createdCharges.push(charge);
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_DAILY_COUNT_CREATED",
            entityType: "daily_count_batches",
            entityId: batch.id,
            afterSummary: {
              businessDate: input.businessDate,
              medicalType: medicalType.name,
              totalPassengers: input.totalPassengers,
              unitPrice: decToNumber(unitPrice),
              chargeCount: createdCharges.length,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return { batch, charges: createdCharges };
      });

      res.status(201).json({
        batch: {
          id: result.batch.id,
          businessDate: formatUtcDateYmd(result.batch.businessDate),
          medicalTypeId: result.batch.medicalTypeId,
          totalPassengers: result.batch.totalPassengers,
          unitPriceSnapshot: decToNumber(result.batch.unitPriceSnapshot),
          notes: result.batch.notes,
        },
        charges: result.charges.map(serializeCharge),
      });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/other-charges",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const input = otherChargeCreateSchema.parse(req.body);
      const businessDate = parseYmdToUtcDate(input.businessDate);
      const unitPriceDec = new Prisma.Decimal(input.unitPrice);
      const lineTotalDec = unitPriceDec.mul(input.quantity);

      const charge = await prisma.$transaction(async (tx) => {
        await ensureBusinessDateOpen(tx, businessDate);

        if (input.referenceId) {
          const ref = await tx.reference.findUnique({ where: { id: input.referenceId } });
          if (!ref) throw new HttpError(404, "Selected reference not found");
        }
        if (input.medicalTypeId) {
          const mt = await tx.medicalType.findUnique({ where: { id: input.medicalTypeId } });
          if (!mt) throw new HttpError(404, "Selected medical type not found");
        }

        const chargeNo = await nextLedgerNumber(tx, "charge_no_seq", "CHG", input.businessDate);
        const created = await tx.financialCharge.create({
          data: {
            id: generateUuidV7(),
            chargeNo,
            chargeSource: "OTHER_SELF_TEST",
            businessDate,
            referenceId: input.referenceId ?? null,
            medicalTypeId: input.medicalTypeId ?? null,
            serviceLabel: input.serviceLabel,
            quantity: input.quantity,
            unitPrice: unitPriceDec,
            lineTotal: lineTotalDec,
            description: input.description,
            reasonNotes: input.reasonNotes ?? null,
            createdById: req.auth!.id,
          },
          include: {
            reference: { select: { name: true } },
            medicalType: { select: { name: true } },
            createdBy: { select: { fullName: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_OTHER_CHARGE_CREATED",
            entityType: "financial_charges",
            entityId: created.id,
            afterSummary: {
              chargeNo: created.chargeNo,
              businessDate: input.businessDate,
              serviceLabel: input.serviceLabel,
              quantity: input.quantity,
              unitPrice: decToNumber(unitPriceDec),
              lineTotal: decToNumber(lineTotalDec),
            },
            reason: input.reasonNotes ?? null,
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ charge: serializeCharge(charge) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.get(
  "/charges",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const dateFilter = buildDateFilter(req.query.fromDate, req.query.toDate);
      const referenceId =
        typeof req.query.referenceId === "string" && req.query.referenceId.trim()
          ? req.query.referenceId.trim()
          : undefined;
      const chargeSource =
        typeof req.query.chargeSource === "string" && req.query.chargeSource.trim()
          ? req.query.chargeSource.trim()
          : undefined;

      const where: Prisma.FinancialChargeWhereInput = {};
      if (dateFilter) where.businessDate = dateFilter;
      if (referenceId) where.referenceId = referenceId;
      if (chargeSource) {
        if (!["DAILY_COUNT", "OTHER_SELF_TEST", "REVERSAL"].includes(chargeSource)) {
          throw new HttpError(400, "Invalid chargeSource filter");
        }
        where.chargeSource = chargeSource as "DAILY_COUNT" | "OTHER_SELF_TEST" | "REVERSAL";
      }

      const charges = await prisma.financialCharge.findMany({
        where,
        include: {
          reference: { select: { name: true } },
          medicalType: { select: { name: true } },
          createdBy: { select: { fullName: true } },
          reversesCharge: { select: { id: true, chargeNo: true } },
          reversedBy: { select: { id: true, chargeNo: true } },
        },
        orderBy: [{ businessDate: "desc" }, { createdAt: "desc" }],
        take: 300,
      });

      res.json({ charges: charges.map(serializeCharge) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/charges/:id/reverse",
  requirePermission(PERMISSIONS.ACCOUNTS_REVERSE),
  async (req, res, next) => {
    try {
      const chargeId = String(req.params.id);
      const { reason } = reversalSchema.parse(req.body);

      const reversal = await prisma.$transaction(async (tx) => {
        const original = await tx.financialCharge.findUnique({
          where: { id: chargeId },
          include: { reversedBy: { select: { id: true, chargeNo: true } } },
        });
        if (!original) throw new HttpError(404, "Financial charge not found");
        if (original.isReversal) {
          throw new HttpError(409, "Cannot reverse a reversal entry", "CANNOT_REVERSE_REVERSAL");
        }
        if (original.reversedBy) {
          throw new HttpError(
            409,
            `Charge ${original.chargeNo} has already been reversed by ${original.reversedBy.chargeNo}`,
            "CHARGE_ALREADY_REVERSED"
          );
        }

        const dateYmd = formatUtcDateYmd(original.businessDate);
        await ensureBusinessDateOpen(tx, original.businessDate);

        const reversalNo = await nextLedgerNumber(tx, "charge_no_seq", "CHG", dateYmd);
        const created = await tx.financialCharge.create({
          data: {
            id: generateUuidV7(),
            chargeNo: reversalNo,
            chargeSource: "REVERSAL",
            dailyCountBatchId: original.dailyCountBatchId,
            businessDate: original.businessDate,
            referenceId: original.referenceId,
            medicalTypeId: original.medicalTypeId,
            serviceLabel: `REVERSAL: ${original.serviceLabel}`,
            quantity: original.quantity,
            unitPrice: original.unitPrice.neg(),
            lineTotal: original.lineTotal.neg(),
            description: `Reversal of ${original.chargeNo}`,
            isReversal: true,
            reversesChargeId: original.id,
            reversalReason: reason,
            createdById: req.auth!.id,
          },
          include: {
            reference: { select: { name: true } },
            medicalType: { select: { name: true } },
            createdBy: { select: { fullName: true } },
            reversesCharge: { select: { id: true, chargeNo: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_CHARGE_REVERSED",
            entityType: "financial_charges",
            entityId: original.id,
            beforeSummary: {
              chargeNo: original.chargeNo,
              lineTotal: decToNumber(original.lineTotal),
            },
            afterSummary: {
              reversalChargeNo: created.chargeNo,
              reversalAmount: decToNumber(created.lineTotal),
            },
            reason,
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ reversal: serializeCharge(reversal) });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// CASH COLLECTION (PAYMENTS) & REVERSAL
// ============================================================

accountsRouter.get(
  "/payments",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const dateFilter = buildDateFilter(req.query.fromDate, req.query.toDate);
      const referenceId =
        typeof req.query.referenceId === "string" && req.query.referenceId.trim()
          ? req.query.referenceId.trim()
          : undefined;
      const collectionSource =
        typeof req.query.collectionSource === "string" && req.query.collectionSource.trim()
          ? req.query.collectionSource.trim()
          : undefined;

      const where: Prisma.FinancialPaymentWhereInput = {};
      if (dateFilter) where.paymentDate = dateFilter;
      if (referenceId) where.referenceId = referenceId;
      if (collectionSource) {
        if (!["RECEPTION", "DIRECT_REFERENCE"].includes(collectionSource)) {
          throw new HttpError(400, "Invalid collectionSource filter");
        }
        where.collectionSource = collectionSource as "RECEPTION" | "DIRECT_REFERENCE";
      }

      const payments = await prisma.financialPayment.findMany({
        where,
        include: {
          reference: { select: { name: true } },
          receivedBy: { select: { fullName: true } },
          reversesPayment: { select: { id: true, paymentNo: true } },
          reversedBy: { select: { id: true, paymentNo: true } },
          allocations: {
            include: { charge: { select: { chargeNo: true } } },
          },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        take: 300,
      });

      res.json({ payments: payments.map(serializePayment) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/payments",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const input = paymentCreateSchema.parse(req.body);
      const paymentDate = parseYmdToUtcDate(input.paymentDate);

      if (input.collectionSource === "DIRECT_REFERENCE" && !input.referenceId) {
        throw new HttpError(
          400,
          "Direct reference payment requires selecting a Reference"
        );
      }

      const amountDec = new Prisma.Decimal(input.amount);
      const allocationsInput = input.allocations ?? [];
      const allocSumDec = allocationsInput.reduce(
        (sum, a) => sum.plus(new Prisma.Decimal(a.allocatedAmount)),
        new Prisma.Decimal(0)
      );
      if (allocSumDec.gt(amountDec)) {
        throw new HttpError(
          400,
          "Total allocated amount cannot exceed total cash payment amount"
        );
      }

      const payment = await prisma.$transaction(async (tx) => {
        await ensureBusinessDateOpen(tx, paymentDate);

        if (input.referenceId) {
          const ref = await tx.reference.findUnique({ where: { id: input.referenceId } });
          if (!ref) throw new HttpError(404, "Selected reference not found");
        }

        if (allocationsInput.length > 0) {
          const chargeIds = [...new Set(allocationsInput.map((a) => a.chargeId))];
          const charges = await tx.financialCharge.findMany({
            where: { id: { in: chargeIds } },
            select: { id: true, isReversal: true, referenceId: true },
          });
          if (charges.length !== chargeIds.length) {
            throw new HttpError(400, "One or more allocated charges were not found");
          }
          for (const ch of charges) {
            if (ch.isReversal) {
              throw new HttpError(400, "Cannot allocate payment to a reversal charge");
            }
            if (input.referenceId && ch.referenceId && ch.referenceId !== input.referenceId) {
              throw new HttpError(
                400,
                "Allocated charge belongs to a different Reference"
              );
            }
          }
        }

        const paymentNo = await nextLedgerNumber(tx, "payment_no_seq", "PAY", input.paymentDate);
        const created = await tx.financialPayment.create({
          data: {
            id: generateUuidV7(),
            paymentNo,
            paymentDate,
            referenceId: input.referenceId ?? null,
            payerName: input.payerName,
            collectionSource: input.collectionSource,
            amount: amountDec,
            description: input.description ?? null,
            receivedById: req.auth!.id,
            allocations:
              allocationsInput.length > 0
                ? {
                    create: allocationsInput.map((a) => ({
                      id: generateUuidV7(),
                      chargeId: a.chargeId,
                      allocatedAmount: new Prisma.Decimal(a.allocatedAmount),
                    })),
                  }
                : undefined,
          },
          include: {
            reference: { select: { name: true } },
            receivedBy: { select: { fullName: true } },
            allocations: { include: { charge: { select: { chargeNo: true } } } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_PAYMENT_CREATED",
            entityType: "financial_payments",
            entityId: created.id,
            afterSummary: {
              paymentNo: created.paymentNo,
              paymentDate: input.paymentDate,
              collectionSource: input.collectionSource,
              payerName: input.payerName,
              amount: decToNumber(amountDec),
              referenceId: input.referenceId ?? null,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ payment: serializePayment(payment) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/payments/:id/reverse",
  requirePermission(PERMISSIONS.ACCOUNTS_REVERSE),
  async (req, res, next) => {
    try {
      const paymentId = String(req.params.id);
      const { reason } = reversalSchema.parse(req.body);

      const reversal = await prisma.$transaction(async (tx) => {
        const original = await tx.financialPayment.findUnique({
          where: { id: paymentId },
          include: {
            reversedBy: { select: { id: true, paymentNo: true } },
            allocations: true,
          },
        });
        if (!original) throw new HttpError(404, "Payment not found");
        if (original.isReversal) {
          throw new HttpError(409, "Cannot reverse a reversal payment", "CANNOT_REVERSE_REVERSAL");
        }
        if (original.reversedBy) {
          throw new HttpError(
            409,
            `Payment ${original.paymentNo} has already been reversed by ${original.reversedBy.paymentNo}`,
            "PAYMENT_ALREADY_REVERSED"
          );
        }

        const dateYmd = formatUtcDateYmd(original.paymentDate);
        await ensureBusinessDateOpen(tx, original.paymentDate);

        const reversalNo = await nextLedgerNumber(tx, "payment_no_seq", "PAY", dateYmd);
        const created = await tx.financialPayment.create({
          data: {
            id: generateUuidV7(),
            paymentNo: reversalNo,
            paymentDate: original.paymentDate,
            referenceId: original.referenceId,
            payerName: original.payerName,
            collectionSource: original.collectionSource,
            amount: original.amount.neg(),
            description: `Reversal of ${original.paymentNo}`,
            isReversal: true,
            reversesPaymentId: original.id,
            reversalReason: reason,
            receivedById: req.auth!.id,
            allocations:
              original.allocations.length > 0
                ? {
                    create: original.allocations.map((a) => ({
                      id: generateUuidV7(),
                      chargeId: a.chargeId,
                      allocatedAmount: a.allocatedAmount.neg(),
                    })),
                  }
                : undefined,
          },
          include: {
            reference: { select: { name: true } },
            receivedBy: { select: { fullName: true } },
            reversesPayment: { select: { id: true, paymentNo: true } },
            allocations: { include: { charge: { select: { chargeNo: true } } } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_PAYMENT_REVERSED",
            entityType: "financial_payments",
            entityId: original.id,
            beforeSummary: {
              paymentNo: original.paymentNo,
              amount: decToNumber(original.amount),
            },
            afterSummary: {
              reversalPaymentNo: created.paymentNo,
              reversalAmount: decToNumber(created.amount),
            },
            reason,
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ reversal: serializePayment(reversal) });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// EXPENSES (ADD, CORRECT EFFECTIVE DATE, REVERSE)
// ============================================================

accountsRouter.get(
  "/expenses",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const dateFilter = buildDateFilter(req.query.fromDate, req.query.toDate);
      const category =
        typeof req.query.category === "string" && req.query.category.trim()
          ? req.query.category.trim()
          : undefined;
      const paymentStatus =
        typeof req.query.paymentStatus === "string" && req.query.paymentStatus.trim()
          ? req.query.paymentStatus.trim()
          : undefined;

      const where: Prisma.ExpenseWhereInput = {};
      if (dateFilter) where.effectiveBusinessDate = dateFilter;
      if (category) where.category = { contains: category, mode: "insensitive" };
      if (paymentStatus) {
        if (!["PAID", "UNPAID"].includes(paymentStatus)) {
          throw new HttpError(400, "Invalid paymentStatus filter");
        }
        where.paymentStatus = paymentStatus as "PAID" | "UNPAID";
      }

      const expenses = await prisma.expense.findMany({
        where,
        include: {
          recordedBy: { select: { fullName: true } },
          reversesExpense: { select: { id: true, expenseNo: true } },
          reversedBy: { select: { id: true, expenseNo: true } },
        },
        orderBy: [{ effectiveBusinessDate: "desc" }, { createdAt: "desc" }],
        take: 300,
      });

      res.json({ expenses: expenses.map(serializeExpense) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/expenses",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const input = expenseCreateSchema.parse(req.body);
      const effectiveBusinessDate = parseYmdToUtcDate(input.effectiveBusinessDate);
      const amountDec = new Prisma.Decimal(input.amount);

      const expense = await prisma.$transaction(async (tx) => {
        await ensureBusinessDateOpen(tx, effectiveBusinessDate);

        const expenseNo = await nextLedgerNumber(
          tx,
          "expense_no_seq",
          "EXP",
          input.effectiveBusinessDate
        );
        const created = await tx.expense.create({
          data: {
            id: generateUuidV7(),
            expenseNo,
            effectiveBusinessDate,
            category: input.category,
            amount: amountDec,
            description: input.description,
            paymentStatus: input.paymentStatus,
            notes: input.notes ?? null,
            recordedById: req.auth!.id,
          },
          include: { recordedBy: { select: { fullName: true } } },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_EXPENSE_CREATED",
            entityType: "expenses",
            entityId: created.id,
            afterSummary: {
              expenseNo: created.expenseNo,
              effectiveBusinessDate: input.effectiveBusinessDate,
              category: input.category,
              amount: decToNumber(amountDec),
              paymentStatus: input.paymentStatus,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ expense: serializeExpense(expense) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.patch(
  "/expenses/:id/effective-date",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const expenseId = String(req.params.id);
      const input = expenseDateCorrectionSchema.parse(req.body);
      const newDate = parseYmdToUtcDate(input.effectiveBusinessDate);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.expense.findUnique({
          where: { id: expenseId },
          include: { reversedBy: { select: { id: true } } },
        });
        if (!existing) throw new HttpError(404, "Expense not found");
        if (existing.isReversal || existing.reversedBy) {
          throw new HttpError(
            409,
            "Cannot adjust effective business date on a reversed or reversal expense",
            "EXPENSE_REVERSED_IMMUTABLE"
          );
        }

        const oldDateYmd = formatUtcDateYmd(existing.effectiveBusinessDate);
        await ensureBusinessDateOpen(tx, existing.effectiveBusinessDate);
        await ensureBusinessDateOpen(tx, newDate);

        const saved = await tx.expense.update({
          where: { id: existing.id },
          data: { effectiveBusinessDate: newDate },
          include: {
            recordedBy: { select: { fullName: true } },
            reversesExpense: { select: { id: true, expenseNo: true } },
            reversedBy: { select: { id: true, expenseNo: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_EXPENSE_DATE_CORRECTED",
            entityType: "expenses",
            entityId: existing.id,
            beforeSummary: {
              expenseNo: existing.expenseNo,
              effectiveBusinessDate: oldDateYmd,
            },
            afterSummary: {
              expenseNo: existing.expenseNo,
              effectiveBusinessDate: input.effectiveBusinessDate,
            },
            reason: input.reason,
            ipAddress: req.ip,
          },
          tx
        );

        return saved;
      });

      res.json({ expense: serializeExpense(updated) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/expenses/:id/reverse",
  requirePermission(PERMISSIONS.ACCOUNTS_REVERSE),
  async (req, res, next) => {
    try {
      const expenseId = String(req.params.id);
      const { reason } = reversalSchema.parse(req.body);

      const reversal = await prisma.$transaction(async (tx) => {
        const original = await tx.expense.findUnique({
          where: { id: expenseId },
          include: { reversedBy: { select: { id: true, expenseNo: true } } },
        });
        if (!original) throw new HttpError(404, "Expense not found");
        if (original.isReversal) {
          throw new HttpError(409, "Cannot reverse a reversal expense", "CANNOT_REVERSE_REVERSAL");
        }
        if (original.reversedBy) {
          throw new HttpError(
            409,
            `Expense ${original.expenseNo} has already been reversed by ${original.reversedBy.expenseNo}`,
            "EXPENSE_ALREADY_REVERSED"
          );
        }

        const dateYmd = formatUtcDateYmd(original.effectiveBusinessDate);
        await ensureBusinessDateOpen(tx, original.effectiveBusinessDate);

        const reversalNo = await nextLedgerNumber(tx, "expense_no_seq", "EXP", dateYmd);
        const created = await tx.expense.create({
          data: {
            id: generateUuidV7(),
            expenseNo: reversalNo,
            effectiveBusinessDate: original.effectiveBusinessDate,
            category: original.category,
            amount: original.amount.neg(),
            description: `REVERSAL: ${original.description}`,
            paymentStatus: original.paymentStatus,
            notes: `Reversal of ${original.expenseNo}`,
            isReversal: true,
            reversesExpenseId: original.id,
            reversalReason: reason,
            recordedById: req.auth!.id,
          },
          include: {
            recordedBy: { select: { fullName: true } },
            reversesExpense: { select: { id: true, expenseNo: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_EXPENSE_REVERSED",
            entityType: "expenses",
            entityId: original.id,
            beforeSummary: {
              expenseNo: original.expenseNo,
              amount: decToNumber(original.amount),
            },
            afterSummary: {
              reversalExpenseNo: created.expenseNo,
              reversalAmount: decToNumber(created.amount),
            },
            reason,
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ reversal: serializeExpense(reversal) });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// REFERENCE LEDGER & DRILL-DOWN HISTORY
// ============================================================

accountsRouter.get(
  "/references/ledger",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const dateFilter = buildDateFilter(req.query.fromDate, req.query.toDate);
      const search =
        typeof req.query.search === "string" && req.query.search.trim()
          ? req.query.search.trim()
          : undefined;

      const rows = await computeReferenceLedger(prisma, {
        fromDate: dateFilter?.gte as Date | undefined,
        toDate: dateFilter?.lte as Date | undefined,
        search,
      });

      const totals = rows.reduce(
        (acc, r) => ({
          openingBalance: Number((acc.openingBalance + r.openingBalance).toFixed(2)),
          totalBillings: Number((acc.totalBillings + r.totalBillings).toFixed(2)),
          totalPayments: Number((acc.totalPayments + r.totalPayments).toFixed(2)),
          currentDue: Number((acc.currentDue + r.currentDue).toFixed(2)),
          periodBillings: Number((acc.periodBillings + r.periodBillings).toFixed(2)),
          periodPayments: Number((acc.periodPayments + r.periodPayments).toFixed(2)),
        }),
        {
          openingBalance: 0,
          totalBillings: 0,
          totalPayments: 0,
          currentDue: 0,
          periodBillings: 0,
          periodPayments: 0,
        }
      );

      res.json({ references: rows, totals });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.get(
  "/references/:id/history",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const referenceId = String(req.params.id);
      const dateFilter = buildDateFilter(req.query.fromDate, req.query.toDate);

      const reference = await prisma.reference.findUnique({
        where: { id: referenceId },
        include: { defaultAgency: { select: { name: true } } },
      });
      if (!reference) throw new HttpError(404, "Reference not found");

      const [allCharges, allPayments] = await Promise.all([
        prisma.financialCharge.findMany({
          where: { referenceId },
          include: {
            medicalType: { select: { name: true } },
            createdBy: { select: { fullName: true } },
            reversedBy: { select: { id: true, chargeNo: true } },
          },
          orderBy: [{ businessDate: "asc" }, { createdAt: "asc" }],
        }),
        prisma.financialPayment.findMany({
          where: { referenceId },
          include: {
            receivedBy: { select: { fullName: true } },
            reversedBy: { select: { id: true, paymentNo: true } },
          },
          orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
        }),
      ]);

      const openingDec = new Prisma.Decimal(reference.openingBalance);
      const totalBillingsDec = allCharges.reduce(
        (s, c) => s.plus(c.lineTotal),
        new Prisma.Decimal(0)
      );
      const totalPaymentsDec = allPayments.reduce(
        (s, p) => s.plus(p.amount),
        new Prisma.Decimal(0)
      );
      const currentDueDec = openingDec.plus(totalBillingsDec).minus(totalPaymentsDec);

      // Medical type breakdown (net of reversals, optionally filtered by date)
      const inRange = (dt: Date) => {
        if (dateFilter?.gte && dt < (dateFilter.gte as Date)) return false;
        if (dateFilter?.lte && dt > (dateFilter.lte as Date)) return false;
        return true;
      };

      const breakdownMap = new Map<
        string,
        { label: string; passengerCount: number; amount: Prisma.Decimal }
      >();
      for (const ch of allCharges) {
        if (!inRange(ch.businessDate)) continue;
        const baseLabel = ch.medicalType?.name ?? ch.serviceLabel.replace(/^REVERSAL:\s*/, "");
        const prev = breakdownMap.get(baseLabel) ?? {
          label: baseLabel,
          passengerCount: 0,
          amount: new Prisma.Decimal(0),
        };
        const signedQty = ch.isReversal ? -ch.quantity : ch.quantity;
        prev.passengerCount += signedQty;
        prev.amount = prev.amount.plus(ch.lineTotal);
        breakdownMap.set(baseLabel, prev);
      }

      // Unified chronological ledger with running due
      const timeline = [
        ...allCharges.map((c) => ({
          kind: "CHARGE" as const,
          id: c.id,
          docNo: c.chargeNo,
          date: formatUtcDateYmd(c.businessDate),
          createdAt: c.createdAt.toISOString(),
          label: c.serviceLabel,
          quantity: c.isReversal ? -c.quantity : c.quantity,
          unitPrice: decToNumber(c.unitPrice),
          debit: decToNumber(c.lineTotal),
          credit: 0,
          isReversal: c.isReversal,
          reversalReason: c.reversalReason,
          actorName: c.createdBy?.fullName ?? null,
        })),
        ...allPayments.map((p) => ({
          kind: "PAYMENT" as const,
          id: p.id,
          docNo: p.paymentNo,
          date: formatUtcDateYmd(p.paymentDate),
          createdAt: p.createdAt.toISOString(),
          label: `${p.collectionSource === "DIRECT_REFERENCE" ? "Direct Payment" : "Reception Payment"} — ${p.payerName}`,
          quantity: null,
          unitPrice: null,
          debit: 0,
          credit: decToNumber(p.amount),
          isReversal: p.isReversal,
          reversalReason: p.reversalReason,
          actorName: p.receivedBy?.fullName ?? null,
        })),
      ].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

      let running = openingDec;
      const ledgerWithBalance = timeline
        .map((row) => {
          running = running
            .plus(new Prisma.Decimal(row.debit))
            .minus(new Prisma.Decimal(row.credit));
          return { ...row, runningDue: decToNumber(running) };
        })
        .filter((row) => inRange(parseYmdToUtcDate(row.date)));

      res.json({
        reference: {
          id: reference.id,
          name: reference.name,
          officeName: reference.officeName,
          phone: reference.phone,
          address: reference.address,
          agencyName: reference.defaultAgency?.name ?? null,
          isActive: reference.isActive,
        },
        summary: {
          openingBalance: decToNumber(openingDec),
          totalBillings: decToNumber(totalBillingsDec),
          totalPayments: decToNumber(totalPaymentsDec),
          currentDue: decToNumber(currentDueDec),
        },
        medicalTypeSummary: Array.from(breakdownMap.values()).map((b) => ({
          label: b.label,
          passengerCount: b.passengerCount,
          amount: decToNumber(b.amount),
        })),
        ledger: ledgerWithBalance,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// DAILY CLOSING & AUDITED REOPEN
// ============================================================

accountsRouter.get(
  "/daily-closings/:businessDate",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const businessDateStr = String(req.params.businessDate);
      const businessDate = parseYmdToUtcDate(businessDateStr);

      const result = await computeDailyClosingMetrics(prisma, businessDate);
      const savedClosing = result.existingClosing
        ? await prisma.dailyClosing.findUnique({
            where: { businessDate },
            include: {
              reviewedBy: { select: { fullName: true } },
              closedBy: { select: { fullName: true } },
              reopenedBy: { select: { fullName: true } },
            },
          })
        : null;

      res.json({
        businessDate: businessDateStr,
        status: savedClosing?.status ?? "DRAFT",
        isClosed: savedClosing?.status === "CLOSED",
        liveMetrics: result.summary,
        closing: savedClosing
          ? {
              id: savedClosing.id,
              businessDate: formatUtcDateYmd(savedClosing.businessDate),
              openingCash: decToNumber(savedClosing.openingCash),
              dailyBillings: decToNumber(savedClosing.dailyBillings),
              cashFromReception: decToNumber(savedClosing.cashFromReception),
              cashFromReferences: decToNumber(savedClosing.cashFromReferences),
              totalCashReceived: decToNumber(savedClosing.totalCashReceived),
              totalExpenses: decToNumber(savedClosing.totalExpenses),
              otherCashMovement: decToNumber(savedClosing.otherCashMovement),
              expectedCashInHand: decToNumber(savedClosing.expectedCashInHand),
              actualCashInHand: decToNumber(savedClosing.actualCashInHand),
              cashDifference: decToNumber(savedClosing.cashDifference),
              totalReferenceDue: decToNumber(savedClosing.totalReferenceDue),
              status: savedClosing.status,
              notes: savedClosing.notes,
              reviewedByName: savedClosing.reviewedBy?.fullName ?? null,
              closedByName: savedClosing.closedBy?.fullName ?? null,
              closedAt: savedClosing.closedAt?.toISOString() ?? null,
              reopenedByName: savedClosing.reopenedBy?.fullName ?? null,
              reopenedAt: savedClosing.reopenedAt?.toISOString() ?? null,
              reopenReason: savedClosing.reopenReason,
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/daily-closings/:businessDate",
  requirePermission(PERMISSIONS.ACCOUNTS_CLOSE),
  async (req, res, next) => {
    try {
      const businessDateStr = String(req.params.businessDate);
      const businessDate = parseYmdToUtcDate(businessDateStr);
      const input = dailyClosingSaveSchema.parse(req.body);

      const saved = await prisma.$transaction(async (tx) => {
        const existing = await tx.dailyClosing.findUnique({ where: { businessDate } });
        if (existing?.status === "CLOSED") {
          throw new HttpError(
            409,
            `Daily closing for ${businessDateStr} is already CLOSED. Reopen it first with an audit reason.`,
            "BUSINESS_DATE_CLOSED"
          );
        }

        const metrics = await computeDailyClosingMetrics(tx, businessDate, {
          openingCash: input.openingCash,
          otherCashMovement: input.otherCashMovement,
          actualCashInHand: input.actualCashInHand,
        });

        const d = metrics.decimals;
        const isReviewed = input.targetStatus === "REVIEWED";
        const isClosed = input.targetStatus === "CLOSED";
        const now = new Date();

        const record = await tx.dailyClosing.upsert({
          where: { businessDate },
          create: {
            id: generateUuidV7(),
            businessDate,
            openingCash: d.openingCash,
            dailyBillings: d.dailyBillings,
            cashFromReception: d.cashFromReception,
            cashFromReferences: d.cashFromReferences,
            totalCashReceived: d.totalCashReceived,
            totalExpenses: d.totalExpenses,
            otherCashMovement: d.otherCashMovement,
            expectedCashInHand: d.expectedCashInHand,
            actualCashInHand: d.actualCashInHand,
            cashDifference: d.cashDifference,
            totalReferenceDue: d.totalReferenceDue,
            status: input.targetStatus,
            notes: input.notes ?? null,
            reviewedById: isReviewed || isClosed ? req.auth!.id : null,
            closedById: isClosed ? req.auth!.id : null,
            closedAt: isClosed ? now : null,
          },
          update: {
            openingCash: d.openingCash,
            dailyBillings: d.dailyBillings,
            cashFromReception: d.cashFromReception,
            cashFromReferences: d.cashFromReferences,
            totalCashReceived: d.totalCashReceived,
            totalExpenses: d.totalExpenses,
            otherCashMovement: d.otherCashMovement,
            expectedCashInHand: d.expectedCashInHand,
            actualCashInHand: d.actualCashInHand,
            cashDifference: d.cashDifference,
            totalReferenceDue: d.totalReferenceDue,
            status: input.targetStatus,
            notes: input.notes ?? null,
            reviewedById:
              isReviewed || isClosed ? existing?.reviewedById ?? req.auth!.id : existing?.reviewedById,
            closedById: isClosed ? req.auth!.id : existing?.closedById,
            closedAt: isClosed ? now : existing?.closedAt,
          },
          include: {
            reviewedBy: { select: { fullName: true } },
            closedBy: { select: { fullName: true } },
            reopenedBy: { select: { fullName: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: isClosed ? "ACCOUNTS_DAILY_CLOSING_CLOSED" : "ACCOUNTS_DAILY_CLOSING_SAVED",
            entityType: "daily_closings",
            entityId: record.id,
            beforeSummary: existing ? { status: existing.status } : undefined,
            afterSummary: {
              businessDate: businessDateStr,
              status: record.status,
              expectedCashInHand: decToNumber(record.expectedCashInHand),
              actualCashInHand: decToNumber(record.actualCashInHand),
              cashDifference: decToNumber(record.cashDifference),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return record;
      });

      res.json({
        closing: {
          id: saved.id,
          businessDate: formatUtcDateYmd(saved.businessDate),
          openingCash: decToNumber(saved.openingCash),
          dailyBillings: decToNumber(saved.dailyBillings),
          cashFromReception: decToNumber(saved.cashFromReception),
          cashFromReferences: decToNumber(saved.cashFromReferences),
          totalCashReceived: decToNumber(saved.totalCashReceived),
          totalExpenses: decToNumber(saved.totalExpenses),
          otherCashMovement: decToNumber(saved.otherCashMovement),
          expectedCashInHand: decToNumber(saved.expectedCashInHand),
          actualCashInHand: decToNumber(saved.actualCashInHand),
          cashDifference: decToNumber(saved.cashDifference),
          totalReferenceDue: decToNumber(saved.totalReferenceDue),
          status: saved.status,
          notes: saved.notes,
          reviewedByName: saved.reviewedBy?.fullName ?? null,
          closedByName: saved.closedBy?.fullName ?? null,
          closedAt: saved.closedAt?.toISOString() ?? null,
          reopenedByName: saved.reopenedBy?.fullName ?? null,
          reopenedAt: saved.reopenedAt?.toISOString() ?? null,
          reopenReason: saved.reopenReason,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/daily-closings/:businessDate/reopen",
  requirePermission(PERMISSIONS.ACCOUNTS_CLOSE),
  async (req, res, next) => {
    try {
      const businessDateStr = String(req.params.businessDate);
      const businessDate = parseYmdToUtcDate(businessDateStr);
      const { reason } = dailyClosingReopenSchema.parse(req.body);

      const reopened = await prisma.$transaction(async (tx) => {
        const existing = await tx.dailyClosing.findUnique({ where: { businessDate } });
        if (!existing) throw new HttpError(404, "Daily closing record not found");
        if (existing.status !== "CLOSED") {
          throw new HttpError(
            409,
            "Only a CLOSED daily closing can be reopened",
            "CLOSING_NOT_CLOSED"
          );
        }

        const saved = await tx.dailyClosing.update({
          where: { businessDate },
          data: {
            status: "DRAFT",
            reopenedById: req.auth!.id,
            reopenedAt: new Date(),
            reopenReason: reason,
          },
          include: {
            reviewedBy: { select: { fullName: true } },
            closedBy: { select: { fullName: true } },
            reopenedBy: { select: { fullName: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNTS_DAILY_CLOSING_REOPENED",
            entityType: "daily_closings",
            entityId: saved.id,
            beforeSummary: { status: "CLOSED", businessDate: businessDateStr },
            afterSummary: { status: "DRAFT", businessDate: businessDateStr },
            reason,
            ipAddress: req.ip,
          },
          tx
        );

        return saved;
      });

      res.json({
        closing: {
          id: reopened.id,
          businessDate: formatUtcDateYmd(reopened.businessDate),
          status: reopened.status,
          reopenedByName: reopened.reopenedBy?.fullName ?? null,
          reopenedAt: reopened.reopenedAt?.toISOString() ?? null,
          reopenReason: reopened.reopenReason,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// FINANCIAL OVERVIEW (Daily / Monthly / 6-Month / All / Custom)
// ============================================================

accountsRouter.get(
  "/overview",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const range =
        typeof req.query.range === "string" && req.query.range.trim()
          ? req.query.range.trim()
          : "6m";
      const todayYmd = formatUtcDateYmd(new Date());

      let fromDate: Date | undefined;
      let toDate: Date | undefined;

      if (range === "daily") {
        const ymd =
          typeof req.query.date === "string" && req.query.date.trim()
            ? req.query.date.trim()
            : todayYmd;
        fromDate = parseYmdToUtcDate(ymd);
        toDate = fromDate;
      } else if (range === "monthly") {
        const ym =
          typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month.trim())
            ? req.query.month.trim()
            : todayYmd.slice(0, 7);
        const ymParts = ym.split("-").map(Number);
        const y = ymParts[0] ?? 2026;
        const m = ymParts[1] ?? 1;
        fromDate = new Date(Date.UTC(y, m - 1, 1));
        toDate = new Date(Date.UTC(y, m, 0));
      } else if (range === "6m") {
        const end = parseYmdToUtcDate(todayYmd);
        const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 5, 1));
        fromDate = start;
        toDate = end;
      } else if (range === "custom") {
        if (typeof req.query.fromDate === "string" && req.query.fromDate.trim()) {
          fromDate = parseYmdToUtcDate(req.query.fromDate.trim());
        }
        if (typeof req.query.toDate === "string" && req.query.toDate.trim()) {
          toDate = parseYmdToUtcDate(req.query.toDate.trim());
        }
      } else if (range !== "all") {
        throw new HttpError(400, "Invalid overview range (use daily, monthly, 6m, all, or custom)");
      }

      const chargeWhere: Prisma.FinancialChargeWhereInput = {};
      const paymentWhere: Prisma.FinancialPaymentWhereInput = {};
      const expenseWhere: Prisma.ExpenseWhereInput = {};

      if (fromDate || toDate) {
        chargeWhere.businessDate = {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        };
        paymentWhere.paymentDate = {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        };
        expenseWhere.effectiveBusinessDate = {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        };
      }

      const [charges, payments, expenses, refLedger, totalRefDueDec] = await Promise.all([
        prisma.financialCharge.findMany({
          where: chargeWhere,
          include: { medicalType: { select: { name: true } } },
        }),
        prisma.financialPayment.findMany({ where: paymentWhere }),
        prisma.expense.findMany({ where: expenseWhere }),
        computeReferenceLedger(prisma, { fromDate, toDate }),
        computeTotalReferenceDue(prisma),
      ]);

      let billings = new Prisma.Decimal(0);
      const medicalMap = new Map<
        string,
        { label: string; passengerCount: number; amount: Prisma.Decimal }
      >();
      const dailyMap = new Map<
        string,
        { date: string; billings: Prisma.Decimal; cashReceived: Prisma.Decimal; expensesPaid: Prisma.Decimal }
      >();

      const getDayRow = (ymd: string) => {
        let row = dailyMap.get(ymd);
        if (!row) {
          row = {
            date: ymd,
            billings: new Prisma.Decimal(0),
            cashReceived: new Prisma.Decimal(0),
            expensesPaid: new Prisma.Decimal(0),
          };
          dailyMap.set(ymd, row);
        }
        return row;
      };

      for (const ch of charges) {
        billings = billings.plus(ch.lineTotal);
        const ymd = formatUtcDateYmd(ch.businessDate);
        getDayRow(ymd).billings = getDayRow(ymd).billings.plus(ch.lineTotal);

        const baseLabel = ch.medicalType?.name ?? ch.serviceLabel.replace(/^REVERSAL:\s*/, "");
        const prev = medicalMap.get(baseLabel) ?? {
          label: baseLabel,
          passengerCount: 0,
          amount: new Prisma.Decimal(0),
        };
        prev.passengerCount += ch.isReversal ? -ch.quantity : ch.quantity;
        prev.amount = prev.amount.plus(ch.lineTotal);
        medicalMap.set(baseLabel, prev);
      }

      let cashFromReception = new Prisma.Decimal(0);
      let cashFromReferences = new Prisma.Decimal(0);
      for (const pay of payments) {
        if (pay.collectionSource === "RECEPTION") {
          cashFromReception = cashFromReception.plus(pay.amount);
        } else {
          cashFromReferences = cashFromReferences.plus(pay.amount);
        }
        const ymd = formatUtcDateYmd(pay.paymentDate);
        getDayRow(ymd).cashReceived = getDayRow(ymd).cashReceived.plus(pay.amount);
      }
      const cashReceived = cashFromReception.plus(cashFromReferences);

      let expensesPaid = new Prisma.Decimal(0);
      let expensesUnpaid = new Prisma.Decimal(0);
      const expenseCatMap = new Map<
        string,
        { category: string; paidAmount: Prisma.Decimal; unpaidAmount: Prisma.Decimal; totalAmount: Prisma.Decimal }
      >();

      for (const exp of expenses) {
        const cat = expenseCatMap.get(exp.category) ?? {
          category: exp.category,
          paidAmount: new Prisma.Decimal(0),
          unpaidAmount: new Prisma.Decimal(0),
          totalAmount: new Prisma.Decimal(0),
        };
        if (exp.paymentStatus === "PAID") {
          expensesPaid = expensesPaid.plus(exp.amount);
          cat.paidAmount = cat.paidAmount.plus(exp.amount);
          const ymd = formatUtcDateYmd(exp.effectiveBusinessDate);
          getDayRow(ymd).expensesPaid = getDayRow(ymd).expensesPaid.plus(exp.amount);
        } else {
          expensesUnpaid = expensesUnpaid.plus(exp.amount);
          cat.unpaidAmount = cat.unpaidAmount.plus(exp.amount);
        }
        cat.totalAmount = cat.totalAmount.plus(exp.amount);
        expenseCatMap.set(exp.category, cat);
      }

      const netCashFlow = cashReceived.minus(expensesPaid);

      res.json({
        range,
        period: {
          fromDate: fromDate ? formatUtcDateYmd(fromDate) : null,
          toDate: toDate ? formatUtcDateYmd(toDate) : null,
        },
        totals: {
          billings: decToNumber(billings),
          cashReceived: decToNumber(cashReceived),
          cashFromReception: decToNumber(cashFromReception),
          cashFromReferences: decToNumber(cashFromReferences),
          expensesPaid: decToNumber(expensesPaid),
          expensesUnpaid: decToNumber(expensesUnpaid),
          netCashFlow: decToNumber(netCashFlow),
          totalReferenceOutstanding: decToNumber(totalRefDueDec),
        },
        medicalTypeSummary: Array.from(medicalMap.values())
          .map((m) => ({
            label: m.label,
            passengerCount: m.passengerCount,
            amount: decToNumber(m.amount),
          }))
          .sort((a, b) => b.amount - a.amount),
        referenceSummary: refLedger,
        expenseCategorySummary: Array.from(expenseCatMap.values())
          .map((e) => ({
            category: e.category,
            paidAmount: decToNumber(e.paidAmount),
            unpaidAmount: decToNumber(e.unpaidAmount),
            totalAmount: decToNumber(e.totalAmount),
          }))
          .sort((a, b) => b.totalAmount - a.totalAmount),
        dailyBreakdown: Array.from(dailyMap.values())
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((d) => ({
            date: d.date,
            billings: decToNumber(d.billings),
            cashReceived: decToNumber(d.cashReceived),
            expensesPaid: decToNumber(d.expensesPaid),
          })),
      });
    } catch (err) {
      next(err);
    }
  }
);

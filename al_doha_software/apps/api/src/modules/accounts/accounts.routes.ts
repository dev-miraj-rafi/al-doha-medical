import { Router } from "express";
import { Prisma } from "@prisma/client";
import {
  accountEntryCreateSchema,
  accountEntryUpdateSchema,
  cashCollectionCreateSchema,
  cashCollectionUpdateSchema,
  expenseCreateSchema,
  expenseUpdateSchema,
  generateUuidV7,
  PERMISSIONS,
} from "@aldoha/shared";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";
import {
  deleteSalaryAdvanceTx,
  deleteSalaryPaymentTx,
  toDhakaWorkDateYmd,
} from "../hr/hr.service.js";
import {
  computeAccountsHistory,
  computeAccountsOverview,
  computeReferenceDueList,
  decToNumber,
  formatUtcDateYmd,
  parseYmdToUtcDate,
  resolveEffectiveMedicalPrice,
} from "./accounts.service.js";

export const accountsRouter = Router();

accountsRouter.use(requireAuth, requireCsrf);

function serializeEntry(c: {
  id: string;
  businessDate: Date;
  referenceId: string;
  medicalTypeId: string;
  passengerCount: number;
  unitPrice: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  createdAt: Date;
  reference?: { name: string } | null;
  medicalType?: { name: string } | null;
  createdBy?: { fullName: string } | null;
}) {
  return {
    id: c.id,
    businessDate: formatUtcDateYmd(c.businessDate),
    referenceId: c.referenceId,
    referenceName: c.reference?.name ?? "",
    medicalTypeId: c.medicalTypeId,
    medicalTypeName: c.medicalType?.name ?? "",
    passengerCount: c.passengerCount,
    unitPrice: decToNumber(c.unitPrice),
    totalAmount: decToNumber(c.totalAmount),
    createdByName: c.createdBy?.fullName ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}

function serializeCollection(p: {
  id: string;
  paymentDate: Date;
  referenceId: string;
  amount: Prisma.Decimal;
  note: string | null;
  createdAt: Date;
  reference?: { name: string } | null;
  receivedBy?: { fullName: string } | null;
}) {
  return {
    id: p.id,
    paymentDate: formatUtcDateYmd(p.paymentDate),
    referenceId: p.referenceId,
    referenceName: p.reference?.name ?? "",
    amount: decToNumber(p.amount),
    note: p.note,
    receivedByName: p.receivedBy?.fullName ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}

function serializeExpense(e: {
  id: string;
  expenseDate: Date;
  description: string;
  amount: Prisma.Decimal;
  sourceType: string;
  sourceRefId: string | null;
  createdAt: Date;
  recordedBy?: { fullName: string } | null;
}) {
  return {
    id: e.id,
    expenseDate: formatUtcDateYmd(e.expenseDate),
    description: e.description,
    amount: decToNumber(e.amount),
    sourceType: e.sourceType,
    sourceRefId: e.sourceRefId,
    recordedByName: e.recordedBy?.fullName ?? null,
    createdAt: e.createdAt.toISOString(),
  };
}

// ============================================================
// OVERVIEW & DROPDOWN OPTIONS
// ============================================================

accountsRouter.get(
  "/overview",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const rawDate =
        typeof req.query.date === "string" && req.query.date.trim()
          ? req.query.date.trim()
          : todayDhaka;
      // Validate format
      parseYmdToUtcDate(rawDate);

      const overview = await computeAccountsOverview(prisma, rawDate, todayDhaka);
      res.json(overview);
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.get(
  "/history",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const rawMode = String(req.query.mode ?? "month").toLowerCase();
      const mode: "year" | "month" | "date" =
        rawMode === "year" || rawMode === "date" ? rawMode : "month";
      const year = req.query.year ? Number(req.query.year) : undefined;
      const month = typeof req.query.month === "string" ? req.query.month.trim() : undefined;
      const date = typeof req.query.date === "string" ? req.query.date.trim() : undefined;

      const history = await computeAccountsHistory(prisma, {
        mode,
        year,
        month,
        date,
        todayDhaka,
      });
      res.json(history);
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.get(
  "/options",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (_req, res, next) => {
    try {
      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const todayDate = parseYmdToUtcDate(todayDhaka);

      const [refDueList, medTypes] = await Promise.all([
        computeReferenceDueList(prisma),
        prisma.medicalType.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          include: {
            priceHistory: {
              where: {
                effectiveFrom: { lte: todayDate },
                OR: [{ effectiveTo: null }, { effectiveTo: { gte: todayDate } }],
              },
              orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
              take: 1,
            },
          },
        }),
      ]);

      res.json({
        todayDhaka,
        references: refDueList
          .filter((r) => r.isActive)
          .map((r) => ({
            id: r.referenceId,
            name: r.name,
            currentDue: r.due,
          })),
        medicalTypes: medTypes.map((mt) => ({
          id: mt.id,
          name: mt.name,
          currentPrice: mt.priceHistory[0] ? decToNumber(mt.priceHistory[0].unitPrice) : null,
        })),
      });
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
      const ref = await prisma.reference.findUnique({ where: { id: referenceId } });
      if (!ref) throw new HttpError(404, "Reference not found");

      const [entries, collections] = await Promise.all([
        prisma.financialCharge.findMany({
          where: { referenceId },
          include: {
            reference: { select: { name: true } },
            medicalType: { select: { name: true } },
            createdBy: { select: { fullName: true } },
          },
          orderBy: [{ businessDate: "desc" }, { createdAt: "desc" }],
          take: 300,
        }),
        prisma.financialPayment.findMany({
          where: { referenceId },
          include: {
            reference: { select: { name: true } },
            receivedBy: { select: { fullName: true } },
          },
          orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
          take: 300,
        }),
      ]);

      const totalBillDec = entries.reduce(
        (sum, e) => sum.plus(new Prisma.Decimal(e.totalAmount)),
        new Prisma.Decimal(0)
      );
      const totalPaidDec = collections.reduce(
        (sum, c) => sum.plus(new Prisma.Decimal(c.amount)),
        new Prisma.Decimal(0)
      );
      const openingDec = new Prisma.Decimal(ref.openingBalance);
      const dueDec = openingDec.plus(totalBillDec).minus(totalPaidDec);

      res.json({
        reference: {
          id: ref.id,
          name: ref.name,
          phone: ref.phone,
        },
        summary: {
          openingBalance: decToNumber(openingDec),
          totalBill: decToNumber(totalBillDec),
          totalPaid: decToNumber(totalPaidDec),
          due: decToNumber(dueDec),
        },
        entries: entries.map(serializeEntry),
        collections: collections.map(serializeCollection),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// ADD ACCOUNTS (Entries: Reference + Medical Type + Passengers)
// ============================================================

accountsRouter.get(
  "/entries",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const where: Prisma.FinancialChargeWhereInput = {};
      if (typeof req.query.date === "string" && req.query.date.trim()) {
        where.businessDate = parseYmdToUtcDate(req.query.date.trim());
      }
      if (typeof req.query.referenceId === "string" && req.query.referenceId.trim()) {
        where.referenceId = req.query.referenceId.trim();
      }

      const items = await prisma.financialCharge.findMany({
        where,
        include: {
          reference: { select: { name: true } },
          medicalType: { select: { name: true } },
          createdBy: { select: { fullName: true } },
        },
        orderBy: [{ businessDate: "desc" }, { createdAt: "desc" }],
        take: 300,
      });

      res.json({ entries: items.map(serializeEntry) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/entries",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const input = accountEntryCreateSchema.parse(req.body);
      const dateYmd = input.businessDate ?? toDhakaWorkDateYmd(new Date());
      const businessDate = parseYmdToUtcDate(dateYmd);

      const created = await prisma.$transaction(async (tx) => {
        const ref = await tx.reference.findUnique({ where: { id: input.referenceId } });
        if (!ref) throw new HttpError(404, "Selected reference was not found");

        const { medicalType, unitPrice } = await resolveEffectiveMedicalPrice(
          tx,
          input.medicalTypeId,
          businessDate
        );

        const totalAmount = unitPrice.mul(input.passengerCount).toDecimalPlaces(2);

        const row = await tx.financialCharge.create({
          data: {
            id: generateUuidV7(),
            businessDate,
            referenceId: ref.id,
            medicalTypeId: medicalType.id,
            passengerCount: input.passengerCount,
            unitPrice,
            totalAmount,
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
            eventType: "ACCOUNT_ENTRY_CREATED",
            entityType: "financial_charges",
            entityId: row.id,
            afterSummary: {
              businessDate: dateYmd,
              referenceName: ref.name,
              medicalTypeName: medicalType.name,
              passengerCount: input.passengerCount,
              unitPrice: decToNumber(unitPrice),
              totalAmount: decToNumber(totalAmount),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return row;
      });

      res.status(201).json({ entry: serializeEntry(created) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.patch(
  "/entries/:id",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const input = accountEntryUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.financialCharge.findUnique({ where: { id } });
        if (!existing) throw new HttpError(404, "Account entry not found");

        const nextDate = input.businessDate
          ? parseYmdToUtcDate(input.businessDate)
          : existing.businessDate;
        const nextRefId = input.referenceId ?? existing.referenceId;
        const nextMedTypeId = input.medicalTypeId ?? existing.medicalTypeId;
        const nextCount = input.passengerCount ?? existing.passengerCount;

        const ref = await tx.reference.findUnique({ where: { id: nextRefId } });
        if (!ref) throw new HttpError(404, "Selected reference was not found");

        let nextUnitPrice = new Prisma.Decimal(existing.unitPrice);
        if (
          input.medicalTypeId !== undefined && input.medicalTypeId !== existing.medicalTypeId ||
          (input.businessDate !== undefined &&
            input.businessDate !== formatUtcDateYmd(existing.businessDate))
        ) {
          const resolved = await resolveEffectiveMedicalPrice(tx, nextMedTypeId, nextDate);
          nextUnitPrice = resolved.unitPrice;
        }

        const nextTotal = nextUnitPrice.mul(nextCount).toDecimalPlaces(2);

        const row = await tx.financialCharge.update({
          where: { id },
          data: {
            businessDate: nextDate,
            referenceId: nextRefId,
            medicalTypeId: nextMedTypeId,
            passengerCount: nextCount,
            unitPrice: nextUnitPrice,
            totalAmount: nextTotal,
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
            eventType: "ACCOUNT_ENTRY_UPDATED",
            entityType: "financial_charges",
            entityId: row.id,
            beforeSummary: {
              businessDate: formatUtcDateYmd(existing.businessDate),
              passengerCount: existing.passengerCount,
              totalAmount: decToNumber(existing.totalAmount),
            },
            afterSummary: {
              businessDate: formatUtcDateYmd(row.businessDate),
              passengerCount: row.passengerCount,
              totalAmount: decToNumber(row.totalAmount),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return row;
      });

      res.json({ entry: serializeEntry(updated) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.delete(
  "/entries/:id",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);

      await prisma.$transaction(async (tx) => {
        const existing = await tx.financialCharge.findUnique({
          where: { id },
          include: {
            reference: { select: { name: true } },
            medicalType: { select: { name: true } },
          },
        });
        if (!existing) throw new HttpError(404, "Account entry not found");

        await tx.financialCharge.delete({ where: { id } });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "ACCOUNT_ENTRY_DELETED",
            entityType: "financial_charges",
            entityId: id,
            beforeSummary: {
              businessDate: formatUtcDateYmd(existing.businessDate),
              referenceName: existing.reference.name,
              medicalTypeName: existing.medicalType.name,
              passengerCount: existing.passengerCount,
              totalAmount: decToNumber(existing.totalAmount),
            },
            ipAddress: req.ip,
          },
          tx
        );
      });

      res.json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// CASH COLLECTION (Cash-only via Reference)
// ============================================================

accountsRouter.get(
  "/collections",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const where: Prisma.FinancialPaymentWhereInput = {};
      if (typeof req.query.date === "string" && req.query.date.trim()) {
        where.paymentDate = parseYmdToUtcDate(req.query.date.trim());
      }
      if (typeof req.query.referenceId === "string" && req.query.referenceId.trim()) {
        where.referenceId = req.query.referenceId.trim();
      }

      const items = await prisma.financialPayment.findMany({
        where,
        include: {
          reference: { select: { name: true } },
          receivedBy: { select: { fullName: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        take: 300,
      });

      res.json({ collections: items.map(serializeCollection) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.post(
  "/collections",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const input = cashCollectionCreateSchema.parse(req.body);
      const dateYmd = input.paymentDate ?? toDhakaWorkDateYmd(new Date());
      const paymentDate = parseYmdToUtcDate(dateYmd);
      const amountDec = new Prisma.Decimal(input.amount).toDecimalPlaces(2);

      const created = await prisma.$transaction(async (tx) => {
        const ref = await tx.reference.findUnique({ where: { id: input.referenceId } });
        if (!ref) throw new HttpError(404, "Selected reference was not found");

        const row = await tx.financialPayment.create({
          data: {
            id: generateUuidV7(),
            paymentDate,
            referenceId: ref.id,
            amount: amountDec,
            note: input.note ?? null,
            receivedById: req.auth!.id,
          },
          include: {
            reference: { select: { name: true } },
            receivedBy: { select: { fullName: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "CASH_COLLECTION_CREATED",
            entityType: "financial_payments",
            entityId: row.id,
            afterSummary: {
              paymentDate: dateYmd,
              referenceName: ref.name,
              amount: decToNumber(amountDec),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return row;
      });

      res.status(201).json({ collection: serializeCollection(created) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.patch(
  "/collections/:id",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const input = cashCollectionUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.financialPayment.findUnique({ where: { id } });
        if (!existing) throw new HttpError(404, "Cash collection record not found");

        const nextDate = input.paymentDate
          ? parseYmdToUtcDate(input.paymentDate)
          : existing.paymentDate;
        const nextRefId = input.referenceId ?? existing.referenceId;
        const nextAmount =
          input.amount !== undefined
            ? new Prisma.Decimal(input.amount).toDecimalPlaces(2)
            : existing.amount;

        const ref = await tx.reference.findUnique({ where: { id: nextRefId } });
        if (!ref) throw new HttpError(404, "Selected reference was not found");

        const row = await tx.financialPayment.update({
          where: { id },
          data: {
            paymentDate: nextDate,
            referenceId: nextRefId,
            amount: nextAmount,
            note: input.note !== undefined ? input.note : existing.note,
          },
          include: {
            reference: { select: { name: true } },
            receivedBy: { select: { fullName: true } },
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "CASH_COLLECTION_UPDATED",
            entityType: "financial_payments",
            entityId: row.id,
            beforeSummary: {
              paymentDate: formatUtcDateYmd(existing.paymentDate),
              amount: decToNumber(existing.amount),
            },
            afterSummary: {
              paymentDate: formatUtcDateYmd(row.paymentDate),
              amount: decToNumber(row.amount),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return row;
      });

      res.json({ collection: serializeCollection(updated) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.delete(
  "/collections/:id",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);

      await prisma.$transaction(async (tx) => {
        const existing = await tx.financialPayment.findUnique({
          where: { id },
          include: { reference: { select: { name: true } } },
        });
        if (!existing) throw new HttpError(404, "Cash collection record not found");

        await tx.financialPayment.delete({ where: { id } });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "CASH_COLLECTION_DELETED",
            entityType: "financial_payments",
            entityId: id,
            beforeSummary: {
              paymentDate: formatUtcDateYmd(existing.paymentDate),
              referenceName: existing.reference.name,
              amount: decToNumber(existing.amount),
            },
            ipAddress: req.ip,
          },
          tx
        );
      });

      res.json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// EXPENSES (Description + Amount; HR links redirect to /hr)
// ============================================================

accountsRouter.get(
  "/expenses",
  requirePermission(PERMISSIONS.ACCOUNTS_VIEW),
  async (req, res, next) => {
    try {
      const where: Prisma.ExpenseWhereInput = {};
      if (typeof req.query.date === "string" && req.query.date.trim()) {
        where.expenseDate = parseYmdToUtcDate(req.query.date.trim());
      }

      const items = await prisma.expense.findMany({
        where,
        include: { recordedBy: { select: { fullName: true } } },
        orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
        take: 300,
      });

      res.json({ expenses: items.map(serializeExpense) });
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
      const dateYmd = input.expenseDate ?? toDhakaWorkDateYmd(new Date());
      const expenseDate = parseYmdToUtcDate(dateYmd);
      const amountDec = new Prisma.Decimal(input.amount).toDecimalPlaces(2);

      const created = await prisma.$transaction(async (tx) => {
        const row = await tx.expense.create({
          data: {
            id: generateUuidV7(),
            expenseDate,
            description: input.description.trim(),
            amount: amountDec,
            sourceType: "MANUAL",
            recordedById: req.auth!.id,
          },
          include: { recordedBy: { select: { fullName: true } } },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "EXPENSE_CREATED",
            entityType: "expenses",
            entityId: row.id,
            afterSummary: {
              expenseDate: dateYmd,
              description: row.description,
              amount: decToNumber(amountDec),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return row;
      });

      res.status(201).json({ expense: serializeExpense(created) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.patch(
  "/expenses/:id",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const input = expenseUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.expense.findUnique({ where: { id } });
        if (!existing) throw new HttpError(404, "Expense not found");
        if (existing.sourceType !== "MANUAL") {
          throw new HttpError(
            400,
            "This expense came from HR. Please edit it directly on the HR page."
          );
        }

        const nextDate = input.expenseDate
          ? parseYmdToUtcDate(input.expenseDate)
          : existing.expenseDate;
        const nextDesc =
          input.description !== undefined ? input.description.trim() : existing.description;
        const nextAmount =
          input.amount !== undefined
            ? new Prisma.Decimal(input.amount).toDecimalPlaces(2)
            : existing.amount;

        const row = await tx.expense.update({
          where: { id },
          data: {
            expenseDate: nextDate,
            description: nextDesc,
            amount: nextAmount,
          },
          include: { recordedBy: { select: { fullName: true } } },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "EXPENSE_UPDATED",
            entityType: "expenses",
            entityId: row.id,
            beforeSummary: {
              expenseDate: formatUtcDateYmd(existing.expenseDate),
              description: existing.description,
              amount: decToNumber(existing.amount),
            },
            afterSummary: {
              expenseDate: formatUtcDateYmd(row.expenseDate),
              description: row.description,
              amount: decToNumber(row.amount),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return row;
      });

      res.json({ expense: serializeExpense(updated) });
    } catch (err) {
      next(err);
    }
  }
);

accountsRouter.delete(
  "/expenses/:id",
  requirePermission(PERMISSIONS.ACCOUNTS_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);

      await prisma.$transaction(async (tx) => {
        const existing = await tx.expense.findUnique({ where: { id } });
        if (!existing) throw new HttpError(404, "Expense not found");

        if (existing.sourceType === "HR_ADVANCE" && existing.sourceRefId) {
          await deleteSalaryAdvanceTx(tx, existing.sourceRefId);
        } else if (existing.sourceType === "HR_SALARY" && existing.sourceRefId) {
          await deleteSalaryPaymentTx(tx, existing.sourceRefId);
        } else {
          await tx.expense.delete({ where: { id } });
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "EXPENSE_DELETED",
            entityType: "expenses",
            entityId: id,
            beforeSummary: {
              expenseDate: formatUtcDateYmd(existing.expenseDate),
              description: existing.description,
              amount: decToNumber(existing.amount),
              sourceType: existing.sourceType,
            },
            ipAddress: req.ip,
          },
          tx
        );
      });

      res.json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  }
);

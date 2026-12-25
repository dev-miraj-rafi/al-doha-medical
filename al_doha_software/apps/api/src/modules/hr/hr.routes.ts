import { Router } from "express";
import {
  advanceCashReturnSchema,
  attendanceBulkMarkSchema,
  attendanceMarkSchema,
  employeeCreateSchema,
  employeeUpdateSchema,
  generateUuidV7,
  giveSalarySchema,
  payrollCycleCreateSchema,
  payrollItemUpdateSchema,
  payrollPaymentCreateSchema,
  PERMISSIONS,
  salaryAdvanceCreateSchema,
  salaryAdvanceUpdateSchema,
  salaryStructureCreateSchema,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";
import {
  ATTENDANCE_KEEP_MONTHS,
  buildEmployeeAttendanceCalendar,
  computeAttendanceStats,
  computeMonthDateBounds,
  decToNumber,
  deleteSalaryAdvanceTx,
  deleteSalaryPaymentTx,
  extractPlannedDeductions,
  formatUtcDateYmd,
  listCompletedMonths,
  nextEmployeeCode,
  parseYmdToUtcDate,
  purgeOldAttendanceRecords,
  resolveActiveSalaryStructure,
  syncDraftPayrollItem,
  toDhakaWorkDateYmd,
} from "./hr.service.js";

export const hrRouter = Router();

hrRouter.use(requireAuth, requireCsrf);

let lastAutoAttendancePurgeYmd: string | null = null;
async function maybeAutoPurgeOldAttendance(todayDhaka: string): Promise<void> {
  if (process.env.NODE_ENV === "test") return;
  if (lastAutoAttendancePurgeYmd === todayDhaka) return;
  lastAutoAttendancePurgeYmd = todayDhaka;
  try {
    await purgeOldAttendanceRecords(prisma, todayDhaka, ATTENDANCE_KEEP_MONTHS);
  } catch {
    // Allow retry on next request if purge fails transiently
    lastAutoAttendancePurgeYmd = null;
  }
}

// ============================================================
// EMPLOYEES & EFFECTIVE-DATED SALARY STRUCTURES
// ============================================================

hrRouter.get(
  "/employees",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const status =
        typeof req.query.status === "string" && req.query.status.trim()
          ? req.query.status.trim()
          : undefined;
      const search =
        typeof req.query.search === "string" && req.query.search.trim()
          ? req.query.search.trim()
          : undefined;

      const where: Prisma.EmployeeWhereInput = {};
      if (status) {
        if (!["ACTIVE", "INACTIVE", "TERMINATED"].includes(status)) {
          throw new HttpError(400, "Invalid employment status filter");
        }
        where.employmentStatus = status as "ACTIVE" | "INACTIVE" | "TERMINATED";
      }
      if (search) {
        where.OR = [
          { fullName: { contains: search, mode: "insensitive" } },
          { employeeCode: { contains: search, mode: "insensitive" } },
          { designation: { contains: search, mode: "insensitive" } },
          { zkDeviceUserId: { contains: search, mode: "insensitive" } },
        ];
      }

      const todayUtc = parseYmdToUtcDate(formatUtcDateYmd(new Date()));
      const employees = await prisma.employee.findMany({
        where,
        include: {
          salaryStructures: {
            where: { effectiveFrom: { lte: todayUtc } },
            orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
            take: 1,
          },
          salaryAdvances: {
            where: { status: { in: ["OPEN", "PARTIALLY_SETTLED"] } },
            select: { remainingBalance: true },
          },
        },
        orderBy: [{ employmentStatus: "asc" }, { employeeCode: "asc" }],
      });

      res.json({
        employees: employees.map((emp) => {
          const activeSalary = emp.salaryStructures[0] ?? null;
          const openAdvanceTotal = emp.salaryAdvances.reduce(
            (s, a) => s.plus(a.remainingBalance),
            new Prisma.Decimal(0)
          );
          return {
            id: emp.id,
            employeeCode: emp.employeeCode,
            fullName: emp.fullName,
            phone: emp.phone,
            address: emp.address,
            designation: emp.designation,
            joiningDate: formatUtcDateYmd(emp.joiningDate),
            employmentStatus: emp.employmentStatus,
            zkDeviceUserId: emp.zkDeviceUserId,
            activeSalary: activeSalary
              ? {
                  id: activeSalary.id,
                  baseSalary: decToNumber(activeSalary.baseSalary),
                  allowancesTotal: decToNumber(activeSalary.allowancesTotal),
                  allowances: activeSalary.allowancesJson,
                  effectiveFrom: formatUtcDateYmd(activeSalary.effectiveFrom),
                }
              : null,
            openAdvanceBalance: decToNumber(openAdvanceTotal),
            createdAt: emp.createdAt.toISOString(),
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get(
  "/cards",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (_req, res, next) => {
    try {
      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const todayDate = parseYmdToUtcDate(todayDhaka);

      void maybeAutoPurgeOldAttendance(todayDhaka);

      const employees = await prisma.employee.findMany({
        where: { employmentStatus: "ACTIVE" },
        include: {
          salaryStructures: {
            where: { effectiveFrom: { lte: todayDate } },
            orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
            take: 1,
          },
          salaryAdvances: {
            where: { status: { in: ["OPEN", "PARTIALLY_SETTLED"] } },
            select: { remainingBalance: true },
          },
          attendanceDaily: {
            where: { workDate: todayDate },
            take: 1,
          },
        },
        orderBy: [{ employeeCode: "asc" }],
      });

      let monthlyTotalSalary = new Prisma.Decimal(0);
      let presentTodayCount = 0;

      const cards = employees.map((emp) => {
        const activeSalary = emp.salaryStructures[0] ?? null;
        const salaryDec = activeSalary ? new Prisma.Decimal(activeSalary.baseSalary) : new Prisma.Decimal(0);
        monthlyTotalSalary = monthlyTotalSalary.plus(salaryDec);

        const todayStatus = emp.attendanceDaily[0]?.status ?? "ABSENT";
        if (todayStatus === "PRESENT") presentTodayCount += 1;

        const openAdvanceTotal = emp.salaryAdvances.reduce(
          (s, a) => s.plus(a.remainingBalance),
          new Prisma.Decimal(0)
        );

        return {
          id: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          designation: emp.designation,
          joiningDate: formatUtcDateYmd(emp.joiningDate),
          phone: emp.phone,
          employmentStatus: emp.employmentStatus,
          zkDeviceUserId: emp.zkDeviceUserId,
          salary: decToNumber(salaryDec),
          todayStatus,
          openAdvanceBalance: decToNumber(openAdvanceTotal),
        };
      });

      res.json({
        todayDhaka,
        currentMonth: todayDhaka.slice(0, 7),
        monthlyTotalSalary: decToNumber(monthlyTotalSalary),
        activeCount: cards.length,
        presentTodayCount,
        cards,
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get(
  "/employees/:id/detail",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const todayDate = parseYmdToUtcDate(todayDhaka);

      const emp = await prisma.employee.findUnique({
        where: { id: empId },
        include: {
          salaryStructures: {
            where: { effectiveFrom: { lte: todayDate } },
            orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
            take: 1,
          },
          salaryAdvances: {
            include: { repayments: { select: { id: true } } },
            orderBy: [{ advanceDate: "desc" }, { createdAt: "desc" }],
          },
          attendanceDaily: {
            where: { workDate: todayDate },
            take: 1,
          },
          payrollItems: {
            include: {
              cycle: true,
              payments: { orderBy: { createdAt: "desc" } },
            },
          },
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found");

      const joiningDateYmd = formatUtcDateYmd(emp.joiningDate);
      const attendance = await computeAttendanceStats(prisma, emp.id, joiningDateYmd, todayDhaka);
      const completedMonths = listCompletedMonths(joiningDateYmd, todayDhaka, 12);

      const currentSalaryDec = emp.salaryStructures[0]
        ? new Prisma.Decimal(emp.salaryStructures[0].baseSalary)
        : new Prisma.Decimal(0);

      const openAdvanceTotal = emp.salaryAdvances
        .filter((a) => a.status !== "SETTLED")
        .reduce((s, a) => s.plus(a.remainingBalance), new Prisma.Decimal(0));

      const itemByPeriod = new Map(
        emp.payrollItems.map((it) => [
          `${it.cycle.year}-${String(it.cycle.month).padStart(2, "0")}`,
          it,
        ])
      );

      const salaryMonths = await Promise.all(
        completedMonths.map(async (m) => {
          const key = `${m.year}-${String(m.month).padStart(2, "0")}`;
          const existingItem = itemByPeriod.get(key);
          if (existingItem && existingItem.payments.length > 0) {
            const latestPay = existingItem.payments[0]!;
            return {
              year: m.year,
              month: m.month,
              label: m.label,
              paid: true,
              paymentId: latestPay.id,
              paidDate: formatUtcDateYmd(latestPay.paymentDate),
              baseSalary: decToNumber(existingItem.baseSalarySnap),
              advanceDeducted: decToNumber(existingItem.advanceDeduction),
              netPaid: decToNumber(existingItem.paidAmount),
            };
          }
          const { endDate } = computeMonthDateBounds(m.year, m.month);
          const struct = await resolveActiveSalaryStructure(prisma, emp.id, endDate);
          const salDec = struct ? new Prisma.Decimal(struct.baseSalary) : currentSalaryDec;
          const estDeduction = openAdvanceTotal.gt(salDec) ? salDec : openAdvanceTotal;
          return {
            year: m.year,
            month: m.month,
            label: m.label,
            paid: false,
            paymentId: null,
            paidDate: null,
            baseSalary: decToNumber(salDec),
            advanceDeducted: decToNumber(estDeduction),
            netPayable: decToNumber(salDec.minus(estDeduction)),
          };
        })
      );

      res.json({
        employee: {
          id: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          designation: emp.designation,
          phone: emp.phone,
          joiningDate: joiningDateYmd,
          employmentStatus: emp.employmentStatus,
          zkDeviceUserId: emp.zkDeviceUserId,
        },
        todayDhaka,
        currentMonth: todayDhaka.slice(0, 7),
        todayStatus: emp.attendanceDaily[0]?.status ?? "ABSENT",
        salary: decToNumber(currentSalaryDec),
        attendance,
        openAdvanceBalance: decToNumber(openAdvanceTotal),
        advances: emp.salaryAdvances.map((a) => ({
          id: a.id,
          advanceDate: formatUtcDateYmd(a.advanceDate),
          principalAmount: decToNumber(a.principalAmount),
          remainingBalance: decToNumber(a.remainingBalance),
          status: a.status,
          notes: a.notes,
          hasRepayments: a.repayments.length > 0,
        })),
        runningSalaryMonth: salaryMonths[0] ?? null,
        salaryMonths,
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get(
  "/employees/:id/attendance-calendar",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const rawMonths = typeof req.query.months === "string" ? Number(req.query.months) : ATTENDANCE_KEEP_MONTHS;
      const months = Number.isFinite(rawMonths)
        ? Math.max(1, Math.min(ATTENDANCE_KEEP_MONTHS, Math.floor(rawMonths)))
        : ATTENDANCE_KEEP_MONTHS;

      const emp = await prisma.employee.findUnique({
        where: { id: empId },
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          designation: true,
          joiningDate: true,
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found");

      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const joiningDateYmd = formatUtcDateYmd(emp.joiningDate);
      const calendar = await buildEmployeeAttendanceCalendar(
        prisma,
        emp.id,
        joiningDateYmd,
        todayDhaka,
        months
      );

      res.json({
        employee: {
          id: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          designation: emp.designation,
          joiningDate: joiningDateYmd,
        },
        ...calendar,
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/attendance/purge-old",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const rawRef =
        req.body && typeof req.body === "object" && "referenceDate" in req.body
          ? String((req.body as { referenceDate?: unknown }).referenceDate ?? "").trim()
          : "";
      if (rawRef && !/^\d{4}-\d{2}-\d{2}$/.test(rawRef)) {
        throw new HttpError(400, "referenceDate must be YYYY-MM-DD");
      }
      const refYmd = rawRef || toDhakaWorkDateYmd(new Date());

      const result = await prisma.$transaction(async (tx) => {
        const purged = await purgeOldAttendanceRecords(tx, refYmd, ATTENDANCE_KEEP_MONTHS);
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ATTENDANCE_RETENTION_PURGED",
            entityType: "attendance_daily",
            entityId: purged.cutoffMonthYmd,
            afterSummary: purged,
            ipAddress: req.ip,
          },
          tx
        );
        return purged;
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/employees",
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const input = employeeCreateSchema.parse(req.body);
      const joiningDate = parseYmdToUtcDate(input.joiningDate);

      const created = await prisma.$transaction(async (tx) => {
        if (input.zkDeviceUserId) {
          const existingZk = await tx.employee.findFirst({
            where: { zkDeviceUserId: input.zkDeviceUserId },
            select: { id: true, fullName: true },
          });
          if (existingZk) {
            throw new HttpError(
              409,
              `ZKTeco Device User ID "${input.zkDeviceUserId}" is already mapped to ${existingZk.fullName}`,
              "DUPLICATE_ZK_USER_ID"
            );
          }
        }

        const employeeCode = input.employeeCode?.trim() || (await nextEmployeeCode(tx));
        const existingCode = await tx.employee.findUnique({
          where: { employeeCode },
          select: { id: true },
        });
        if (existingCode) {
          throw new HttpError(
            409,
            `Employee code "${employeeCode}" already exists`,
            "DUPLICATE_EMPLOYEE_CODE"
          );
        }

        const emp = await tx.employee.create({
          data: {
            id: generateUuidV7(),
            employeeCode,
            fullName: input.fullName,
            phone: input.phone ?? null,
            address: input.address ?? null,
            designation: input.designation,
            joiningDate,
            employmentStatus: input.employmentStatus,
            zkDeviceUserId: input.zkDeviceUserId ?? null,
          },
        });

        if (input.baseSalary !== undefined) {
          await tx.salaryStructure.create({
            data: {
              id: generateUuidV7(),
              employeeId: emp.id,
              baseSalary: new Prisma.Decimal(input.baseSalary),
              allowancesJson: [],
              allowancesTotal: new Prisma.Decimal(0),
              effectiveFrom: joiningDate,
              createdById: req.auth!.id,
            },
          });
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_EMPLOYEE_CREATED",
            entityType: "employees",
            entityId: emp.id,
            afterSummary: {
              employeeCode: emp.employeeCode,
              fullName: emp.fullName,
              designation: emp.designation,
              zkDeviceUserId: emp.zkDeviceUserId,
              baseSalary: input.baseSalary ?? null,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return emp;
      });

      res.status(201).json({
        employee: {
          id: created.id,
          employeeCode: created.employeeCode,
          fullName: created.fullName,
          phone: created.phone,
          address: created.address,
          designation: created.designation,
          joiningDate: formatUtcDateYmd(created.joiningDate),
          employmentStatus: created.employmentStatus,
          zkDeviceUserId: created.zkDeviceUserId,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.patch(
  "/employees/:id",
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const input = employeeUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.employee.findUnique({ where: { id: empId } });
        if (!existing) throw new HttpError(404, "Employee not found");

        if (input.zkDeviceUserId) {
          const dupZk = await tx.employee.findFirst({
            where: {
              zkDeviceUserId: input.zkDeviceUserId,
              NOT: { id: empId },
            },
            select: { id: true, fullName: true },
          });
          if (dupZk) {
            throw new HttpError(
              409,
              `ZKTeco Device User ID "${input.zkDeviceUserId}" is already mapped to ${dupZk.fullName}`,
              "DUPLICATE_ZK_USER_ID"
            );
          }
        }

        const saved = await tx.employee.update({
          where: { id: empId },
          data: {
            fullName: input.fullName ?? existing.fullName,
            phone: input.phone !== undefined ? input.phone : existing.phone,
            address: input.address !== undefined ? input.address : existing.address,
            designation: input.designation ?? existing.designation,
            joiningDate: input.joiningDate
              ? parseYmdToUtcDate(input.joiningDate)
              : existing.joiningDate,
            employmentStatus: input.employmentStatus ?? existing.employmentStatus,
            zkDeviceUserId:
              input.zkDeviceUserId !== undefined ? input.zkDeviceUserId : existing.zkDeviceUserId,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_EMPLOYEE_UPDATED",
            entityType: "employees",
            entityId: saved.id,
            beforeSummary: {
              fullName: existing.fullName,
              designation: existing.designation,
              employmentStatus: existing.employmentStatus,
              zkDeviceUserId: existing.zkDeviceUserId,
            },
            afterSummary: {
              fullName: saved.fullName,
              designation: saved.designation,
              employmentStatus: saved.employmentStatus,
              zkDeviceUserId: saved.zkDeviceUserId,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return saved;
      });

      res.json({
        employee: {
          id: updated.id,
          employeeCode: updated.employeeCode,
          fullName: updated.fullName,
          phone: updated.phone,
          address: updated.address,
          designation: updated.designation,
          joiningDate: formatUtcDateYmd(updated.joiningDate),
          employmentStatus: updated.employmentStatus,
          zkDeviceUserId: updated.zkDeviceUserId,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.delete(
  "/employees/:id",
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const result = await prisma.$transaction(async (tx) => {
        const emp = await tx.employee.findUnique({
          where: { id: empId },
          include: {
            _count: { select: { payrollItems: true, salaryAdvances: true } },
          },
        });
        if (!emp) throw new HttpError(404, "Employee not found");

        if (emp._count.payrollItems > 0 || emp._count.salaryAdvances > 0) {
          await tx.employee.update({
            where: { id: empId },
            data: { employmentStatus: "TERMINATED" },
          });
          await recordAudit(
            {
              actorUserId: req.auth!.id,
              actorRole: req.auth!.roleCode,
              eventType: "HR_EMPLOYEE_DEACTIVATED",
              entityType: "employees",
              entityId: empId,
              beforeSummary: { employmentStatus: emp.employmentStatus, fullName: emp.fullName },
              afterSummary: { employmentStatus: "TERMINATED" },
              ipAddress: req.ip,
            },
            tx
          );
          return { removed: "DEACTIVATED" as const };
        }

        await tx.employee.delete({ where: { id: empId } });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_EMPLOYEE_DELETED",
            entityType: "employees",
            entityId: empId,
            beforeSummary: { fullName: emp.fullName, employeeCode: emp.employeeCode },
            ipAddress: req.ip,
          },
          tx
        );
        return { removed: "DELETED" as const };
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/employees/:id/give-salary",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const input = giveSalarySchema.parse(req.body);
      const todayDhaka = toDhakaWorkDateYmd(new Date());
      const curY = Number(todayDhaka.slice(0, 4));
      const curM = Number(todayDhaka.slice(5, 7));

      if (input.year * 12 + input.month >= curY * 12 + curM) {
        throw new HttpError(
          400,
          "Salary can only be given after the month is completed."
        );
      }

      const paymentDateYmd = input.paymentDate ?? todayDhaka;
      const paymentDate = parseYmdToUtcDate(paymentDateYmd);
      const periodLabel = `${input.year}-${String(input.month).padStart(2, "0")}`;

      const result = await prisma.$transaction(async (tx) => {
        const emp = await tx.employee.findUnique({ where: { id: empId } });
        if (!emp) throw new HttpError(404, "Employee not found");

        const { endDate } = computeMonthDateBounds(input.year, input.month);
        const salaryStruct = await resolveActiveSalaryStructure(tx, emp.id, endDate);
        const baseDec = salaryStruct
          ? new Prisma.Decimal(salaryStruct.baseSalary)
          : new Prisma.Decimal(0);
        if (baseDec.lte(0)) {
          throw new HttpError(400, "No monthly salary is configured for this employee.");
        }

        let cycle = await tx.payrollCycle.findUnique({
          where: { year_month: { year: input.year, month: input.month } },
        });
        if (!cycle) {
          cycle = await tx.payrollCycle.create({
            data: {
              id: generateUuidV7(),
              year: input.year,
              month: input.month,
              status: "APPROVED",
              approvedById: req.auth!.id,
              approvedAt: new Date(),
            },
          });
        }

        const existingItem = await tx.payrollItem.findUnique({
          where: { cycleId_employeeId: { cycleId: cycle.id, employeeId: emp.id } },
          include: { payments: true },
        });
        if (existingItem && existingItem.payments.length > 0) {
          throw new HttpError(409, `Salary for ${periodLabel} is already paid.`);
        }

        // FIFO deduct open advances up to baseSalary
        const openAdvances = await tx.salaryAdvance.findMany({
          where: {
            employeeId: emp.id,
            status: { in: ["OPEN", "PARTIALLY_SETTLED"] },
          },
          orderBy: [{ advanceDate: "asc" }, { createdAt: "asc" }],
        });

        let remainingCapacity = baseDec;
        const deductions: Array<{ advanceId: string; amount: Prisma.Decimal; prevRem: Prisma.Decimal; principal: Prisma.Decimal }> = [];
        for (const adv of openAdvances) {
          if (remainingCapacity.lte(0)) break;
          const take = adv.remainingBalance.gt(remainingCapacity)
            ? remainingCapacity
            : adv.remainingBalance;
          if (take.gt(0)) {
            deductions.push({
              advanceId: adv.id,
              amount: take,
              prevRem: adv.remainingBalance,
              principal: adv.principalAmount,
            });
            remainingCapacity = remainingCapacity.minus(take);
          }
        }

        const totalDeducted = deductions.reduce(
          (s, d) => s.plus(d.amount),
          new Prisma.Decimal(0)
        );
        const netPay = baseDec.minus(totalDeducted);

        const item = existingItem
          ? await tx.payrollItem.update({
              where: { id: existingItem.id },
              data: {
                baseSalarySnap: baseDec,
                allowancesSnap: new Prisma.Decimal(0),
                attendanceAdjustment: new Prisma.Decimal(0),
                advanceDeduction: totalDeducted,
                otherDeductions: new Prisma.Decimal(0),
                netPay,
                paidAmount: netPay,
                remainingPayable: new Prisma.Decimal(0),
              },
            })
          : await tx.payrollItem.create({
              data: {
                id: generateUuidV7(),
                cycleId: cycle.id,
                employeeId: emp.id,
                baseSalarySnap: baseDec,
                allowancesSnap: new Prisma.Decimal(0),
                attendanceAdjustment: new Prisma.Decimal(0),
                advanceDeduction: totalDeducted,
                otherDeductions: new Prisma.Decimal(0),
                netPay,
                paidAmount: netPay,
                remainingPayable: new Prisma.Decimal(0),
                snapshotJson: { source: "SIMPLE_GIVE_SALARY", period: periodLabel },
              },
            });

        for (const d of deductions) {
          await tx.advanceRepayment.create({
            data: {
              id: generateUuidV7(),
              advanceId: d.advanceId,
              payrollItemId: item.id,
              repaymentDate: paymentDate,
              amount: d.amount,
              method: "PAYROLL_DEDUCTION",
              notes: `Deducted from ${periodLabel} salary`,
              recordedById: req.auth!.id,
            },
          });
          const nextRem = d.prevRem.minus(d.amount);
          await tx.salaryAdvance.update({
            where: { id: d.advanceId },
            data: {
              remainingBalance: nextRem,
              status: nextRem.eq(0) ? "SETTLED" : "PARTIALLY_SETTLED",
            },
          });
        }

        const payment = await tx.payrollPayment.create({
          data: {
            id: generateUuidV7(),
            payrollItemId: item.id,
            paymentDate,
            amount: netPay,
            notes: `Salary paid for ${periodLabel}`,
            recordedById: req.auth!.id,
          },
        });

        // Two-way sync: auto-add actual cash paid to Accounts Expenses
        if (netPay.gt(0)) {
          await tx.expense.create({
            data: {
              id: generateUuidV7(),
              expenseDate: paymentDate,
              description: `Salary (${periodLabel}) - ${emp.fullName}`,
              amount: netPay,
              sourceType: "HR_SALARY",
              sourceRefId: payment.id,
              recordedById: req.auth!.id,
            },
          });
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_SALARY_PAID",
            entityType: "payroll_payments",
            entityId: payment.id,
            afterSummary: {
              employeeName: emp.fullName,
              period: periodLabel,
              baseSalary: decToNumber(baseDec),
              advanceDeducted: decToNumber(totalDeducted),
              netPaid: decToNumber(netPay),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return { payment, baseDec, totalDeducted, netPay };
      });

      res.status(201).json({
        paymentId: result.payment.id,
        period: periodLabel,
        baseSalary: decToNumber(result.baseDec),
        advanceDeducted: decToNumber(result.totalDeducted),
        netPaid: decToNumber(result.netPay),
        paymentDate: paymentDateYmd,
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.delete(
  "/salary-payments/:paymentId",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const paymentId = String(req.params.paymentId);
      const info = await prisma.$transaction(async (tx) => {
        const resInfo = await deleteSalaryPaymentTx(tx, paymentId);
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_SALARY_PAYMENT_DELETED",
            entityType: "payroll_payments",
            entityId: paymentId,
            beforeSummary: resInfo,
            ipAddress: req.ip,
          },
          tx
        );
        return resInfo;
      });
      res.json({ deleted: true, ...info });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get(
  "/employees/:id/salary-structures",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const emp = await prisma.employee.findUnique({ where: { id: empId } });
      if (!emp) throw new HttpError(404, "Employee not found");

      const structures = await prisma.salaryStructure.findMany({
        where: { employeeId: empId },
        include: { createdBy: { select: { fullName: true } } },
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
      });

      res.json({
        structures: structures.map((s) => ({
          id: s.id,
          employeeId: s.employeeId,
          baseSalary: decToNumber(s.baseSalary),
          allowances: s.allowancesJson,
          allowancesTotal: decToNumber(s.allowancesTotal),
          effectiveFrom: formatUtcDateYmd(s.effectiveFrom),
          effectiveTo: s.effectiveTo ? formatUtcDateYmd(s.effectiveTo) : null,
          createdByName: s.createdBy?.fullName ?? null,
          createdAt: s.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Super Admin configures Salary Structures (Permission Matrix line 31)
hrRouter.post(
  "/employees/:id/salary-structures",
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const empId = String(req.params.id);
      const input = salaryStructureCreateSchema.parse(req.body);
      const effectiveFrom = parseYmdToUtcDate(input.effectiveFrom);

      const baseDec = new Prisma.Decimal(input.baseSalary);
      const allowancesTotalDec = input.allowances.reduce(
        (s, a) => s.plus(new Prisma.Decimal(a.amount)),
        new Prisma.Decimal(0)
      );

      const created = await prisma.$transaction(async (tx) => {
        const emp = await tx.employee.findUnique({ where: { id: empId } });
        if (!emp) throw new HttpError(404, "Employee not found");

        // Close previous open-ended structure that started earlier than new effectiveFrom
        const prior = await tx.salaryStructure.findFirst({
          where: {
            employeeId: empId,
            effectiveTo: null,
            effectiveFrom: { lt: effectiveFrom },
          },
          orderBy: { effectiveFrom: "desc" },
        });
        if (prior) {
          const dayBefore = new Date(effectiveFrom.getTime() - 24 * 60 * 60 * 1000);
          await tx.salaryStructure.update({
            where: { id: prior.id },
            data: { effectiveTo: dayBefore },
          });
        }

        const ss = await tx.salaryStructure.create({
          data: {
            id: generateUuidV7(),
            employeeId: empId,
            baseSalary: baseDec,
            allowancesJson: input.allowances as unknown as Prisma.InputJsonValue,
            allowancesTotal: allowancesTotalDec,
            effectiveFrom,
            createdById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_SALARY_STRUCTURE_CREATED",
            entityType: "salary_structures",
            entityId: ss.id,
            afterSummary: {
              employeeId: empId,
              employeeCode: emp.employeeCode,
              baseSalary: decToNumber(baseDec),
              allowancesTotal: decToNumber(allowancesTotalDec),
              effectiveFrom: input.effectiveFrom,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return ss;
      });

      res.status(201).json({
        structure: {
          id: created.id,
          employeeId: created.employeeId,
          baseSalary: decToNumber(created.baseSalary),
          allowances: created.allowancesJson,
          allowancesTotal: decToNumber(created.allowancesTotal),
          effectiveFrom: formatUtcDateYmd(created.effectiveFrom),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// SALARY ADVANCES & REPAYMENTS
// ============================================================

hrRouter.get(
  "/advances",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const employeeId =
        typeof req.query.employeeId === "string" && req.query.employeeId.trim()
          ? req.query.employeeId.trim()
          : undefined;
      const status =
        typeof req.query.status === "string" && req.query.status.trim()
          ? req.query.status.trim()
          : undefined;

      const where: Prisma.SalaryAdvanceWhereInput = {};
      if (employeeId) where.employeeId = employeeId;
      if (status) {
        if (!["OPEN", "PARTIALLY_SETTLED", "SETTLED"].includes(status)) {
          throw new HttpError(400, "Invalid advance status filter");
        }
        where.status = status as "OPEN" | "PARTIALLY_SETTLED" | "SETTLED";
      }

      const advances = await prisma.salaryAdvance.findMany({
        where,
        include: {
          employee: { select: { employeeCode: true, fullName: true, designation: true } },
          approvedBy: { select: { fullName: true } },
          repayments: {
            include: {
              recordedBy: { select: { fullName: true } },
              payrollItem: {
                select: { cycle: { select: { year: true, month: true } } },
              },
            },
            orderBy: { repaymentDate: "desc" },
          },
        },
        orderBy: [{ advanceDate: "desc" }, { createdAt: "desc" }],
      });

      res.json({
        advances: advances.map((adv) => ({
          id: adv.id,
          employeeId: adv.employeeId,
          employeeCode: adv.employee.employeeCode,
          employeeName: adv.employee.fullName,
          designation: adv.employee.designation,
          advanceDate: formatUtcDateYmd(adv.advanceDate),
          principalAmount: decToNumber(adv.principalAmount),
          remainingBalance: decToNumber(adv.remainingBalance),
          status: adv.status,
          notes: adv.notes,
          approvedByName: adv.approvedBy?.fullName ?? null,
          repayments: adv.repayments.map((rep) => ({
            id: rep.id,
            repaymentDate: formatUtcDateYmd(rep.repaymentDate),
            amount: decToNumber(rep.amount),
            method: rep.method,
            notes: rep.notes,
            payrollPeriod: rep.payrollItem
              ? `${rep.payrollItem.cycle.year}-${String(rep.payrollItem.cycle.month).padStart(2, "0")}`
              : null,
            recordedByName: rep.recordedBy?.fullName ?? null,
          })),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/advances",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const input = salaryAdvanceCreateSchema.parse(req.body);
      const dateYmd = input.advanceDate ?? toDhakaWorkDateYmd(new Date());
      const advanceDate = parseYmdToUtcDate(dateYmd);
      const amountDec = new Prisma.Decimal(input.principalAmount).toDecimalPlaces(2);

      const created = await prisma.$transaction(async (tx) => {
        const emp = await tx.employee.findUnique({ where: { id: input.employeeId } });
        if (!emp) throw new HttpError(404, "Employee not found");

        const adv = await tx.salaryAdvance.create({
          data: {
            id: generateUuidV7(),
            employeeId: emp.id,
            advanceDate,
            principalAmount: amountDec,
            remainingBalance: amountDec,
            status: "OPEN",
            notes: input.notes ?? null,
            approvedById: req.auth!.id,
          },
        });

        // Two-way sync: auto-create Accounts Expense
        await tx.expense.create({
          data: {
            id: generateUuidV7(),
            expenseDate: advanceDate,
            description: `Salary Advance - ${emp.fullName}`,
            amount: amountDec,
            sourceType: "HR_ADVANCE",
            sourceRefId: adv.id,
            recordedById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ADVANCE_CREATED",
            entityType: "salary_advances",
            entityId: adv.id,
            afterSummary: {
              employeeCode: emp.employeeCode,
              employeeName: emp.fullName,
              advanceDate: dateYmd,
              principalAmount: decToNumber(amountDec),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return adv;
      });

      res.status(201).json({
        advance: {
          id: created.id,
          employeeId: created.employeeId,
          advanceDate: formatUtcDateYmd(created.advanceDate),
          principalAmount: decToNumber(created.principalAmount),
          remainingBalance: decToNumber(created.remainingBalance),
          status: created.status,
          notes: created.notes,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.patch(
  "/advances/:id",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const advanceId = String(req.params.id);
      const input = salaryAdvanceUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.salaryAdvance.findUnique({
          where: { id: advanceId },
          include: {
            employee: { select: { fullName: true } },
            repayments: { select: { amount: true } },
          },
        });
        if (!existing) throw new HttpError(404, "Salary advance not found");

        const repaidDec = existing.repayments.reduce(
          (s, r) => s.plus(r.amount),
          new Prisma.Decimal(0)
        );
        const nextPrincipal =
          input.principalAmount !== undefined
            ? new Prisma.Decimal(input.principalAmount).toDecimalPlaces(2)
            : existing.principalAmount;
        if (nextPrincipal.lt(repaidDec)) {
          throw new HttpError(
            400,
            `Advance amount cannot be less than already repaid (${decToNumber(repaidDec)})`
          );
        }

        const nextDate = input.advanceDate
          ? parseYmdToUtcDate(input.advanceDate)
          : existing.advanceDate;
        const nextRem = nextPrincipal.minus(repaidDec);
        const nextStatus = nextRem.eq(0)
          ? "SETTLED"
          : repaidDec.gt(0)
            ? "PARTIALLY_SETTLED"
            : "OPEN";

        const saved = await tx.salaryAdvance.update({
          where: { id: advanceId },
          data: {
            advanceDate: nextDate,
            principalAmount: nextPrincipal,
            remainingBalance: nextRem,
            status: nextStatus,
            notes: input.notes !== undefined ? input.notes : existing.notes,
          },
        });

        // Two-way sync: update linked Accounts Expense
        await tx.expense.updateMany({
          where: { sourceType: "HR_ADVANCE", sourceRefId: advanceId },
          data: {
            expenseDate: nextDate,
            amount: nextPrincipal,
            description: `Salary Advance - ${existing.employee.fullName}`,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ADVANCE_UPDATED",
            entityType: "salary_advances",
            entityId: advanceId,
            beforeSummary: {
              advanceDate: formatUtcDateYmd(existing.advanceDate),
              principalAmount: decToNumber(existing.principalAmount),
            },
            afterSummary: {
              advanceDate: formatUtcDateYmd(saved.advanceDate),
              principalAmount: decToNumber(saved.principalAmount),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return saved;
      });

      res.json({
        advance: {
          id: updated.id,
          employeeId: updated.employeeId,
          advanceDate: formatUtcDateYmd(updated.advanceDate),
          principalAmount: decToNumber(updated.principalAmount),
          remainingBalance: decToNumber(updated.remainingBalance),
          status: updated.status,
          notes: updated.notes,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.delete(
  "/advances/:id",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const advanceId = String(req.params.id);
      const info = await prisma.$transaction(async (tx) => {
        const deleted = await deleteSalaryAdvanceTx(tx, advanceId);
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ADVANCE_DELETED",
            entityType: "salary_advances",
            entityId: advanceId,
            beforeSummary: deleted,
            ipAddress: req.ip,
          },
          tx
        );
        return deleted;
      });
      res.json({ deleted: true, ...info });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/advances/:id/cash-return",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const advanceId = String(req.params.id);
      const input = advanceCashReturnSchema.parse(req.body);
      const repaymentDate = parseYmdToUtcDate(input.repaymentDate);
      const returnDec = new Prisma.Decimal(input.amount);

      const result = await prisma.$transaction(async (tx) => {
        const adv = await tx.salaryAdvance.findUnique({ where: { id: advanceId } });
        if (!adv) throw new HttpError(404, "Salary advance not found");
        if (adv.status === "SETTLED" || adv.remainingBalance.lte(0)) {
          throw new HttpError(409, "Salary advance is already fully settled", "ADVANCE_SETTLED");
        }
        if (returnDec.gt(adv.remainingBalance)) {
          throw new HttpError(
            400,
            `Cash return (${decToNumber(returnDec)}) exceeds remaining balance (${decToNumber(adv.remainingBalance)})`
          );
        }

        const newRemaining = adv.remainingBalance.minus(returnDec);
        const newStatus = newRemaining.lte(0) ? "SETTLED" : "PARTIALLY_SETTLED";

        const updatedAdv = await tx.salaryAdvance.update({
          where: { id: adv.id },
          data: {
            remainingBalance: newRemaining,
            status: newStatus,
          },
        });

        const repayment = await tx.advanceRepayment.create({
          data: {
            id: generateUuidV7(),
            advanceId: adv.id,
            repaymentDate,
            amount: returnDec,
            method: "CASH_RETURN",
            notes: input.notes ?? null,
            recordedById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ADVANCE_CASH_RETURNED",
            entityType: "salary_advances",
            entityId: adv.id,
            beforeSummary: {
              remainingBalance: decToNumber(adv.remainingBalance),
              status: adv.status,
            },
            afterSummary: {
              remainingBalance: decToNumber(newRemaining),
              status: newStatus,
              returnedAmount: decToNumber(returnDec),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return { advance: updatedAdv, repayment };
      });

      res.status(201).json({
        advance: {
          id: result.advance.id,
          remainingBalance: decToNumber(result.advance.remainingBalance),
          status: result.advance.status,
        },
        repayment: {
          id: result.repayment.id,
          repaymentDate: formatUtcDateYmd(result.repayment.repaymentDate),
          amount: decToNumber(result.repayment.amount),
          method: result.repayment.method,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// ATTENDANCE (PRESENT / ABSENT ONLY + AUDITED CORRECTIONS)
// ============================================================

hrRouter.get(
  "/attendance/monthly",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const year = Number(req.query.year) || new Date().getUTCFullYear();
      const month = Number(req.query.month) || new Date().getUTCMonth() + 1;
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        throw new HttpError(400, "Valid year and month (1-12) are required");
      }

      const { startDate, endDate, totalCalendarDays } = computeMonthDateBounds(year, month);

      const [employees, records, corrections] = await Promise.all([
        prisma.employee.findMany({
          orderBy: [{ employmentStatus: "asc" }, { employeeCode: "asc" }],
        }),
        prisma.attendanceDaily.findMany({
          where: { workDate: { gte: startDate, lte: endDate } },
        }),
        prisma.attendanceCorrection.findMany({
          where: {
            attendanceDaily: { workDate: { gte: startDate, lte: endDate } },
          },
          include: {
            correctedBy: { select: { fullName: true } },
            attendanceDaily: {
              select: {
                workDate: true,
                employee: { select: { employeeCode: true, fullName: true } },
              },
            },
          },
          orderBy: { correctedAt: "desc" },
          take: 100,
        }),
      ]);

      const byEmp = new Map<
        string,
        Record<string, { id: string; status: "PRESENT" | "ABSENT"; isManuallyCorrected: boolean }>
      >();
      for (const rec of records) {
        const ymd = formatUtcDateYmd(rec.workDate);
        const empDays = byEmp.get(rec.employeeId) ?? {};
        empDays[ymd] = {
          id: rec.id,
          status: rec.status,
          isManuallyCorrected: rec.isManuallyCorrected,
        };
        byEmp.set(rec.employeeId, empDays);
      }

      res.json({
        year,
        month,
        totalCalendarDays,
        employees: employees.map((emp) => {
          const days = byEmp.get(emp.id) ?? {};
          const values = Object.values(days);
          const totalPresentDays = values.filter((d) => d.status === "PRESENT").length;
          const totalAbsentDays = values.filter((d) => d.status === "ABSENT").length;
          return {
            employeeId: emp.id,
            employeeCode: emp.employeeCode,
            fullName: emp.fullName,
            designation: emp.designation,
            employmentStatus: emp.employmentStatus,
            zkDeviceUserId: emp.zkDeviceUserId,
            totalPresentDays,
            totalAbsentDays,
            days,
          };
        }),
        corrections: corrections.map((c) => ({
          id: c.id,
          employeeCode: c.attendanceDaily.employee.employeeCode,
          employeeName: c.attendanceDaily.employee.fullName,
          workDate: formatUtcDateYmd(c.attendanceDaily.workDate),
          beforeStatus: c.beforeStatus,
          afterStatus: c.afterStatus,
          reason: c.reason,
          correctedByName: c.correctedBy?.fullName ?? null,
          correctedAt: c.correctedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/attendance/bulk-mark",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const input = attendanceBulkMarkSchema.parse(req.body);
      const workDate = parseYmdToUtcDate(input.workDate);

      const result = await prisma.$transaction(async (tx) => {
        let createdCount = 0;
        let skippedExistingCount = 0;

        for (const entry of input.entries) {
          const existing = await tx.attendanceDaily.findUnique({
            where: {
              employeeId_workDate: { employeeId: entry.employeeId, workDate },
            },
          });

          if (existing) {
            skippedExistingCount += 1;
            continue;
          }

          await tx.attendanceDaily.create({
            data: {
              id: generateUuidV7(),
              employeeId: entry.employeeId,
              workDate,
              status: entry.status,
              isManuallyCorrected: false,
            },
          });
          createdCount += 1;
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ATTENDANCE_BULK_MARKED",
            entityType: "attendance_daily",
            entityId: input.workDate,
            afterSummary: {
              workDate: input.workDate,
              createdCount,
              skippedExistingCount,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return { createdCount, skippedExistingCount };
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.put(
  "/attendance/mark",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const input = attendanceMarkSchema.parse(req.body);
      const workDate = parseYmdToUtcDate(input.workDate);

      const saved = await prisma.$transaction(async (tx) => {
        const emp = await tx.employee.findUnique({ where: { id: input.employeeId } });
        if (!emp) throw new HttpError(404, "Employee not found");

        const existing = await tx.attendanceDaily.findUnique({
          where: { employeeId_workDate: { employeeId: emp.id, workDate } },
        });

        if (!existing) {
          const created = await tx.attendanceDaily.create({
            data: {
              id: generateUuidV7(),
              employeeId: emp.id,
              workDate,
              status: input.status,
              isManuallyCorrected: false,
            },
          });

          await recordAudit(
            {
              actorUserId: req.auth!.id,
              actorRole: req.auth!.roleCode,
              eventType: "HR_ATTENDANCE_MARKED",
              entityType: "attendance_daily",
              entityId: created.id,
              afterSummary: {
                employeeCode: emp.employeeCode,
                workDate: input.workDate,
                status: input.status,
              },
              reason: input.reason ?? null,
              ipAddress: req.ip,
            },
            tx
          );

          return created;
        }

        if (existing.status === input.status) {
          return existing;
        }

        const reasonTrimmed = input.reason?.trim() ?? "";
        if (reasonTrimmed.length < 3) {
          throw new HttpError(
            400,
            "Audit reason (min 3 characters) is required when correcting an existing attendance status"
          );
        }

        const updated = await tx.attendanceDaily.update({
          where: { id: existing.id },
          data: {
            status: input.status,
            isManuallyCorrected: true,
          },
        });

        await tx.attendanceCorrection.create({
          data: {
            id: generateUuidV7(),
            attendanceDailyId: existing.id,
            beforeStatus: existing.status,
            afterStatus: input.status,
            reason: reasonTrimmed,
            correctedById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_ATTENDANCE_CORRECTED",
            entityType: "attendance_daily",
            entityId: existing.id,
            beforeSummary: {
              employeeCode: emp.employeeCode,
              workDate: input.workDate,
              status: existing.status,
            },
            afterSummary: {
              employeeCode: emp.employeeCode,
              workDate: input.workDate,
              status: input.status,
            },
            reason: reasonTrimmed,
            ipAddress: req.ip,
          },
          tx
        );

        return updated;
      });

      res.json({
        record: {
          id: saved.id,
          employeeId: saved.employeeId,
          workDate: formatUtcDateYmd(saved.workDate),
          status: saved.status,
          isManuallyCorrected: saved.isManuallyCorrected,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// MONTHLY PAYROLL CYCLES, IMMUTABLE SNAPSHOTS & PAYMENTS
// ============================================================

hrRouter.get(
  "/payroll/cycles",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (_req, res, next) => {
    try {
      const cycles = await prisma.payrollCycle.findMany({
        include: {
          approvedBy: { select: { fullName: true } },
          closedBy: { select: { fullName: true } },
          items: {
            select: { netPay: true, paidAmount: true, remainingPayable: true },
          },
        },
        orderBy: [{ year: "desc" }, { month: "desc" }],
      });

      res.json({
        cycles: cycles.map((c) => {
          const totalNetPay = c.items.reduce((s, i) => s.plus(i.netPay), new Prisma.Decimal(0));
          const totalPaid = c.items.reduce((s, i) => s.plus(i.paidAmount), new Prisma.Decimal(0));
          const totalRemaining = c.items.reduce(
            (s, i) => s.plus(i.remainingPayable),
            new Prisma.Decimal(0)
          );
          return {
            id: c.id,
            year: c.year,
            month: c.month,
            status: c.status,
            employeeCount: c.items.length,
            totalNetPay: decToNumber(totalNetPay),
            totalPaid: decToNumber(totalPaid),
            totalRemaining: decToNumber(totalRemaining),
            approvedByName: c.approvedBy?.fullName ?? null,
            approvedAt: c.approvedAt?.toISOString() ?? null,
            closedByName: c.closedBy?.fullName ?? null,
            closedAt: c.closedAt?.toISOString() ?? null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/payroll/cycles",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const input = payrollCycleCreateSchema.parse(req.body);

      const cycle = await prisma.$transaction(async (tx) => {
        const existing = await tx.payrollCycle.findUnique({
          where: { year_month: { year: input.year, month: input.month } },
        });
        if (existing) {
          throw new HttpError(
            409,
            `Payroll cycle ${input.year}-${String(input.month).padStart(2, "0")} already exists`,
            "PAYROLL_CYCLE_EXISTS"
          );
        }

        const created = await tx.payrollCycle.create({
          data: {
            id: generateUuidV7(),
            year: input.year,
            month: input.month,
            status: "DRAFT",
          },
        });

        const activeEmployees = await tx.employee.findMany({
          where: { employmentStatus: "ACTIVE" },
          orderBy: { employeeCode: "asc" },
        });

        for (const emp of activeEmployees) {
          await syncDraftPayrollItem(tx, created.id, emp.id, input.year, input.month);
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_PAYROLL_CYCLE_CREATED",
            entityType: "payroll_cycles",
            entityId: created.id,
            afterSummary: {
              year: input.year,
              month: input.month,
              employeeCount: activeEmployees.length,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return created;
      });

      res.status(201).json({
        cycle: {
          id: cycle.id,
          year: cycle.year,
          month: cycle.month,
          status: cycle.status,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.get(
  "/payroll/cycles/:id",
  requirePermission(PERMISSIONS.HR_VIEW),
  async (req, res, next) => {
    try {
      const cycleId = String(req.params.id);
      const cycle = await prisma.payrollCycle.findUnique({
        where: { id: cycleId },
        include: {
          approvedBy: { select: { fullName: true } },
          closedBy: { select: { fullName: true } },
          items: {
            include: {
              employee: {
                include: {
                  salaryAdvances: {
                    where: { status: { in: ["OPEN", "PARTIALLY_SETTLED"] } },
                    orderBy: { advanceDate: "asc" },
                  },
                },
              },
              payments: {
                include: { recordedBy: { select: { fullName: true } } },
                orderBy: { paymentDate: "desc" },
              },
              advanceRepayments: {
                include: {
                  advance: { select: { advanceDate: true, principalAmount: true } },
                },
              },
            },
            orderBy: { employee: { employeeCode: "asc" } },
          },
        },
      });
      if (!cycle) throw new HttpError(404, "Payroll cycle not found");

      res.json({
        cycle: {
          id: cycle.id,
          year: cycle.year,
          month: cycle.month,
          status: cycle.status,
          approvedByName: cycle.approvedBy?.fullName ?? null,
          approvedAt: cycle.approvedAt?.toISOString() ?? null,
          closedByName: cycle.closedBy?.fullName ?? null,
          closedAt: cycle.closedAt?.toISOString() ?? null,
        },
        items: cycle.items.map((item) => ({
          id: item.id,
          cycleId: item.cycleId,
          employeeId: item.employeeId,
          employeeCode: item.employee.employeeCode,
          employeeName: item.employee.fullName,
          designation: item.employee.designation,
          totalPresentDays: item.totalPresentDays,
          baseSalarySnap: decToNumber(item.baseSalarySnap),
          allowancesSnap: decToNumber(item.allowancesSnap),
          attendanceAdjustment: decToNumber(item.attendanceAdjustment),
          advanceDeduction: decToNumber(item.advanceDeduction),
          otherDeductions: decToNumber(item.otherDeductions),
          netPay: decToNumber(item.netPay),
          paidAmount: decToNumber(item.paidAmount),
          remainingPayable: decToNumber(item.remainingPayable),
          snapshotJson: item.snapshotJson,
          plannedAdvanceDeductions: extractPlannedDeductions(item.snapshotJson),
          openAdvances: item.employee.salaryAdvances.map((a) => ({
            id: a.id,
            advanceDate: formatUtcDateYmd(a.advanceDate),
            principalAmount: decToNumber(a.principalAmount),
            remainingBalance: decToNumber(a.remainingBalance),
            status: a.status,
          })),
          advanceRepayments: item.advanceRepayments.map((r) => ({
            id: r.id,
            advanceId: r.advanceId,
            advanceDate: formatUtcDateYmd(r.advance.advanceDate),
            amount: decToNumber(r.amount),
            repaymentDate: formatUtcDateYmd(r.repaymentDate),
          })),
          payments: item.payments.map((p) => ({
            id: p.id,
            paymentDate: formatUtcDateYmd(p.paymentDate),
            amount: decToNumber(p.amount),
            notes: p.notes,
            recordedByName: p.recordedBy?.fullName ?? null,
          })),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/payroll/cycles/:id/refresh",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const cycleId = String(req.params.id);
      const count = await prisma.$transaction(async (tx) => {
        const cycle = await tx.payrollCycle.findUnique({ where: { id: cycleId } });
        if (!cycle) throw new HttpError(404, "Payroll cycle not found");
        if (cycle.status !== "DRAFT") {
          throw new HttpError(
            409,
            "Cannot refresh a payroll cycle after it has been approved or closed",
            "PAYROLL_CYCLE_NOT_DRAFT"
          );
        }

        const activeEmployees = await tx.employee.findMany({
          where: { employmentStatus: "ACTIVE" },
        });
        for (const emp of activeEmployees) {
          await syncDraftPayrollItem(tx, cycle.id, emp.id, cycle.year, cycle.month);
        }
        return activeEmployees.length;
      });

      res.json({ refreshedCount: count });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.patch(
  "/payroll/cycles/:cycleId/items/:itemId",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const cycleId = String(req.params.cycleId);
      const itemId = String(req.params.itemId);
      const input = payrollItemUpdateSchema.parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const cycle = await tx.payrollCycle.findUnique({ where: { id: cycleId } });
        if (!cycle) throw new HttpError(404, "Payroll cycle not found");
        if (cycle.status !== "DRAFT") {
          throw new HttpError(
            409,
            "Payroll items can only be edited while cycle is in DRAFT status",
            "PAYROLL_CYCLE_NOT_DRAFT"
          );
        }

        const item = await tx.payrollItem.findUnique({ where: { id: itemId } });
        if (!item || item.cycleId !== cycleId) {
          throw new HttpError(404, "Payroll item not found in this cycle");
        }

        let planned = extractPlannedDeductions(item.snapshotJson);
        if (input.plannedAdvanceDeductions !== undefined) {
          const seenIds = new Set<string>();
          for (const entry of input.plannedAdvanceDeductions) {
            if (seenIds.has(entry.advanceId)) {
              throw new HttpError(400, "Duplicate advanceId in planned advance deductions");
            }
            seenIds.add(entry.advanceId);
          }

          if (input.plannedAdvanceDeductions.length > 0) {
            const advances = await tx.salaryAdvance.findMany({
              where: {
                employeeId: item.employeeId,
                id: { in: input.plannedAdvanceDeductions.map((d) => d.advanceId) },
              },
            });
            if (advances.length !== input.plannedAdvanceDeductions.length) {
              throw new HttpError(
                400,
                "One or more selected salary advances do not belong to this employee"
              );
            }
            const advMap = new Map(advances.map((a) => [a.id, a]));
            for (const entry of input.plannedAdvanceDeductions) {
              const adv = advMap.get(entry.advanceId)!;
              if (new Prisma.Decimal(entry.amount).gt(adv.remainingBalance)) {
                throw new HttpError(
                  400,
                  `Planned deduction (${entry.amount}) exceeds remaining advance balance (${decToNumber(adv.remainingBalance)})`
                );
              }
            }
          }
          planned = input.plannedAdvanceDeductions;
        }

        const advDedDec = planned.reduce(
          (s, d) => s.plus(new Prisma.Decimal(d.amount)),
          new Prisma.Decimal(0)
        );
        const attAdjDec = new Prisma.Decimal(input.attendanceAdjustment);
        const otherDedDec = new Prisma.Decimal(input.otherDeductions);
        const netPayDec = item.baseSalarySnap
          .plus(item.allowancesSnap)
          .plus(attAdjDec)
          .minus(advDedDec)
          .minus(otherDedDec);

        if (netPayDec.lt(0)) {
          throw new HttpError(400, "Net pay cannot be negative after deductions");
        }

        const existingSnap =
          item.snapshotJson && typeof item.snapshotJson === "object"
            ? (item.snapshotJson as Record<string, unknown>)
            : {};
        const nextSnap: Prisma.InputJsonValue = {
          ...existingSnap,
          plannedAdvanceDeductions: planned as unknown as Prisma.InputJsonValue,
        };

        return tx.payrollItem.update({
          where: { id: item.id },
          data: {
            attendanceAdjustment: attAdjDec,
            advanceDeduction: advDedDec,
            otherDeductions: otherDedDec,
            netPay: netPayDec,
            remainingPayable: netPayDec.minus(item.paidAmount),
            snapshotJson: nextSnap,
          },
        });
      });

      res.json({
        item: {
          id: updated.id,
          attendanceAdjustment: decToNumber(updated.attendanceAdjustment),
          advanceDeduction: decToNumber(updated.advanceDeduction),
          otherDeductions: decToNumber(updated.otherDeductions),
          netPay: decToNumber(updated.netPay),
          remainingPayable: decToNumber(updated.remainingPayable),
          plannedAdvanceDeductions: extractPlannedDeductions(updated.snapshotJson),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/payroll/cycles/:id/approve",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const cycleId = String(req.params.id);

      const approved = await prisma.$transaction(async (tx) => {
        const cycle = await tx.payrollCycle.findUnique({
          where: { id: cycleId },
          include: { items: true },
        });
        if (!cycle) throw new HttpError(404, "Payroll cycle not found");
        if (cycle.status !== "DRAFT") {
          throw new HttpError(
            409,
            `Payroll cycle is already ${cycle.status} and cannot be re-approved`,
            "PAYROLL_ALREADY_APPROVED"
          );
        }

        const { endDate } = computeMonthDateBounds(cycle.year, cycle.month);
        const approvalDate = parseYmdToUtcDate(formatUtcDateYmd(new Date()));

        for (const item of cycle.items) {
          // Refresh present days & salary structure right before freezing snapshot
          const refreshed = await syncDraftPayrollItem(
            tx,
            cycle.id,
            item.employeeId,
            cycle.year,
            cycle.month
          );
          const planned = extractPlannedDeductions(refreshed.snapshotJson);

          for (const ded of planned) {
            const adv = await tx.salaryAdvance.findUnique({ where: { id: ded.advanceId } });
            if (!adv || adv.employeeId !== item.employeeId) {
              throw new HttpError(400, "Invalid advance reference during payroll approval");
            }
            const dedDec = new Prisma.Decimal(ded.amount);
            if (dedDec.gt(adv.remainingBalance)) {
              throw new HttpError(
                400,
                `Advance deduction (${ded.amount}) exceeds remaining balance (${decToNumber(adv.remainingBalance)})`
              );
            }

            // Protected by UNIQUE(advance_id, payroll_item_id) — guarantees single deduction
            await tx.advanceRepayment.create({
              data: {
                id: generateUuidV7(),
                advanceId: adv.id,
                payrollItemId: item.id,
                repaymentDate: approvalDate,
                amount: dedDec,
                method: "PAYROLL_DEDUCTION",
                notes: `Payroll ${cycle.year}-${String(cycle.month).padStart(2, "0")}`,
                recordedById: req.auth!.id,
              },
            });

            const nextBal = adv.remainingBalance.minus(dedDec);
            await tx.salaryAdvance.update({
              where: { id: adv.id },
              data: {
                remainingBalance: nextBal,
                status: nextBal.lte(0) ? "SETTLED" : "PARTIALLY_SETTLED",
              },
            });
          }

          const finalSnap =
            refreshed.snapshotJson && typeof refreshed.snapshotJson === "object"
              ? (refreshed.snapshotJson as Record<string, unknown>)
              : {};
          await tx.payrollItem.update({
            where: { id: refreshed.id },
            data: {
              snapshotJson: {
                ...finalSnap,
                approvedAt: new Date().toISOString(),
                frozenAsOf: formatUtcDateYmd(endDate),
              } as Prisma.InputJsonValue,
            },
          });
        }

        const savedCycle = await tx.payrollCycle.update({
          where: { id: cycle.id },
          data: {
            status: "APPROVED",
            approvedById: req.auth!.id,
            approvedAt: new Date(),
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_PAYROLL_APPROVED",
            entityType: "payroll_cycles",
            entityId: cycle.id,
            beforeSummary: { status: "DRAFT" },
            afterSummary: {
              status: "APPROVED",
              year: cycle.year,
              month: cycle.month,
              itemCount: cycle.items.length,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return savedCycle;
      });

      res.json({
        cycle: {
          id: approved.id,
          status: approved.status,
          approvedAt: approved.approvedAt?.toISOString() ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/payroll/items/:itemId/payments",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const itemId = String(req.params.itemId);
      const input = payrollPaymentCreateSchema.parse(req.body);
      const paymentDate = parseYmdToUtcDate(input.paymentDate);
      const payDec = new Prisma.Decimal(input.amount);

      const result = await prisma.$transaction(async (tx) => {
        const item = await tx.payrollItem.findUnique({
          where: { id: itemId },
          include: { cycle: true, employee: { select: { employeeCode: true, fullName: true } } },
        });
        if (!item) throw new HttpError(404, "Payroll item not found");
        if (item.cycle.status !== "APPROVED") {
          throw new HttpError(
            409,
            `Salary payments can only be recorded when payroll cycle is APPROVED (current: ${item.cycle.status})`,
            "PAYROLL_CYCLE_NOT_APPROVED"
          );
        }
        if (payDec.gt(item.remainingPayable)) {
          throw new HttpError(
            400,
            `Payment (${decToNumber(payDec)}) exceeds remaining payable (${decToNumber(item.remainingPayable)})`
          );
        }

        const payment = await tx.payrollPayment.create({
          data: {
            id: generateUuidV7(),
            payrollItemId: item.id,
            paymentDate,
            amount: payDec,
            notes: input.notes ?? null,
            recordedById: req.auth!.id,
          },
        });

        const nextPaid = item.paidAmount.plus(payDec);
        const nextRem = item.remainingPayable.minus(payDec);

        const updatedItem = await tx.payrollItem.update({
          where: { id: item.id },
          data: { paidAmount: nextPaid, remainingPayable: nextRem },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_PAYROLL_PAYMENT_RECORDED",
            entityType: "payroll_items",
            entityId: item.id,
            afterSummary: {
              employeeCode: item.employee.employeeCode,
              amount: decToNumber(payDec),
              paymentDate: input.paymentDate,
              remainingPayable: decToNumber(nextRem),
            },
            ipAddress: req.ip,
          },
          tx
        );

        return { payment, item: updatedItem };
      });

      res.status(201).json({
        payment: {
          id: result.payment.id,
          paymentDate: formatUtcDateYmd(result.payment.paymentDate),
          amount: decToNumber(result.payment.amount),
          notes: result.payment.notes,
        },
        item: {
          id: result.item.id,
          paidAmount: decToNumber(result.item.paidAmount),
          remainingPayable: decToNumber(result.item.remainingPayable),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

hrRouter.post(
  "/payroll/cycles/:id/close",
  requirePermission(PERMISSIONS.HR_MANAGE),
  async (req, res, next) => {
    try {
      const cycleId = String(req.params.id);

      const closed = await prisma.$transaction(async (tx) => {
        const cycle = await tx.payrollCycle.findUnique({ where: { id: cycleId } });
        if (!cycle) throw new HttpError(404, "Payroll cycle not found");
        if (cycle.status !== "APPROVED") {
          throw new HttpError(
            409,
            "Only an APPROVED payroll cycle can be closed",
            "PAYROLL_NOT_APPROVED"
          );
        }

        const saved = await tx.payrollCycle.update({
          where: { id: cycle.id },
          data: {
            status: "CLOSED",
            closedById: req.auth!.id,
            closedAt: new Date(),
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "HR_PAYROLL_CLOSED",
            entityType: "payroll_cycles",
            entityId: cycle.id,
            beforeSummary: { status: "APPROVED" },
            afterSummary: { status: "CLOSED", year: cycle.year, month: cycle.month },
            ipAddress: req.ip,
          },
          tx
        );

        return saved;
      });

      res.json({
        cycle: {
          id: closed.id,
          status: closed.status,
          closedAt: closed.closedAt?.toISOString() ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

import { Router } from "express";
import {
  agencyCreateSchema,
  agencyUpdateSchema,
  countryCreateSchema,
  countryUpdateSchema,
  generateUuidV7,
  medicalPriceCreateSchema,
  medicalTypeCreateSchema,
  medicalTypeUpdateSchema,
  PERMISSIONS,
  referenceCreateSchema,
  referenceUpdateSchema,
} from "@aldoha/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireCsrf } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { recordAudit } from "../audit/audit.service.js";
import { toDhakaWorkDateYmd } from "../hr/hr.service.js";

export const masterDataRouter = Router();

masterDataRouter.use(requireAuth, requireCsrf);

// ==================== COUNTRIES ====================
masterDataRouter.get(
  "/countries",
  requirePermission(PERMISSIONS.MASTER_VIEW),
  async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === "true";
      const items = await prisma.country.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: { name: "asc" },
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.post(
  "/countries",
  requirePermission(PERMISSIONS.MASTER_MANAGE),
  async (req, res, next) => {
    try {
      const body = countryCreateSchema.parse(req.body);
      const id = generateUuidV7();
      const created = await prisma.$transaction(async (tx) => {
        const c = await tx.country.create({
          data: { id, name: body.name.trim(), isoCode: body.isoCode ?? null },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "COUNTRY_CREATED",
            entityType: "country",
            entityId: c.id,
            afterSummary: c,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return c;
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.patch(
  "/countries/:id",
  requirePermission(PERMISSIONS.MASTER_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = countryUpdateSchema.parse(req.body);
      const existing = await prisma.country.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Country not found");

      const updated = await prisma.$transaction(async (tx) => {
        const c = await tx.country.update({
          where: { id },
          data: {
            name: body.name?.trim() ?? existing.name,
            isoCode: body.isoCode !== undefined ? body.isoCode : existing.isoCode,
            isActive: body.isActive ?? existing.isActive,
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "COUNTRY_UPDATED",
            entityType: "country",
            entityId: c.id,
            beforeSummary: existing,
            afterSummary: c,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return c;
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// ==================== AGENCIES ====================
masterDataRouter.get(
  "/agencies",
  requirePermission(PERMISSIONS.MASTER_VIEW),
  async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === "true";
      const items = await prisma.agency.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: { name: "asc" },
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.post(
  "/agencies",
  requirePermission(PERMISSIONS.MASTER_MANAGE),
  async (req, res, next) => {
    try {
      const body = agencyCreateSchema.parse(req.body);
      const id = generateUuidV7();
      const created = await prisma.$transaction(async (tx) => {
        const a = await tx.agency.create({
          data: {
            id,
            name: body.name.trim(),
            rlNumber: body.rlNumber ?? null,
            contact: body.contact ?? null,
            address: body.address ?? null,
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "AGENCY_CREATED",
            entityType: "agency",
            entityId: a.id,
            afterSummary: a,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return a;
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.patch(
  "/agencies/:id",
  requirePermission(PERMISSIONS.MASTER_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = agencyUpdateSchema.parse(req.body);
      const existing = await prisma.agency.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Agency not found");

      const updated = await prisma.$transaction(async (tx) => {
        const a = await tx.agency.update({
          where: { id },
          data: {
            name: body.name?.trim() ?? existing.name,
            rlNumber: body.rlNumber !== undefined ? body.rlNumber : existing.rlNumber,
            contact: body.contact !== undefined ? body.contact : existing.contact,
            address: body.address !== undefined ? body.address : existing.address,
            isActive: body.isActive ?? existing.isActive,
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "AGENCY_UPDATED",
            entityType: "agency",
            entityId: a.id,
            beforeSummary: existing,
            afterSummary: a,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return a;
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// ==================== REFERENCES ====================
masterDataRouter.get(
  "/references",
  requirePermission(PERMISSIONS.MASTER_VIEW),
  async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === "true";
      const canSeeFinancial = req.auth!.permissions.has(
        PERMISSIONS.REFERENCE_VIEW_FINANCIAL
      );

      const rows = await prisma.reference.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: { name: "asc" },
        include: { defaultAgency: { select: { id: true, name: true } } },
      });

      res.json({
        items: rows.map((r) => ({
          id: r.id,
          name: r.name,
          officeName: r.officeName,
          phone: r.phone,
          address: r.address,
          defaultAgencyId: r.defaultAgencyId,
          defaultAgencyName: r.defaultAgency?.name ?? null,
          isActive: r.isActive,
          ...(canSeeFinancial ? { openingBalance: r.openingBalance.toFixed(2) } : {}),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.post(
  "/references",
  requirePermission(PERMISSIONS.REFERENCE_MANAGE),
  async (req, res, next) => {
    try {
      const body = referenceCreateSchema.parse(req.body);
      const id = generateUuidV7();
      const created = await prisma.$transaction(async (tx) => {
        const r = await tx.reference.create({
          data: {
            id,
            name: body.name.trim(),
            officeName: body.officeName ?? null,
            phone: body.phone ?? null,
            address: body.address ?? null,
            defaultAgencyId: body.defaultAgencyId ?? null,
            openingBalance: new Prisma.Decimal(body.openingBalance.toFixed(2)),
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "REFERENCE_CREATED",
            entityType: "reference",
            entityId: r.id,
            afterSummary: { ...r, openingBalance: r.openingBalance.toFixed(2) },
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return r;
      });
      res.status(201).json({
        ...created,
        openingBalance: created.openingBalance.toFixed(2),
      });
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.patch(
  "/references/:id",
  requirePermission(PERMISSIONS.REFERENCE_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = referenceUpdateSchema.parse(req.body);
      const existing = await prisma.reference.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Reference not found");

      const updated = await prisma.$transaction(async (tx) => {
        const r = await tx.reference.update({
          where: { id },
          data: {
            name: body.name?.trim() ?? existing.name,
            officeName: body.officeName !== undefined ? body.officeName : existing.officeName,
            phone: body.phone !== undefined ? body.phone : existing.phone,
            address: body.address !== undefined ? body.address : existing.address,
            defaultAgencyId:
              body.defaultAgencyId !== undefined
                ? body.defaultAgencyId
                : existing.defaultAgencyId,
            openingBalance:
              body.openingBalance !== undefined
                ? new Prisma.Decimal(body.openingBalance.toFixed(2))
                : existing.openingBalance,
            isActive: body.isActive ?? existing.isActive,
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "REFERENCE_UPDATED",
            entityType: "reference",
            entityId: r.id,
            beforeSummary: {
              name: existing.name,
              isActive: existing.isActive,
              openingBalance: existing.openingBalance.toFixed(2),
            },
            afterSummary: {
              name: r.name,
              isActive: r.isActive,
              openingBalance: r.openingBalance.toFixed(2),
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return r;
      });
      res.json({
        ...updated,
        openingBalance: updated.openingBalance.toFixed(2),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== MEDICAL TYPES & PRICE HISTORY ====================
masterDataRouter.get(
  "/medical-types",
  requirePermission(PERMISSIONS.MASTER_VIEW),
  async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === "true";
      const canSeePrices = req.auth!.permissions.has(PERMISSIONS.MEDICAL_PRICE_VIEW);

      const rows = await prisma.medicalType.findMany({
        where: activeOnly ? { isActive: true } : undefined,
        orderBy: { name: "asc" },
        include: {
          defaultCountry: { select: { id: true, name: true } },
          ...(canSeePrices
            ? {
                priceHistory: {
                  orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
                  take: 1,
                },
              }
            : {}),
        },
      });

      res.json({
        items: rows.map((mt) => {
          const latest = canSeePrices
            ? (mt as typeof mt & {
                priceHistory: Array<{
                  unitPrice: Prisma.Decimal;
                  effectiveFrom: Date;
                  effectiveTo: Date | null;
                }>;
              }).priceHistory?.[0]
            : undefined;

          return {
            id: mt.id,
            code: mt.code,
            name: mt.name,
            defaultCountryId: mt.defaultCountryId,
            defaultCountryName: mt.defaultCountry?.name ?? null,
            isActive: mt.isActive,
            ...(canSeePrices
              ? {
                  currentPrice: latest ? latest.unitPrice.toFixed(2) : null,
                  effectiveFrom: latest ? latest.effectiveFrom.toISOString().slice(0, 10) : null,
                }
              : {}),
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.post(
  "/medical-types",
  requirePermission(PERMISSIONS.MASTER_MANAGE),
  async (req, res, next) => {
    try {
      const body = medicalTypeCreateSchema.parse(req.body);
      const cleanName = body.name.trim();
      const baseCode =
        body.code?.trim().toUpperCase() ||
        cleanName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 34) ||
        "MEDICAL_TYPE";

      let finalCode = baseCode;
      const existingByCode = await prisma.medicalType.findUnique({
        where: { code: finalCode },
        select: { id: true },
      });
      if (existingByCode) {
        if (body.code) {
          throw new HttpError(409, `Medical type code "${finalCode}" already exists`);
        }
        finalCode = `${baseCode.slice(0, 30)}_${Math.floor(1000 + Math.random() * 9000)}`;
      }

      const effectiveYmd = body.effectiveFrom ?? toDhakaWorkDateYmd(new Date());
      const effectiveFromDate = new Date(`${effectiveYmd}T00:00:00.000Z`);

      const created = await prisma.$transaction(async (tx) => {
        const mt = await tx.medicalType.create({
          data: {
            id: generateUuidV7(),
            code: finalCode,
            name: cleanName,
            defaultCountryId: body.defaultCountryId ?? null,
            isActive: true,
          },
        });

        let initialPriceStr: string | null = null;
        if (body.initialPrice !== undefined) {
          const priceRow = await tx.medicalPriceHistory.create({
            data: {
              id: generateUuidV7(),
              medicalTypeId: mt.id,
              unitPrice: new Prisma.Decimal(body.initialPrice.toFixed(2)),
              effectiveFrom: effectiveFromDate,
              createdById: req.auth!.id,
            },
          });
          initialPriceStr = priceRow.unitPrice.toFixed(2);
        }

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "MEDICAL_TYPE_CREATED",
            entityType: "medical_type",
            entityId: mt.id,
            afterSummary: {
              code: mt.code,
              name: mt.name,
              initialPrice: initialPriceStr,
              effectiveFrom: body.initialPrice !== undefined ? effectiveYmd : null,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return {
          ...mt,
          currentPrice: initialPriceStr,
          effectiveFrom: body.initialPrice !== undefined ? effectiveYmd : null,
        };
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.patch(
  "/medical-types/:id",
  requirePermission(PERMISSIONS.MASTER_MANAGE),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = medicalTypeUpdateSchema.parse(req.body);
      const existing = await prisma.medicalType.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, "Medical type not found");

      const updated = await prisma.$transaction(async (tx) => {
        const mt = await tx.medicalType.update({
          where: { id },
          data: {
            name: body.name?.trim() ?? existing.name,
            defaultCountryId:
              body.defaultCountryId !== undefined
                ? body.defaultCountryId
                : existing.defaultCountryId,
            isActive: body.isActive ?? existing.isActive,
          },
        });
        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "MEDICAL_TYPE_UPDATED",
            entityType: "medical_type",
            entityId: mt.id,
            beforeSummary: existing,
            afterSummary: mt,
            ipAddress: req.ip ?? null,
          },
          tx
        );
        return mt;
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.get(
  "/medical-types/:id/prices",
  requirePermission(PERMISSIONS.MEDICAL_PRICE_VIEW),
  async (req, res, next) => {
    try {
      const medicalTypeId = String(req.params.id);
      const mt = await prisma.medicalType.findUnique({ where: { id: medicalTypeId } });
      if (!mt) throw new HttpError(404, "Medical type not found");

      const history = await prisma.medicalPriceHistory.findMany({
        where: { medicalTypeId },
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        include: { createdBy: { select: { username: true } } },
      });

      res.json({
        medicalType: { id: mt.id, code: mt.code, name: mt.name },
        items: history.map((h) => ({
          id: h.id,
          unitPrice: h.unitPrice.toFixed(2),
          effectiveFrom: h.effectiveFrom.toISOString().slice(0, 10),
          effectiveTo: h.effectiveTo ? h.effectiveTo.toISOString().slice(0, 10) : null,
          createdBy: h.createdBy?.username ?? null,
          createdAt: h.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

masterDataRouter.post(
  "/medical-types/:id/prices",
  requirePermission(PERMISSIONS.MEDICAL_PRICE_MANAGE),
  async (req, res, next) => {
    try {
      const medicalTypeId = String(req.params.id);
      const body = medicalPriceCreateSchema.parse(req.body);
      const mt = await prisma.medicalType.findUnique({ where: { id: medicalTypeId } });
      if (!mt) throw new HttpError(404, "Medical type not found");

      const effectiveFrom = new Date(`${body.effectiveFrom}T00:00:00.000Z`);

      const created = await prisma.$transaction(async (tx) => {
        // Close any open prior price record without ever mutating historical unitPrice
        const openPrice = await tx.medicalPriceHistory.findFirst({
          where: { medicalTypeId, effectiveTo: null },
          orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        });

        if (openPrice) {
          if (effectiveFrom.getTime() < openPrice.effectiveFrom.getTime()) {
            throw new HttpError(
              400,
              `effectiveFrom cannot be earlier than current active price start (${openPrice.effectiveFrom.toISOString().slice(0, 10)})`
            );
          }
          const prevEnd = new Date(effectiveFrom.getTime());
          prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
          const boundedEnd =
            prevEnd.getTime() < openPrice.effectiveFrom.getTime()
              ? openPrice.effectiveFrom
              : prevEnd;

          await tx.medicalPriceHistory.update({
            where: { id: openPrice.id },
            data: { effectiveTo: boundedEnd },
          });
        }

        const nextPrice = await tx.medicalPriceHistory.create({
          data: {
            id: generateUuidV7(),
            medicalTypeId,
            unitPrice: new Prisma.Decimal(body.unitPrice.toFixed(2)),
            effectiveFrom,
            createdById: req.auth!.id,
          },
        });

        await recordAudit(
          {
            actorUserId: req.auth!.id,
            actorRole: req.auth!.roleCode,
            eventType: "MEDICAL_PRICE_ADDED",
            entityType: "medical_price_history",
            entityId: nextPrice.id,
            beforeSummary: openPrice
              ? { unitPrice: openPrice.unitPrice.toFixed(2) }
              : null,
            afterSummary: {
              medicalTypeId,
              unitPrice: nextPrice.unitPrice.toFixed(2),
              effectiveFrom: body.effectiveFrom,
            },
            ipAddress: req.ip ?? null,
          },
          tx
        );

        return nextPrice;
      });

      res.status(201).json({
        id: created.id,
        medicalTypeId: created.medicalTypeId,
        unitPrice: created.unitPrice.toFixed(2),
        effectiveFrom: created.effectiveFrom.toISOString().slice(0, 10),
        effectiveTo: null,
      });
    } catch (err) {
      next(err);
    }
  }
);

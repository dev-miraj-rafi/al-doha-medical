import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient, ReportFormatCode, RoleCode } from "@prisma/client";
import {
  ALL_PERMISSION_CODES,
  generateUuidV7,
  REPORT_FORMAT_CODES,
  ROLE_DISPLAY_NAMES,
  ROLE_PERMISSION_MATRIX,
} from "@aldoha/shared";
import { encryptPasswordForVault } from "../src/lib/passwordVault.js";
import { WORLD_COUNTRIES } from "./worldCountries.js";

const prisma = new PrismaClient();

function permissionModule(code: string): string {
  return code.split("_")[0]?.toLowerCase() ?? "core";
}

export async function seedCoreData(client: PrismaClient = prisma): Promise<void> {
  // 1. Upsert Permissions
  const permissionMap = new Map<string, string>();
  for (const code of ALL_PERMISSION_CODES) {
    const existing = await client.permission.findUnique({ where: { code } });
    if (existing) {
      permissionMap.set(code, existing.id);
    } else {
      const id = generateUuidV7();
      await client.permission.create({
        data: {
          id,
          code,
          module: permissionModule(code),
          description: code.replaceAll("_", " "),
        },
      });
      permissionMap.set(code, id);
    }
  }

  // 2. Upsert Roles & RolePermissions
  const roleMap = new Map<RoleCode, string>();
  for (const roleCode of Object.keys(ROLE_DISPLAY_NAMES) as RoleCode[]) {
    let role = await client.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      role = await client.role.create({
        data: {
          id: generateUuidV7(),
          code: roleCode,
          name: ROLE_DISPLAY_NAMES[roleCode],
          isSystem: true,
        },
      });
    } else if (role.name !== ROLE_DISPLAY_NAMES[roleCode]) {
      role = await client.role.update({
        where: { id: role.id },
        data: { name: ROLE_DISPLAY_NAMES[roleCode] },
      });
    }
    roleMap.set(roleCode, role.id);

    const desiredPermCodes = ROLE_PERMISSION_MATRIX[roleCode];
    await client.rolePermission.deleteMany({ where: { roleId: role.id } });
    await client.rolePermission.createMany({
      data: desiredPermCodes.map((permCode) => ({
        roleId: role.id,
        permissionId: permissionMap.get(permCode)!,
      })),
    });
  }

  // 3. Upsert Default System Settings (D-01 Unified Letterhead)
  await client.systemSetting.upsert({
    where: { key: "clinic_letterhead" },
    update: {},
    create: {
      key: "clinic_letterhead",
      valueJson: {
        clinicName: "AL DOHA MEDICAL CENTER",
        address:
          "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213",
      },
    },
  });

  await client.systemSetting.upsert({
    where: { key: "public_verify_base_url" },
    update: {},
    create: {
      key: "public_verify_base_url",
      valueJson: {
        url: "https://verify.aldohamedical.example",
      },
    },
  });

  // 3b. Upsert Active Blank-A4 Report Templates (v1)
  for (const formatCode of REPORT_FORMAT_CODES) {
    await client.reportTemplate.upsert({
      where: {
        formatCode_version: {
          formatCode: formatCode as ReportFormatCode,
          version: 1,
        },
      },
      update: {},
      create: {
        id: generateUuidV7(),
        formatCode: formatCode as ReportFormatCode,
        version: 1,
        paperSize: "A4",
        isActive: true,
      },
    });
  }

  // 4. Upsert Initial Super Admin (D-12 password-only)
  const adminUsername = process.env.SEED_SUPERADMIN_USERNAME?.trim() || "superadmin";
  const adminPassword = process.env.SEED_SUPERADMIN_PASSWORD || "AlDoha@Admin#2026!";

  const existingAdmin = await client.user.findFirst({
    where: { username: { equals: adminUsername, mode: "insensitive" } },
  });

  if (!existingAdmin) {
    const passwordHash = await argon2.hash(adminPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    await client.user.create({
      data: {
        id: generateUuidV7(),
        username: adminUsername,
        fullName: "AL Doha Super Admin",
        passwordHash,
        passwordVault: encryptPasswordForVault(adminPassword),
        roleId: roleMap.get("SUPER_ADMIN")!,
        status: "ACTIVE",
      },
    });
  }

  // 5. Permanently Seed All 195 World Countries (idempotent across fresh & existing DBs)
  const existingCountries = await client.country.findMany({
    select: { name: true, isoCode: true },
  });
  const existingNames = new Set(
    existingCountries.map((c) => c.name.trim().toUpperCase())
  );
  const existingIsos = new Set(
    existingCountries
      .map((c) => c.isoCode?.trim().toUpperCase())
      .filter((v): v is string => Boolean(v))
  );
  const missingCountries = WORLD_COUNTRIES.filter(
    (c) =>
      !existingNames.has(c.name.toUpperCase()) &&
      !existingIsos.has(c.isoCode.toUpperCase())
  );
  if (missingCountries.length > 0) {
    await client.country.createMany({
      data: missingCountries.map((c) => ({
        id: generateUuidV7(),
        name: c.name,
        isoCode: c.isoCode,
        isActive: true,
      })),
      skipDuplicates: true,
    });
  }

  const agencyCount = await client.agency.count();
  let firstAgencyId: string | null = null;
  if (agencyCount === 0) {
    const a1 = await client.agency.create({
      data: {
        id: generateUuidV7(),
        name: "SAMPLE OVERSEAS LTD.",
        rlNumber: "RL-0001",
        contact: "01700-000001",
        address: "Dhaka, Bangladesh",
      },
    });
    await client.agency.create({
      data: {
        id: generateUuidV7(),
        name: "AL-NOOR INTERNATIONAL",
        rlNumber: "RL-0002",
        contact: "01700-000002",
        address: "Banani, Dhaka",
      },
    });
    firstAgencyId = a1.id;
  }

  const refCount = await client.reference.count();
  if (refCount === 0) {
    await client.reference.createMany({
      data: [
        {
          id: generateUuidV7(),
          name: "Sample Reference A",
          officeName: "Dhaka Desk A",
          phone: "01800-000001",
          defaultAgencyId: firstAgencyId,
          openingBalance: 0,
        },
        {
          id: generateUuidV7(),
          name: "Sample Reference B",
          officeName: "Dhaka Desk B",
          phone: "01800-000002",
          openingBalance: 0,
        },
      ],
    });
  }

  const medTypeCount = await client.medicalType.count();
  if (medTypeCount === 0) {
    const effectiveFrom = new Date("2026-01-01T00:00:00.000Z");
    const types = [
      { code: "TEST_MEDICAL", name: "Test Medical", price: "400.00" },
      { code: "ONLINE_MEDICAL", name: "Online Medical", price: "800.00" },
      { code: "SAUDI_FINAL", name: "Saudi Final", price: "400.00" },
    ];
    for (const t of types) {
      const mt = await client.medicalType.create({
        data: { id: generateUuidV7(), code: t.code, name: t.name, isActive: true },
      });
      await client.medicalPriceHistory.create({
        data: {
          id: generateUuidV7(),
          medicalTypeId: mt.id,
          unitPrice: t.price,
          effectiveFrom,
        },
      });
    }
  }
}

const isMain = process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js");
if (isMain) {
  seedCoreData()
    .then(async () => {
      console.log("Step 1 seed completed.");
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await prisma.$disconnect();
      process.exit(1);
    });
}

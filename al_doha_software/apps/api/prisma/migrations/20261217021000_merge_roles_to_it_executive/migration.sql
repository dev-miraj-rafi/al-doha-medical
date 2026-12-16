CREATE TYPE "RoleCode_new" AS ENUM ('IT_EXECUTIVE', 'MANAGEMENT', 'SUPER_ADMIN');

UPDATE "users"
SET "role_id" = (SELECT "id" FROM "roles" WHERE "code"::text = 'IT_OPERATOR' LIMIT 1)
WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "code"::text = 'RECEPTION_OPERATOR')
  AND EXISTS (SELECT 1 FROM "roles" WHERE "code"::text = 'IT_OPERATOR');

DELETE FROM "roles"
WHERE "code"::text = 'RECEPTION_OPERATOR'
  AND EXISTS (SELECT 1 FROM "roles" WHERE "code"::text = 'IT_OPERATOR');

ALTER TABLE "roles"
  ALTER COLUMN "code" TYPE "RoleCode_new"
  USING (
    CASE
      WHEN "code"::text IN ('RECEPTION_OPERATOR', 'IT_OPERATOR') THEN 'IT_EXECUTIVE'::"RoleCode_new"
      ELSE ("code"::text)::"RoleCode_new"
    END
  );

UPDATE "roles"
SET "name" = 'IT Executive'
WHERE "code" = 'IT_EXECUTIVE';

DROP TYPE "RoleCode";
ALTER TYPE "RoleCode_new" RENAME TO "RoleCode";

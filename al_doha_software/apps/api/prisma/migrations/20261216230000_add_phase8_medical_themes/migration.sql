CREATE TYPE "ThemePreference_new" AS ENUM ('THEME_TEAL', 'THEME_BLUE', 'THEME_SAGE');
ALTER TABLE "users" ALTER COLUMN "theme_preference" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "theme_preference" TYPE "ThemePreference_new" USING ('THEME_TEAL'::"ThemePreference_new");
DROP TYPE "ThemePreference";
ALTER TYPE "ThemePreference_new" RENAME TO "ThemePreference";
ALTER TABLE "users" ALTER COLUMN "theme_preference" SET DEFAULT 'THEME_TEAL';
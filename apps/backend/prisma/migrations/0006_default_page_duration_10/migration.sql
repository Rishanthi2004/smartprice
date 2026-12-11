-- AlterTable
ALTER TABLE "display_settings" ALTER COLUMN "page_duration_seconds" SET DEFAULT 10;

-- AlterTable
ALTER TABLE "platform_settings" ALTER COLUMN "default_page_duration_seconds" SET DEFAULT 10;

-- Bump dataset_version for stores transitioning from the 180s default so paired displays sync 10s immediately
UPDATE "stores"
SET "dataset_version" = "dataset_version" + 1
WHERE "id" IN (SELECT "store_id" FROM "display_settings" WHERE "page_duration_seconds" = 180);

-- Update existing rows still using 180s to the 10-second default
UPDATE "display_settings" SET "page_duration_seconds" = 10 WHERE "page_duration_seconds" = 180;
UPDATE "platform_settings" SET "default_page_duration_seconds" = 10 WHERE "default_page_duration_seconds" = 180;

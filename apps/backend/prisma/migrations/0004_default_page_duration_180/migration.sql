-- AlterTable
ALTER TABLE "display_settings" ALTER COLUMN "page_duration_seconds" SET DEFAULT 180;

-- AlterTable
ALTER TABLE "platform_settings" ALTER COLUMN "default_page_duration_seconds" SET DEFAULT 180;

-- Migrate existing rows still using the prior initial default (12s) to the new 3-minute default (180s)
UPDATE "display_settings" SET "page_duration_seconds" = 180 WHERE "page_duration_seconds" = 12;
UPDATE "platform_settings" SET "default_page_duration_seconds" = 180 WHERE "default_page_duration_seconds" = 12;

-- AlterTable
ALTER TABLE "display_settings"
  ALTER COLUMN "page_duration_seconds" SET DEFAULT 180,
  ADD COLUMN "promo_images" JSONB,
  ADD COLUMN "image_display_duration_seconds" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN "image_transition_ms" INTEGER NOT NULL DEFAULT 600;

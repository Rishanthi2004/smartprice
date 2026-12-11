-- AlterTable
ALTER TABLE "offers"
  ADD COLUMN "offer_kind" VARCHAR(16) NOT NULL DEFAULT 'DAILY',
  ADD COLUMN "offer_config" JSONB;

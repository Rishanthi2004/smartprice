-- CreateEnum
CREATE TYPE "PromotionType" AS ENUM ('OFFER', 'POSTER');

-- AlterTable
ALTER TABLE "offers"
  ADD COLUMN "promotion_type" "PromotionType" NOT NULL DEFAULT 'OFFER',
  ALTER COLUMN "product_name" DROP NOT NULL,
  ALTER COLUMN "original_price" DROP NOT NULL,
  ALTER COLUMN "offer_price" DROP NOT NULL,
  ALTER COLUMN "starts_at" DROP NOT NULL,
  ALTER COLUMN "ends_at" DROP NOT NULL;

CREATE INDEX "offers_store_id_promotion_type_idx" ON "offers"("store_id", "promotion_type");


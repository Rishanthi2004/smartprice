-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('ACTIVE', 'PAUSED');

-- CreateTable
CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "description" TEXT,
    "product_name" VARCHAR(255) NOT NULL,
    "image_url" TEXT,
    "original_price" DECIMAL(12,2) NOT NULL,
    "offer_price" DECIMAL(12,2) NOT NULL,
    "discount_percentage" DECIMAL(5,2),
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "display_duration_seconds" INTEGER NOT NULL DEFAULT 600,
    "status" "OfferStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "offers_store_id_status_starts_at_ends_at_idx" ON "offers"("store_id", "status", "starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "offers_store_id_created_at_idx" ON "offers"("store_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

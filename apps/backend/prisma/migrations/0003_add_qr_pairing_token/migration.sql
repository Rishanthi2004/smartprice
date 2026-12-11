-- AlterTable
ALTER TABLE "pairing_codes"
  ADD COLUMN IF NOT EXISTS "qr_token_hash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "device_label" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "device_metadata" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "pairing_codes_qr_token_hash_key" ON "pairing_codes"("qr_token_hash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "pairing_codes_qr_token_hash_status_idx" ON "pairing_codes"("qr_token_hash", "status");

-- AlterEnum: Migrate UserRole and PriceChangeSource while preserving existing records
ALTER TYPE "UserRole" RENAME VALUE 'OWNER' TO 'STORE_OWNER';
ALTER TYPE "UserRole" RENAME VALUE 'SUPPORT_ADMIN' TO 'SUPER_ADMIN';
ALTER TYPE "PriceChangeSource" RENAME VALUE 'SUPPORT_ADMIN' TO 'SUPER_ADMIN_OVERRIDE';

-- AlterTable: Allow platform-level users (SUPER_ADMIN) with nullable store_id and track password reset flags
ALTER TABLE "users" ALTER COLUMN "store_id" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'STORE_OWNER';
ALTER TABLE "users" ADD COLUMN "password_reset_required" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "password_reset_at" TIMESTAMPTZ(6);
CREATE INDEX "users_role_status_idx" ON "users"("role", "status");

-- AlterTable: Allow platform-level audit logs without a store_id
ALTER TABLE "audit_logs" ALTER COLUMN "store_id" DROP NOT NULL;
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at" DESC);
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);

-- CreateTable: Platform-level global settings
CREATE TABLE "platform_settings" (
    "id" UUID NOT NULL,
    "key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "platform_name" VARCHAR(160) NOT NULL DEFAULT 'DUROZEN SMARTPRICE',
    "support_email" VARCHAR(255) NOT NULL DEFAULT 'support@durozen.in',
    "default_language" "LanguageMode" NOT NULL DEFAULT 'EN_TA',
    "default_timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "default_page_duration_seconds" INTEGER NOT NULL DEFAULT 12,
    "default_rows_per_page" INTEGER NOT NULL DEFAULT 10,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "platform_settings_key_key" ON "platform_settings"("key");

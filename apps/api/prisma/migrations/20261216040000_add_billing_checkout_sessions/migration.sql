-- CreateEnum
CREATE TYPE "billing_checkout_status" AS ENUM ('pending', 'paid', 'failed', 'expired');

-- AlterTable
ALTER TABLE "subscriptions"
  ADD COLUMN IF NOT EXISTS "auto_pay_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "auto_pay_gateway" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "payment_method_token_encrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "last_reminder_sent_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "billing_checkout_sessions" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "subscription_id" UUID NOT NULL,
  "invoice_id" UUID,
  "target_plan_id" UUID,
  "gateway" VARCHAR(40) NOT NULL,
  "mode" VARCHAR(20) NOT NULL DEFAULT 'sandbox',
  "currency" VARCHAR(3) NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "status" "billing_checkout_status" NOT NULL DEFAULT 'pending',
  "gateway_transaction_id" VARCHAR(180),
  "gateway_session_key" VARCHAR(255),
  "raw_callback_payload" JSONB,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "billing_checkout_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "billing_checkout_sessions_tenant_id_idx" ON "billing_checkout_sessions"("tenant_id");
CREATE INDEX IF NOT EXISTS "billing_checkout_sessions_subscription_id_idx" ON "billing_checkout_sessions"("subscription_id");
CREATE INDEX IF NOT EXISTS "billing_checkout_sessions_invoice_id_idx" ON "billing_checkout_sessions"("invoice_id");
CREATE INDEX IF NOT EXISTS "billing_checkout_sessions_status_idx" ON "billing_checkout_sessions"("status");
CREATE INDEX IF NOT EXISTS "billing_checkout_sessions_gateway_transaction_id_idx" ON "billing_checkout_sessions"("gateway_transaction_id");

-- AddForeignKey
ALTER TABLE "billing_checkout_sessions"
  ADD CONSTRAINT "billing_checkout_sessions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "billing_checkout_sessions"
  ADD CONSTRAINT "billing_checkout_sessions_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "billing_checkout_sessions"
  ADD CONSTRAINT "billing_checkout_sessions_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "billing_checkout_sessions"
  ADD CONSTRAINT "billing_checkout_sessions_target_plan_id_fkey"
  FOREIGN KEY ("target_plan_id") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

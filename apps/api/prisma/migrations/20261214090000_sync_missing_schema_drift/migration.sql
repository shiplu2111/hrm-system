-- Reconcile schema.prisma models, columns, enums, and indexes that were synced directly via db push
-- All statements are idempotent so both clean databases and previously pushed dev databases migrate cleanly.

-- CreateEnum (guarded)
DO $$ BEGIN CREATE TYPE "Platform2faResetStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "platform_announcement_severity" AS ENUM ('info', 'warning', 'critical'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "platform_announcement_audience_type" AS ENUM ('all', 'by_plan', 'by_country', 'specific_tenants'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "platform_announcement_status" AS ENUM ('draft', 'published', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "pending_signup_status" AS ENUM ('pending', 'verified', 'provisioning', 'provisioned', 'failed', 'expired'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "lead_status" AS ENUM ('new', 'contacted', 'qualified', 'closed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AlterTable (defaults, column types, and missing columns)
ALTER TABLE "backup_runs" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "country_rules" ALTER COLUMN "status" SET DEFAULT 'draft',
ALTER COLUMN "source_reference" SET DEFAULT '',
ALTER COLUMN "change_note" SET DEFAULT '';

ALTER TABLE "credit_notes" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "data_requests" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "invoice_lines" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "invoices" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "payment_events" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "payment_refunds" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "payments" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "plan_features" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "plan_limits" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "plan_prices" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "plans" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "platform_audit_logs" ADD COLUMN IF NOT EXISTS "tenant_id" UUID;
ALTER TABLE "platform_audit_logs" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_exchange_rates" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_feature_flags" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "platform_incidents" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "incident_number" SET DATA TYPE TEXT,
ALTER COLUMN "title" SET DATA TYPE TEXT,
ALTER COLUMN "subsystem" SET DATA TYPE TEXT,
ALTER COLUMN "severity" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "started_at" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "resolved_at" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "created_by" SET DATA TYPE TEXT,
ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updated_at" DROP DEFAULT,
ALTER COLUMN "updated_at" SET DATA TYPE TIMESTAMP(3);

ALTER TABLE "platform_language_packs" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_login_history" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_permissions" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_roles" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_sessions" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "platform_users" ADD COLUMN IF NOT EXISTS "invited_at" TIMESTAMP(3);
ALTER TABLE "platform_users" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "restore_requests" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "states_provinces" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "subscription_changes" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "subscriptions" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "support_access_requests" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "tax_brackets" ALTER COLUMN "source_reference" SET DEFAULT '',
ALTER COLUMN "change_note" SET DEFAULT '';

ALTER TABLE "tenant_api_keys" ADD COLUMN IF NOT EXISTS "call_volume" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "tenant_feature_overrides" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "tenant_limit_overrides" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS "tenant_rate_limit_overrides" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "rate_limit_per_min" INTEGER NOT NULL,
    "burst_limit" INTEGER,
    "reason" TEXT NOT NULL,
    "granted_by_user_id" UUID,
    "expires_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_rate_limit_overrides_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "platform_2fa_reset_requests" (
    "id" UUID NOT NULL,
    "target_user_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "Platform2faResetStatus" NOT NULL DEFAULT 'pending',
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMP(3),
    "review_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_2fa_reset_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "platform_announcements" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "severity" "platform_announcement_severity" NOT NULL DEFAULT 'info',
    "audience_type" "platform_announcement_audience_type" NOT NULL DEFAULT 'all',
    "target_plans" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "target_countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "target_tenant_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "roles_only" BOOLEAN NOT NULL DEFAULT false,
    "start_time" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_time" TIMESTAMP(3),
    "dismissible" BOOLEAN NOT NULL DEFAULT true,
    "send_email" BOOLEAN NOT NULL DEFAULT false,
    "email_sent_at" TIMESTAMP(3),
    "status" "platform_announcement_status" NOT NULL DEFAULT 'draft',
    "created_by" UUID,
    "created_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_announcements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "platform_announcement_dismissals" (
    "id" UUID NOT NULL,
    "announcement_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "dismissed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_announcement_dismissals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "platform_announcement_reads" (
    "id" UUID NOT NULL,
    "announcement_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_announcement_reads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "pending_signups" (
    "id" UUID NOT NULL,
    "company_name" TEXT NOT NULL,
    "company_name_normalized" TEXT NOT NULL,
    "country_code" VARCHAR(10) NOT NULL,
    "work_email" TEXT NOT NULL,
    "owner_name" TEXT NOT NULL,
    "owner_first_name" TEXT NOT NULL,
    "owner_last_name" TEXT NOT NULL,
    "auth_method" TEXT NOT NULL DEFAULT 'password',
    "password_hash" TEXT,
    "desired_subdomain" TEXT NOT NULL,
    "terms_version" TEXT NOT NULL,
    "terms_accepted_at" TIMESTAMPTZ(6) NOT NULL,
    "verification_token_hash" TEXT NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 1,
    "last_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempt_window_start" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "utm_term" TEXT,
    "utm_content" TEXT,
    "referrer" TEXT,
    "status" "pending_signup_status" NOT NULL DEFAULT 'pending',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "verified_at" TIMESTAMPTZ(6),
    "provisioned_tenant_id" UUID,
    "login_url" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pending_signups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "leads" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "work_email" TEXT NOT NULL,
    "company" TEXT,
    "country" TEXT,
    "employee_count_band" TEXT,
    "message" TEXT,
    "source_page" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "utm_term" TEXT,
    "utm_content" TEXT,
    "referrer" TEXT,
    "privacy_consent" BOOLEAN NOT NULL DEFAULT false,
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "consent_at" TIMESTAMPTZ(6),
    "status" "lead_status" NOT NULL DEFAULT 'new',
    "assignee_user_id" UUID,
    "assignee_name" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "demo_requests" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "work_email" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "country" TEXT,
    "employee_count_band" TEXT,
    "message" TEXT,
    "source_page" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "utm_term" TEXT,
    "utm_content" TEXT,
    "referrer" TEXT,
    "privacy_consent" BOOLEAN NOT NULL DEFAULT false,
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "consent_at" TIMESTAMPTZ(6),
    "status" "lead_status" NOT NULL DEFAULT 'new',
    "assignee_user_id" UUID,
    "assignee_name" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "demo_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "contact_messages" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "work_email" TEXT NOT NULL,
    "company" TEXT,
    "country" TEXT,
    "employee_count_band" TEXT,
    "topic" TEXT NOT NULL DEFAULT 'general',
    "message" TEXT NOT NULL,
    "source_page" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "utm_term" TEXT,
    "utm_content" TEXT,
    "referrer" TEXT,
    "privacy_consent" BOOLEAN NOT NULL DEFAULT false,
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "consent_at" TIMESTAMPTZ(6),
    "status" "lead_status" NOT NULL DEFAULT 'new',
    "assignee_user_id" UUID,
    "assignee_name" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (IF NOT EXISTS)
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_rate_limit_overrides_tenant_id_key" ON "tenant_rate_limit_overrides"("tenant_id");
CREATE INDEX IF NOT EXISTS "platform_2fa_reset_requests_target_user_id_idx" ON "platform_2fa_reset_requests"("target_user_id");
CREATE INDEX IF NOT EXISTS "platform_2fa_reset_requests_requested_by_idx" ON "platform_2fa_reset_requests"("requested_by");
CREATE INDEX IF NOT EXISTS "platform_2fa_reset_requests_reviewed_by_idx" ON "platform_2fa_reset_requests"("reviewed_by");
CREATE INDEX IF NOT EXISTS "platform_2fa_reset_requests_status_idx" ON "platform_2fa_reset_requests"("status");
CREATE INDEX IF NOT EXISTS "platform_announcements_status_start_time_end_time_idx" ON "platform_announcements"("status", "start_time", "end_time");
CREATE INDEX IF NOT EXISTS "platform_announcements_audience_type_idx" ON "platform_announcements"("audience_type");
CREATE INDEX IF NOT EXISTS "platform_announcement_dismissals_tenant_id_user_id_idx" ON "platform_announcement_dismissals"("tenant_id", "user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "platform_announcement_dismissals_announcement_id_user_id_key" ON "platform_announcement_dismissals"("announcement_id", "user_id");
CREATE INDEX IF NOT EXISTS "platform_announcement_reads_tenant_id_user_id_idx" ON "platform_announcement_reads"("tenant_id", "user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "platform_announcement_reads_announcement_id_user_id_key" ON "platform_announcement_reads"("announcement_id", "user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "pending_signups_verification_token_hash_key" ON "pending_signups"("verification_token_hash");
CREATE INDEX IF NOT EXISTS "pending_signups_work_email_idx" ON "pending_signups"("work_email");
CREATE INDEX IF NOT EXISTS "pending_signups_desired_subdomain_idx" ON "pending_signups"("desired_subdomain");
CREATE INDEX IF NOT EXISTS "pending_signups_status_expires_at_idx" ON "pending_signups"("status", "expires_at");
CREATE INDEX IF NOT EXISTS "pending_signups_company_name_normalized_work_email_idx" ON "pending_signups"("company_name_normalized", "work_email");
CREATE INDEX IF NOT EXISTS "leads_work_email_idx" ON "leads"("work_email");
CREATE INDEX IF NOT EXISTS "leads_status_idx" ON "leads"("status");
CREATE INDEX IF NOT EXISTS "leads_country_idx" ON "leads"("country");
CREATE INDEX IF NOT EXISTS "leads_created_at_idx" ON "leads"("created_at");
CREATE INDEX IF NOT EXISTS "demo_requests_work_email_idx" ON "demo_requests"("work_email");
CREATE INDEX IF NOT EXISTS "demo_requests_status_idx" ON "demo_requests"("status");
CREATE INDEX IF NOT EXISTS "demo_requests_country_idx" ON "demo_requests"("country");
CREATE INDEX IF NOT EXISTS "demo_requests_created_at_idx" ON "demo_requests"("created_at");
CREATE INDEX IF NOT EXISTS "contact_messages_work_email_idx" ON "contact_messages"("work_email");
CREATE INDEX IF NOT EXISTS "contact_messages_status_idx" ON "contact_messages"("status");
CREATE INDEX IF NOT EXISTS "contact_messages_topic_idx" ON "contact_messages"("topic");
CREATE INDEX IF NOT EXISTS "contact_messages_created_at_idx" ON "contact_messages"("created_at");
CREATE INDEX IF NOT EXISTS "platform_audit_logs_tenant_id_idx" ON "platform_audit_logs"("tenant_id");

-- AddForeignKey (guarded)
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_rate_limit_overrides_tenant_id_fkey') THEN ALTER TABLE "tenant_rate_limit_overrides" ADD CONSTRAINT "tenant_rate_limit_overrides_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'platform_audit_logs_tenant_id_fkey') THEN ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'platform_2fa_reset_requests_target_user_id_fkey') THEN ALTER TABLE "platform_2fa_reset_requests" ADD CONSTRAINT "platform_2fa_reset_requests_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "platform_users"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'platform_2fa_reset_requests_requested_by_fkey') THEN ALTER TABLE "platform_2fa_reset_requests" ADD CONSTRAINT "platform_2fa_reset_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "platform_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'platform_2fa_reset_requests_reviewed_by_fkey') THEN ALTER TABLE "platform_2fa_reset_requests" ADD CONSTRAINT "platform_2fa_reset_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "platform_users"("id") ON DELETE SET NULL ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'platform_announcement_dismissals_announcement_id_fkey') THEN ALTER TABLE "platform_announcement_dismissals" ADD CONSTRAINT "platform_announcement_dismissals_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "platform_announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'platform_announcement_reads_announcement_id_fkey') THEN ALTER TABLE "platform_announcement_reads" ADD CONSTRAINT "platform_announcement_reads_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "platform_announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$;

-- RenameIndex (guarded)
DO $$
BEGIN
  IF to_regclass('public."idx_platform_incidents_severity"') IS NOT NULL AND to_regclass('public."platform_incidents_severity_idx"') IS NULL THEN
    ALTER INDEX "idx_platform_incidents_severity" RENAME TO "platform_incidents_severity_idx";
  END IF;
  IF to_regclass('public."idx_platform_incidents_started_at"') IS NOT NULL AND to_regclass('public."platform_incidents_started_at_idx"') IS NULL THEN
    ALTER INDEX "idx_platform_incidents_started_at" RENAME TO "platform_incidents_started_at_idx";
  END IF;
  IF to_regclass('public."idx_platform_incidents_status"') IS NOT NULL AND to_regclass('public."platform_incidents_status_idx"') IS NULL THEN
    ALTER INDEX "idx_platform_incidents_status" RENAME TO "platform_incidents_status_idx";
  END IF;
  IF to_regclass('public."idx_platform_incidents_subsystem"') IS NOT NULL AND to_regclass('public."platform_incidents_subsystem_idx"') IS NULL THEN
    ALTER INDEX "idx_platform_incidents_subsystem" RENAME TO "platform_incidents_subsystem_idx";
  END IF;
  IF to_regclass('public."tax_brackets_country_id_state_province_id_tax_year_effective_f_"') IS NOT NULL AND to_regclass('public."tax_brackets_country_id_state_province_id_tax_year_effectiv_idx"') IS NULL THEN
    ALTER INDEX "tax_brackets_country_id_state_province_id_tax_year_effective_f_" RENAME TO "tax_brackets_country_id_state_province_id_tax_year_effectiv_idx";
  END IF;
END $$;

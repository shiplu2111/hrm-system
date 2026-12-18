-- CreateEnum (idempotent)
DO $$ BEGIN
  CREATE TYPE "scheduled_report_frequency" AS ENUM ('daily', 'weekly', 'monthly', 'quarterly');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "scheduled_report_status" AS ENUM ('active', 'paused');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "wfh_request_status" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable scheduled_reports
CREATE TABLE IF NOT EXISTS "scheduled_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "report_id" VARCHAR(80) NOT NULL,
  "report_name" VARCHAR(200) NOT NULL,
  "category" VARCHAR(40) NOT NULL,
  "frequency" "scheduled_report_frequency" NOT NULL DEFAULT 'monthly',
  "format" VARCHAR(10) NOT NULL DEFAULT 'csv',
  "recipients" TEXT[],
  "next_run_at" TIMESTAMPTZ(6) NOT NULL,
  "last_run_at" TIMESTAMPTZ(6),
  "last_run_status" VARCHAR(40),
  "status" "scheduled_report_status" NOT NULL DEFAULT 'active',
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "scheduled_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "scheduled_reports_tenant_id_company_id_idx" ON "scheduled_reports"("tenant_id", "company_id");
CREATE INDEX IF NOT EXISTS "scheduled_reports_status_next_run_at_idx" ON "scheduled_reports"("status", "next_run_at");

DO $$ BEGIN
  ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable wfh_requests
CREATE TABLE IF NOT EXISTS "wfh_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE NOT NULL,
  "reason" TEXT,
  "status" "wfh_request_status" NOT NULL DEFAULT 'pending',
  "reviewed_by_id" UUID,
  "reviewed_at" TIMESTAMPTZ(6),
  "review_note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "wfh_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "wfh_requests_tenant_id_company_id_status_idx" ON "wfh_requests"("tenant_id", "company_id", "status");
CREATE INDEX IF NOT EXISTS "wfh_requests_employee_id_start_date_end_date_idx" ON "wfh_requests"("employee_id", "start_date", "end_date");

DO $$ BEGIN
  ALTER TABLE "wfh_requests" ADD CONSTRAINT "wfh_requests_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "wfh_requests" ADD CONSTRAINT "wfh_requests_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "wfh_requests" ADD CONSTRAINT "wfh_requests_employee_id_fkey"
    FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

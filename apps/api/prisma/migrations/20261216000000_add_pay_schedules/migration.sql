-- CreateEnum: pay_schedule_frequency
DO $$ BEGIN
    CREATE TYPE "pay_schedule_frequency" AS ENUM ('monthly', 'bi_weekly', 'weekly', 'semi_monthly');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum: pay_schedule_status
DO $$ BEGIN
    CREATE TYPE "pay_schedule_status" AS ENUM ('active', 'inactive');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable: pay_schedules
CREATE TABLE IF NOT EXISTS "pay_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "frequency" "pay_schedule_frequency" NOT NULL DEFAULT 'monthly',
    "cut_off_rule" VARCHAR(60) NOT NULL,
    "cut_off_day" SMALLINT,
    "payment_day_rule" VARCHAR(60) NOT NULL,
    "payment_day" SMALLINT,
    "currency" VARCHAR(3) NOT NULL,
    "auto_process" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "status" "pay_schedule_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "pay_schedules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pay_schedules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "pay_schedules_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "pay_schedules_tenant_id_idx" ON "pay_schedules"("tenant_id");
CREATE INDEX IF NOT EXISTS "pay_schedules_company_id_idx" ON "pay_schedules"("company_id");
CREATE INDEX IF NOT EXISTS "pay_schedules_tenant_id_company_id_status_idx" ON "pay_schedules"("tenant_id", "company_id", "status");

-- AlterTable: employees (add pay_schedule_id)
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "pay_schedule_id" UUID;
CREATE INDEX IF NOT EXISTS "employees_pay_schedule_id_idx" ON "employees"("pay_schedule_id");
DO $$ BEGIN
    ALTER TABLE "employees" ADD CONSTRAINT "employees_pay_schedule_id_fkey"
        FOREIGN KEY ("pay_schedule_id") REFERENCES "pay_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable: payroll_periods (add optional name, cut_off_date, pay_schedule_id)
ALTER TABLE "payroll_periods" ADD COLUMN IF NOT EXISTS "pay_schedule_id" UUID;
ALTER TABLE "payroll_periods" ADD COLUMN IF NOT EXISTS "name" VARCHAR(160);
ALTER TABLE "payroll_periods" ADD COLUMN IF NOT EXISTS "cut_off_date" DATE;
CREATE INDEX IF NOT EXISTS "payroll_periods_pay_schedule_id_idx" ON "payroll_periods"("pay_schedule_id");
DO $$ BEGIN
    ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_pay_schedule_id_fkey"
        FOREIGN KEY ("pay_schedule_id") REFERENCES "pay_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

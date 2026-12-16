-- Create enums safely (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AttendanceDeviceType') THEN
    CREATE TYPE "AttendanceDeviceType" AS ENUM ('laptop', 'mobile', 'tablet', 'terminal');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AttendanceDeviceStatus') THEN
    CREATE TYPE "AttendanceDeviceStatus" AS ENUM ('active', 'revoked');
  END IF;
END $$;

-- Create table safely (idempotent)
CREATE TABLE IF NOT EXISTS "attendance_devices" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "employee_id" UUID,
  "location_id" UUID,
  "device_name" VARCHAR(160) NOT NULL,
  "device_type" "AttendanceDeviceType" NOT NULL DEFAULT 'terminal',
  "device_identifier" VARCHAR(120),
  "device_token_encrypted" TEXT,
  "location_label" VARCHAR(160),
  "last_seen_at" TIMESTAMP(3),
  "suspicious" BOOLEAN NOT NULL DEFAULT false,
  "status" "AttendanceDeviceStatus" NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "attendance_devices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "attendance_devices_tenant_id_idx" ON "attendance_devices"("tenant_id");
CREATE INDEX IF NOT EXISTS "attendance_devices_company_id_idx" ON "attendance_devices"("company_id");
CREATE INDEX IF NOT EXISTS "attendance_devices_tenant_id_company_id_status_idx" ON "attendance_devices"("tenant_id", "company_id", "status");
CREATE INDEX IF NOT EXISTS "attendance_devices_employee_id_idx" ON "attendance_devices"("employee_id");
CREATE INDEX IF NOT EXISTS "attendance_devices_location_id_idx" ON "attendance_devices"("location_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attendance_devices_tenant_id_fkey'
  ) THEN
    ALTER TABLE "attendance_devices"
      ADD CONSTRAINT "attendance_devices_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attendance_devices_company_id_fkey'
  ) THEN
    ALTER TABLE "attendance_devices"
      ADD CONSTRAINT "attendance_devices_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attendance_devices_employee_id_fkey'
  ) THEN
    ALTER TABLE "attendance_devices"
      ADD CONSTRAINT "attendance_devices_employee_id_fkey"
      FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attendance_devices_location_id_fkey'
  ) THEN
    ALTER TABLE "attendance_devices"
      ADD CONSTRAINT "attendance_devices_location_id_fkey"
      FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "attendance_capture_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "channels_json" JSONB NOT NULL,
  "single_device_policy" BOOLEAN NOT NULL DEFAULT true,
  "block_mock_location" BOOLEAN NOT NULL DEFAULT true,
  "require_selfie_global" BOOLEAN NOT NULL DEFAULT true,
  "offline_sync_allowed" BOOLEAN NOT NULL DEFAULT true,
  "biometric_threshold_pct" INTEGER NOT NULL DEFAULT 92,
  "qr_expiry_seconds" INTEGER NOT NULL DEFAULT 15,
  "gps_tolerance_meters" INTEGER NOT NULL DEFAULT 25,
  "updated_by" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendance_capture_policies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "attendance_capture_policies_company_id_key" ON "attendance_capture_policies"("company_id");
CREATE INDEX IF NOT EXISTS "attendance_capture_policies_tenant_id_idx" ON "attendance_capture_policies"("tenant_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attendance_capture_policies_tenant_id_fkey'
  ) THEN
    ALTER TABLE "attendance_capture_policies"
      ADD CONSTRAINT "attendance_capture_policies_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attendance_capture_policies_company_id_fkey'
  ) THEN
    ALTER TABLE "attendance_capture_policies"
      ADD CONSTRAINT "attendance_capture_policies_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

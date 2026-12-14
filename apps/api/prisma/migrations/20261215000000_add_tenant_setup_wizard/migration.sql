-- Add first-time company setup wizard tracking on tenants.
-- Existing active tenants keep setup_completed = true; newly provisioned tenants start with setup_completed = false.
ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "setup_completed" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "setup_state" JSONB;

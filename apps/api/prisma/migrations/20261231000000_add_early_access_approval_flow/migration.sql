-- Add pending_approval and rejected states to pending_signup_status enum
ALTER TYPE "pending_signup_status" ADD VALUE IF NOT EXISTS 'pending_approval';
ALTER TYPE "pending_signup_status" ADD VALUE IF NOT EXISTS 'rejected';

-- Add Early Access employee count band and admin review columns to pending_signups
ALTER TABLE "pending_signups"
  ADD COLUMN IF NOT EXISTS "employee_count_band" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "reviewed_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "reviewed_by" UUID,
  ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "admin_notes" TEXT;

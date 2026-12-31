-- Track 15-day / 7-day / 1-day pre-expiry reminder notifications idempotently
ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "trial_reminder_sent_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "trial_reminder_milestone" INTEGER;

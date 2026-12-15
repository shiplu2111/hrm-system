-- Add optional Firebase/In-App push broadcast support to platform announcements
ALTER TABLE "platform_announcements"
  ADD COLUMN IF NOT EXISTS "send_push" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "push_sent_at" TIMESTAMP(3);

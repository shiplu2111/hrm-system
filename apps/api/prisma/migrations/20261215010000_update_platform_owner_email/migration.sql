-- Rename default seeded Platform Owner email to shiplujs2111@gmail.com
-- Safe & idempotent: preserves user UUID, password hash, TOTP secret, and audit log links.
UPDATE "platform_users"
SET "email" = 'shiplujs2111@gmail.com'
WHERE "email" = 'platform.owner@cmsnbd.com'
  AND NOT EXISTS (
    SELECT 1 FROM "platform_users" WHERE "email" = 'shiplujs2111@gmail.com'
  );

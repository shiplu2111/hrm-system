-- Backfill Talent, Employee Experience, and Contractors permissions for existing Company Owner roles
INSERT INTO "permissions" ("id", "role_id", "module", "action", "created_at", "updated_at")
SELECT
  gen_random_uuid(),
  r."id",
  m.module,
  a.action::"permission_action",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('recruitment'),
    ('performance'),
    ('training'),
    ('employee_relations'),
    ('engagement'),
    ('health_safety'),
    ('contractors')
) AS m(module)
CROSS JOIN (
  VALUES
    ('view'),
    ('create'),
    ('edit'),
    ('delete'),
    ('approve'),
    ('finalize')
) AS a(action)
WHERE r."name" = 'Company Owner'
ON CONFLICT ("role_id", "module", "action") DO NOTHING;

-- Backfill Talent & Employee Experience permissions for existing HR Admin roles
INSERT INTO "permissions" ("id", "role_id", "module", "action", "created_at", "updated_at")
SELECT
  gen_random_uuid(),
  r."id",
  m.module,
  a.action::"permission_action",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('recruitment'),
    ('performance'),
    ('training'),
    ('employee_relations'),
    ('engagement'),
    ('health_safety')
) AS m(module)
CROSS JOIN (
  VALUES
    ('view'),
    ('create'),
    ('edit'),
    ('approve')
) AS a(action)
WHERE r."name" = 'HR Admin'
ON CONFLICT ("role_id", "module", "action") DO NOTHING;

-- Backfill Recruitment permissions for existing Recruiter roles
INSERT INTO "permissions" ("id", "role_id", "module", "action", "created_at", "updated_at")
SELECT
  gen_random_uuid(),
  r."id",
  'recruitment',
  a.action::"permission_action",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('view'),
    ('create'),
    ('edit'),
    ('approve')
) AS a(action)
WHERE r."name" = 'Recruiter'
ON CONFLICT ("role_id", "module", "action") DO NOTHING;

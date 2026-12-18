-- Build 2.0C: Academic Permission Catalog
-- Insert academic structure permission keys and grant to system roles.

-- A. Insert permission rows (idempotent via ON CONFLICT DO NOTHING on key UNIQUE)
INSERT INTO permissions (key, resource, action, description)
VALUES
  ('academics.read', 'academics', 'read', 'Read academic structure'),
  ('academics.manage', 'academics', 'manage', 'Manage academic structure')
ON CONFLICT (key) DO NOTHING;

-- B. Grant to teacher: academics.read
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.key = 'teacher' AND p.key = 'academics.read'
ON CONFLICT DO NOTHING;

-- C. Grant to admin: academics.read + academics.manage
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.key = 'admin' AND p.key IN ('academics.read', 'academics.manage')
ON CONFLICT DO NOTHING;

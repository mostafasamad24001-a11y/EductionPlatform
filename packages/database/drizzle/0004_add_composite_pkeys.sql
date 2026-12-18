-- Corrective migration: Add missing composite primary keys
-- These constraints were defined in Drizzle schema but not generated in migration 0000.
-- They are required for ON CONFLICT DO NOTHING to work correctly in seed operations.

ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_id");
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_pkey" PRIMARY KEY ("membership_id", "role_id");

ALTER TABLE "application_users" ADD CONSTRAINT "application_users_preferred_language_check" CHECK ("preferred_language" IN ('ar', 'en'));
ALTER TABLE "application_users" ADD CONSTRAINT "application_users_status_check" CHECK ("status" IN ('invited', 'active', 'suspended', 'deactivated'));
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_status_check" CHECK ("status" IN ('active', 'suspended', 'archived'));
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_slug_format_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "institution_memberships" ADD CONSTRAINT "institution_memberships_status_check" CHECK ("status" IN ('invited', 'active', 'suspended', 'archived'));
ALTER TABLE "platform_administrators" ADD CONSTRAINT "platform_administrators_status_check" CHECK ("status" IN ('active', 'revoked'));

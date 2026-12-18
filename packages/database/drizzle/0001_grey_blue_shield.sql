DROP INDEX "application_users_email_uidx";--> statement-breakpoint
ALTER TABLE "application_users" ALTER COLUMN "auth_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "application_users" ALTER COLUMN "preferred_language" SET NOT NULL;
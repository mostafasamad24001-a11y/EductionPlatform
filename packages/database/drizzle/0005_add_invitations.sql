-- Migration 0005: Add invitations table for membership-bound invitation lifecycle.
-- Invitation targets exactly ONE membership via membership_id.
-- Token stored as SHA-256 hash only; raw token never persisted.
-- One pending invitation per membership enforced by partial unique index.

CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"membership_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"consumed_by_auth_user_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_status_check" CHECK ("status" IN ('pending', 'consumed', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_membership_id_institution_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."institution_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_membership_id_institution_memberships_id_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."institution_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_hash_idx" ON "invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_pending_per_membership_idx" ON "invitations" ("membership_id") WHERE "status" = 'pending';

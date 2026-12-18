CREATE TABLE "content_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"content_type" text NOT NULL,
	"external_url" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"updated_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_items_type_check" CHECK ("content_items"."content_type" IN ('file','url')),
	CONSTRAINT "content_items_status_check" CHECK ("content_items"."status" IN ('draft','published','archived')),
	CONSTRAINT "content_items_type_url_check" CHECK (("content_items"."content_type" = 'url' AND "content_items"."external_url" IS NOT NULL) OR ("content_items"."content_type" = 'file' AND "content_items"."external_url" IS NULL)),
	CONSTRAINT "content_items_title_length_check" CHECK (char_length(btrim("content_items"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "content_items_url_length_check" CHECK ("content_items"."external_url" IS NULL OR char_length("content_items"."external_url") <= 2048)
);
--> statement-breakpoint
CREATE TABLE "content_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"content_item_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"storage_state" text DEFAULT 'pending_upload' NOT NULL,
	"upload_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_attachments_state_check" CHECK ("content_attachments"."storage_state" IN ('pending_upload','ready','cleanup_pending')),
	CONSTRAINT "content_attachments_byte_size_check" CHECK ("content_attachments"."byte_size" > 0 AND "content_attachments"."byte_size" <= 52428800),
	CONSTRAINT "content_attachments_filename_length_check" CHECK (char_length(btrim("content_attachments"."original_filename")) BETWEEN 1 AND 255),
	CONSTRAINT "content_attachments_object_key_length_check" CHECK (char_length("content_attachments"."object_key") BETWEEN 1 AND 1024)
);
--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_institution_offering_id_unique" UNIQUE ("institution_id","subject_offering_id","id");--> statement-breakpoint
ALTER TABLE "content_attachments" ADD CONSTRAINT "content_attachments_institution_item_unique" UNIQUE ("institution_id","content_item_id");--> statement-breakpoint
ALTER TABLE "content_attachments" ADD CONSTRAINT "content_attachments_object_key_unique" UNIQUE ("object_key");--> statement-breakpoint
ALTER TABLE "content_attachments" ADD CONSTRAINT "content_attachments_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_attachments" ADD CONSTRAINT "content_attachments_institution_item_fk" FOREIGN KEY ("institution_id","subject_offering_id","content_item_id") REFERENCES "public"."content_items"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_institution_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id") REFERENCES "public"."subject_offerings"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_institution_creator_fk" FOREIGN KEY ("institution_id","created_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_institution_updater_fk" FOREIGN KEY ("institution_id","updated_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "content_items_institution_offering_status_idx" ON "content_items" USING btree ("institution_id","subject_offering_id","status");--> statement-breakpoint
CREATE INDEX "content_items_institution_offering_created_id_idx" ON "content_items" USING btree ("institution_id","subject_offering_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);

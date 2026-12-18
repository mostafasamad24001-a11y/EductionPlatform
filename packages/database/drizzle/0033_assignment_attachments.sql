CREATE TABLE "assignment_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"file_key" text NOT NULL,
	"institution_id" uuid NOT NULL,
	"position" integer NOT NULL DEFAULT 0,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_attachments_assignment_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE restrict ON UPDATE no action,
	CONSTRAINT "assignment_attachments_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE restrict ON UPDATE no action,
	CONSTRAINT "assignment_attachments_position_check" CHECK ("position" >= 0),
	CONSTRAINT "assignment_attachments_assignment_position_unique" UNIQUE ("assignment_id","position")
);
--> statement-breakpoint
CREATE INDEX "assignment_attachments_assignment_id_idx" ON "assignment_attachments" USING btree ("assignment_id");
--> statement-breakpoint
CREATE INDEX "assignment_attachments_institution_id_idx" ON "assignment_attachments" USING btree ("institution_id");
--> statement-breakpoint
CREATE INDEX "assignment_attachments_assignment_position_idx" ON "assignment_attachments" USING btree ("assignment_id","position");
CREATE UNIQUE INDEX "offering_enrollments_institution_offering_id_unique" ON "offering_enrollments" USING btree ("institution_id","subject_offering_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_sessions_institution_offering_id_unique" ON "scheduled_sessions" USING btree ("institution_id","subject_offering_id","id");--> statement-breakpoint
CREATE TABLE "attendance_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"subject_offering_id" uuid NOT NULL,
	"scheduled_session_id" uuid NOT NULL,
	"offering_enrollment_id" uuid NOT NULL,
	"status" text NOT NULL,
	"recorded_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_records_status_check" CHECK ("attendance_records"."status" IN ('present', 'absent', 'late', 'excused'))
);
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_institution_session_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id","scheduled_session_id") REFERENCES "public"."scheduled_sessions"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_institution_enrollment_offering_fk" FOREIGN KEY ("institution_id","subject_offering_id","offering_enrollment_id") REFERENCES "public"."offering_enrollments"("institution_id","subject_offering_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_institution_recorder_fk" FOREIGN KEY ("institution_id","recorded_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_records_institution_id_unique" ON "attendance_records" USING btree ("institution_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_records_session_enrollment_unique" ON "attendance_records" USING btree ("institution_id","scheduled_session_id","offering_enrollment_id");--> statement-breakpoint
CREATE INDEX "attendance_records_enrollment_session_idx" ON "attendance_records" USING btree ("institution_id","offering_enrollment_id","scheduled_session_id");--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."key" = 'student'
  AND p."key" = 'attendance.read'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

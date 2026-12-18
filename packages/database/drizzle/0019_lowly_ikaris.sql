CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"title" varchar(255) NOT NULL,
	"body" text NOT NULL,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"visibility" varchar(20) DEFAULT 'all' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcements_status_check" CHECK ("announcements"."status" in ('draft', 'published', 'archived')),
	CONSTRAINT "announcements_visibility_check" CHECK ("announcements"."visibility" in ('all', 'students', 'teachers', 'parents'))
);
--> statement-breakpoint
CREATE INDEX "announcements_institution_status_idx" ON "announcements" USING btree ("institution_id","status");--> statement-breakpoint
CREATE INDEX "announcements_institution_published_idx" ON "announcements" USING btree ("institution_id","published_at");--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_author_fk" FOREIGN KEY ("author_id") REFERENCES "public"."institution_memberships"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- V1 permission data: announcements.read + announcements.manage
INSERT INTO permissions (key, resource, action, description)
VALUES
  ('announcements.read', 'announcements', 'read', 'Read announcements'),
  ('announcements.manage', 'announcements', 'manage', 'Manage announcements')
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
-- V1 role-mapping data: student +1, teacher +1, admin +2
-- A. Grant to student: announcements.read
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.key = 'student' AND p.key = 'announcements.read'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- B. Grant to teacher: announcements.read
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.key = 'teacher' AND p.key = 'announcements.read'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- C. Grant to admin: announcements.read + announcements.manage
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.key = 'admin' AND p.key IN ('announcements.read', 'announcements.manage')
ON CONFLICT DO NOTHING;
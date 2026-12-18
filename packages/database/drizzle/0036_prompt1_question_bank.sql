-- 0036_prompt1_question_bank.sql
-- PHASE 6 PROMPT 1: Question Bank Foundation
-- Establishes institution-scoped logical Question identity + immutable Question Versions
-- without breaking existing Assessment V1 behavior or historical Attempt evidence.

-- ---------------------------------------------------------------------------
-- 1. LOGICAL QUESTION IDENTITY (institution-scoped, not platform-global)
--    A logical Question represents reusable authoring identity.
--    Each question belongs to one Institution. Platform Admin does not implicitly
--    own a tenant Question Bank.
-- ---------------------------------------------------------------------------

CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id") ON DELETE restrict NOT NULL,
	"question_type" text NOT NULL,
	"created_by_membership_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- P10 (Phase-8 closure) repair: the original inline single-column
	-- REFERENCES ("institution_id","id") was rejected by PostgreSQL (1 vs 2
	-- columns) and this migration had never been applied to any database.
	-- Now the table-level composite FK exactly as declared in
	-- src/schema/questions.ts (questions_created_by_membership_fk).
	CONSTRAINT "questions_created_by_membership_fk" FOREIGN KEY ("institution_id","created_by_membership_id") REFERENCES "public"."institution_memberships"("institution_id","id") ON DELETE set null
);
--> statement-breakpoint

COMMENT ON TABLE "questions" IS 'Logical reusable Question identity. Institution-scoped. One Question per institution-owned authoring. Not platform-global. Platform Admin does not implicitly own tenant Question Bank.';

--> statement-breakpoint

CREATE INDEX "questions_institution_id_idx" ON "questions" USING btree ("institution_id");
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 2. IMMUTABLE QUESTION VERSIONS
--    Each version is immutable once created. Version number is server-generated.
--    Editing creates a new version; old versions remain. Deleting a logical
--    Question must not delete historically referenced versions.
-- ---------------------------------------------------------------------------

CREATE TABLE "question_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL REFERENCES "public"."questions"("id") ON DELETE cascade NOT NULL,
	"version_number" integer NOT NULL DEFAULT 1 CHECK ("version_number" >= 1) NOT NULL,
	"question_type" text NOT NULL,
	"text" text NOT NULL,
	"points" numeric(8,2) NOT NULL CHECK ("points" >= 0.01 AND "points" <= 1000.00),
	"correct_boolean" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	UNIQUE ("question_id", "version_number")
);
--> statement-breakpoint

COMMENT ON TABLE "question_versions" IS 'Immutable question content version. Never mutated after creation. Server-generated version number. Editing creates new version; old versions remain. Deleting logical Question must not delete historically referenced versions. Version rows are relationally queryable. Do not store every edit as opaque JSON event.';

--> statement-breakpoint

CREATE INDEX "question_versions_question_id_idx" ON "question_versions" USING btree ("question_id");
--> statement-breakpoint

CREATE INDEX "question_versions_question_version_idx" ON "question_versions" USING btree ("question_id", "version_number");
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 3. ASSESSMENT QUESTIONS — ADD question_version_id REFERENCE
--    Existing rows get NULL (backward-compatible: their own fields remain authoritative).
--    New rows may reference an exact question_version, pinning the semantics
--    used at assessment composition time. When set, the assessment_question's
--    own text/points/correct_boolean are consistent with the referenced version.
-- ---------------------------------------------------------------------------

ALTER TABLE "assessment_questions" ADD COLUMN "question_version_id" uuid REFERENCES "public"."question_versions"("id") ON DELETE set null;

--> statement-breakpoint

COMMENT ON COLUMN "assessment_questions"."question_version_id" IS 'If set, references the exact immutable Question Version that defines this assessment question''s content semantics. When NULL, the assessment_question''s own text/points/correct_boolean fields are the authoritative source (backward compatibility for existing assessments). New assessments should set this to pin the version used.';

--> statement-breakpoint

CREATE INDEX "assessment_questions_question_version_id_idx" ON "assessment_questions" USING btree ("question_version_id");
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 4. RLS POLICIES for new tables
--    Tenant A cannot SELECT/INSERT/UPDATE/DELETE Tenant B Questions or Versions.
--    Direct Institution ownership where possible. Transitive ownership for child tables.
-- ---------------------------------------------------------------------------

-- Questions: institution-owned, direct RLS will be applied via policy files
-- Question versions: belong to a Question, which is institution-owned

-- ---------------------------------------------------------------------------
-- 5. NOTES for future prompts
--    - Prompt 2 will complete Assessment composition layer (placement model,
--      order/points/semantics per assessment).
--    - Prompt 3 will complete Question Bank CRUD (create/read/edit/archive).
--    - Question create API and RLS policies will be refined in Prompt 2+.
--    - Historical Attempt integrity is preserved: existing assessment_questions
--      rows are never mutated; question_version_id is NULL by default for
--      existing assessments, so retroactive editing does not change historical
--      Attempt scoring semantics.
-- ---------------------------------------------------------------------------
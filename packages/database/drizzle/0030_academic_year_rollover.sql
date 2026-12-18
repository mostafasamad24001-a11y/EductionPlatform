-- Academic Year Rollover History (Phase 4 Prompt 2)
-- Persisted rollover execution records for idempotency and audit trail

-- 1. Create rollover history table
CREATE TABLE "academic_year_rollovers" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "institution_id" uuid NOT NULL,
    "source_academic_year_id" uuid NOT NULL,
    "destination_academic_year_id" uuid NOT NULL,
    "status" text NOT NULL CHECK ("status" IN ('running', 'completed', 'failed')),
    "initiated_by_user_id" uuid NOT NULL,
    "started_at" timestamp with time zone DEFAULT now() NOT NULL,
    "completed_at" timestamp with time zone,
    "summary" jsonb NOT NULL DEFAULT '{}',
    "error" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "academic_year_rollovers_institution_fk" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE RESTRICT,
    CONSTRAINT "academic_year_rollovers_source_year_fk" FOREIGN KEY ("institution_id", "source_academic_year_id") REFERENCES "academic_years"("institution_id", "id") ON DELETE RESTRICT,
    CONSTRAINT "academic_year_rollovers_destination_year_fk" FOREIGN KEY ("institution_id", "destination_academic_year_id") REFERENCES "academic_years"("institution_id", "id") ON DELETE RESTRICT,
    CONSTRAINT "academic_year_rollovers_unique_execution" UNIQUE ("source_academic_year_id", "destination_academic_year_id")
);

-- 2. Add indexes
CREATE INDEX "academic_year_rollovers_institution_idx" ON "academic_year_rollovers" ("institution_id");
CREATE INDEX "academic_year_rollovers_source_year_idx" ON "academic_year_rollovers" ("source_academic_year_id");
CREATE INDEX "academic_year_rollovers_destination_year_idx" ON "academic_year_rollovers" ("destination_academic_year_id");
CREATE INDEX "academic_year_rollovers_status_idx" ON "academic_year_rollovers" ("status");

-- 3. RLS Policies (Direct Tenant pattern) - using unquoted function calls
ALTER TABLE "academic_year_rollovers" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "academic_year_rollovers_tenant_select" ON "academic_year_rollovers"
    FOR SELECT TO PUBLIC
    USING ("institution_id" = app_security.validated_membership_institution());

CREATE POLICY "academic_year_rollovers_tenant_insert" ON "academic_year_rollovers"
    FOR INSERT TO PUBLIC
    WITH CHECK ("institution_id" = app_security.validated_membership_institution());

CREATE POLICY "academic_year_rollovers_tenant_update" ON "academic_year_rollovers"
    FOR UPDATE TO PUBLIC
    USING ("institution_id" = app_security.validated_membership_institution())
    WITH CHECK ("institution_id" = app_security.validated_membership_institution());

CREATE POLICY "academic_year_rollovers_tenant_delete" ON "academic_year_rollovers"
    FOR DELETE TO PUBLIC
    USING ("institution_id" = app_security.validated_membership_institution());

-- 4. Grant PUBLIC execute on the helper function (ensure it's granted)
GRANT EXECUTE ON FUNCTION app_security.validated_membership_institution() TO PUBLIC;

-- 5. Add to audit log action check constraint (handled in migration 0028)
-- No action needed here - academic_year.rollover.completed added in migration 0028
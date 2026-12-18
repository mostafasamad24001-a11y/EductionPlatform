-- Academic Year Lifecycle Foundation (Phase 4 Prompt 1)
-- Adds explicit lifecycle status (UPCOMING/CURRENT/CLOSED) to academic_years
-- Enforces at most one CURRENT year per institution via partial unique index
-- Keeps existing `status` (active/archived) for soft-delete semantics

-- 1. Clean up any partial state from previous failed attempts
ALTER TABLE "academic_years" DROP COLUMN IF EXISTS "lifecycle_status";
DROP TYPE IF EXISTS academic_year_lifecycle_status;

-- 2. Create new enum type for lifecycle status
CREATE TYPE academic_year_lifecycle_status AS ENUM ('upcoming', 'current', 'closed');

-- 3. Add lifecycle_status column to academic_years
-- Default: 'upcoming' for new years
ALTER TABLE "academic_years"
    ADD COLUMN "lifecycle_status" academic_year_lifecycle_status NOT NULL DEFAULT 'upcoming';

-- 3. Backfill existing academic_years with derived lifecycle status
-- Use institution timezone to determine "today" for each institution
-- For each institution, determine which year contains the current local date
-- Simplified backfill using server date (will be corrected by application logic with proper timezone handling)
UPDATE "academic_years"
SET "lifecycle_status" = CASE
    WHEN "end_date" < CURRENT_DATE THEN 'closed'::academic_year_lifecycle_status
    WHEN "start_date" > CURRENT_DATE THEN 'upcoming'::academic_year_lifecycle_status
    ELSE 'current'::academic_year_lifecycle_status
END;

-- 4. Ensure at most one CURRENT year per institution
-- Add partial unique index for lifecycle_status = 'current'
CREATE UNIQUE INDEX "academic_years_institution_one_current"
    ON "academic_years" ("institution_id")
    WHERE "lifecycle_status" = 'current';

-- 5. Update institution_configs.default_academic_year_id FK to require lifecycle_status = 'current'
-- Add a trigger to prevent setting a non-CURRENT year as default
CREATE OR REPLACE FUNCTION "app_security"."ensure_default_year_is_current"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NEW."default_academic_year_id" IS NOT NULL AND NEW."default_academic_year_id" IS DISTINCT FROM OLD."default_academic_year_id" THEN
        IF NOT EXISTS (
            SELECT 1 FROM "public"."academic_years"
            WHERE "id" = NEW."default_academic_year_id"
              AND "institution_id" = NEW."institution_id"
              AND "lifecycle_status" = 'current'::academic_year_lifecycle_status
        ) THEN
            RAISE EXCEPTION 'default_academic_year_id must reference a year with lifecycle_status = current';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "institution_configs_default_year_current" ON "institution_configs";
CREATE TRIGGER "institution_configs_default_year_current"
    BEFORE UPDATE OF "default_academic_year_id" ON "institution_configs"
    FOR EACH ROW
    EXECUTE FUNCTION "app_security"."ensure_default_year_is_current"();

-- 6. Add check constraint: lifecycle_status must be consistent with status
-- An 'archived' year cannot be 'current'
ALTER TABLE "academic_years"
    ADD CONSTRAINT "academic_years_lifecycle_status_archived_check"
    CHECK (NOT ("status" = 'archived' AND "lifecycle_status" = 'current'));

-- 7. Add index for lifecycle_status queries
CREATE INDEX "academic_years_institution_lifecycle_status_idx"
    ON "academic_years" ("institution_id", "lifecycle_status");
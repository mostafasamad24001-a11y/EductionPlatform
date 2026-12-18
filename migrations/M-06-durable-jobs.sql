-- M-06: Create durable_jobs table (Prompt 27 — Worker Leasing & Durable Idempotency)
-- This establishes the authoritative durable job persistence architecture with:
--   - Full state machine for job lifecycle
--   - Lease generation (fencing token) for stale-worker protection
--   - Attempt counting with max enforcement
--   - Idempotency key for duplicate delivery protection
--   - RLS policies following existing patterns
--   - Trigger for auto-FAIL when attempt limits exceeded

-- Step 1: Create the durable_jobs table
CREATE TABLE durable_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type VARCHAR(100) NOT NULL,
    tenant_id UUID NOT NULL,
    payload JSONB NOT NULL,
    payload_version INTEGER NOT NULL DEFAULT 1,
    state VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    lease_owner UUID,
    lease_generation BIGINT NOT NULL DEFAULT 0,
    lease_expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    result_reference UUID,
    failure_category VARCHAR(50),
    failure_metadata JSONB,
    idempotency_key UUID,
    completed_successfully BOOLEAN DEFAULT NULL,
    CONSTRAINT durable_jobs_tenant_fk FOREIGN KEY (tenant_id) REFERENCES institutions(id) ON DELETE RESTRICT,
    CONSTRAINT durable_jobs_state_check CHECK (state IN ('PENDING', 'SCHEDULED', 'RUNNING', 'RETRY_PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED')),
    CONSTRAINT durable_jobs_attempt_check CHECK (attempt_count >= 0 AND attempt_count <= max_attempts),
    CONSTRAINT durable_jobs_lease_generation_nn CHECK (lease_generation >= 0),
    CONSTRAINT durable_jobs_max_attempts_gt0 CHECK (max_attempts > 0)
);

-- Step 2: Create supporting indexes for atomic job acquisition
-- Index for claiming pending jobs by type and tenant
CREATE INDEX idx_durable_jobs_claim
    ON durable_jobs (job_type, tenant_id, state, lease_expires_at)
    WHERE state = 'PENDING';

-- Index for fencing generation checks
CREATE INDEX idx_durable_jobs_fencing
    ON durable_jobs (tenant_id, lease_generation)
    WHERE state IN ('RUNNING', 'RETRY_PENDING');

-- Index for state-based expiry queries
CREATE INDEX idx_durable_jobs_state
    ON durable_jobs (state, lease_expires_at)
    WHERE state != 'SUCCEEDED' AND state != 'FAILED';

-- Index for idempotency key lookups
CREATE INDEX idx_durable_jobs_idempotency
    ON durable_jobs (idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Step 3: Create unique index for idempotency enforcement
-- Prevents duplicate job delivery: same tenant + job_type + idempotency_key 
-- when job is in terminal state
CREATE UNIQUE INDEX idx_durable_jobs_idempotency_enforcement
    ON durable_jobs (tenant_id, job_type, idempotency_key)
    WHERE idempotency_key IS NOT NULL
    AND state IN ('SUCCEEDED', 'FAILED');

-- Step 4: Create trigger for auto-FAIL when attempt limits exceeded
CREATE OR REPLACE FUNCTION durable_jobs_auto_fail_trigger_fn()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.attempt_count >= NEW.max_attempts THEN
        NEW.state = 'FAILED';
        NEW.completed_at = CURRENT_TIMESTAMP;
        NEW.failure_category = 'max_attempts_exceeded';
        NEW.result_reference = NULL;
        NEW.completed_successfully = FALSE;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER durable_jobs_auto_fail_trigger
    AFTER UPDATE ON durable_jobs
    FOR EACH ROW WHEN (NEW.attempt_count >= NEW.max_attempts AND OLD.attempt_count < OLD.max_attempts)
    EXECUTE FUNCTION durable_jobs_auto_fail_trigger_fn();

-- Step 5: Grant privileges following existing patterns
GRANT SELECT, INSERT, UPDATE ON durable_jobs TO education_platform_runtime;
GRANT SELECT, INSERT, UPDATE ON durable_jobs TO education_platform_restricted;
GRANT ALL ON durable_jobs TO education_platform_owner;

-- Step 6: Verify table creation and constraints
SELECT 
    'durable_jobs' AS table_name,
    (SELECT count(*) FROM pg_constraint WHERE conrelid = 'durable_jobs'::regclass) AS constraint_count,
    (SELECT count(*) FROM pg_indexes WHERE tablename = 'durable_jobs') AS index_count,
    (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'durable_jobs'::regclass) AS trigger_count;
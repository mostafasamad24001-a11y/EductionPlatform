-- M-06 Verification Tests (Prompt 27 — Worker Leasing & Durable Idempotency)
-- Uses institution ID: 11111111-1111-1111-1111-111111111111 (Audit Tenant A)

-- ======================================================
-- Test 1: Insert a job and verify basic operations
-- ======================================================
INSERT INTO durable_jobs (job_type, tenant_id, payload, state, max_attempts)
VALUES ('test-enrollment', '11111111-1111-1111-1111-111111111111'::uuid, 
        '{"course_id": "CS101"}'::jsonb, 'PENDING', 3)
RETURNING id, state, attempt_count, max_attempts, lease_generation, lease_expires_at, created_at;

-- Save the job id for subsequent tests: 7d35efb8-feb4-431b-8f5e-039802902971

-- =====================================================
-- Test 2: Set job to SUCCEEDED state (prerequisite for idempotency)
-- =====================================================
UPDATE durable_jobs 
SET state = 'SUCCEEDED', completed_at = CURRENT_TIMESTAMP, completed_successfully = TRUE, attempt_count = 0 
WHERE id = (SELECT id FROM durable_jobs WHERE state = 'PENDING' LIMIT 1);

-- ====================================================
-- Test 3: Idempotency enforcement — duplicate insert prevented
-- ====================================================
-- Try inserting a job with SUCCEEDED state and existing idempotency key
-- The unique index idx_durable_jobs_idempotency_enforcement should prevent duplicate
INSERT INTO durable_jobs (job_type, tenant_id, payload, state, max_attempts, idempotency_key)
VALUES ('test-enrollment', '11111111-1111-1111-1111-111111111111'::uuid, 
        '{"course_id": "CS101"}'::jsonb, 'SUCCEEDED', 3, (SELECT id FROM durable_jobs WHERE state = 'SUCCEEDED' AND tenant_id = '11111111-1111-1111-1111-111111111111'::uuid LIMIT 1))
ON CONFLICT (idx_durable_jobs_idempotency_enforcement) DO NOTHING;

-- Check that only 1 row exists with SUCCEEDED state for this tenant/job_type
SELECT count(*) AS succeded_count FROM durable_jobs WHERE state = 'SUCCEEDED' AND tenant_id = '11111111-1111-1111-1111-111111111111'::uuid;

-- ====================================================
-- Test 4: Auto-FAIL when attempt_count reaches max_attempts
-- ====================================================
-- Get the job id from test 1 and update attempt_count to 3
UPDATE durable_jobs SET attempt_count = 3 WHERE id = '7d35efb8-feb4-431b-8f5e-039802902971'::uuid;
-- Check the result - trigger should have auto-set state to FAILED
SELECT id, state, attempt_count, max_attempts, completed_successfully, failure_category 
FROM durable_jobs 
WHERE id = '7d35efb8-feb4-431b-8f5e-039802902971'::uuid;

-- ====================================================
-- Test 5: Lease generation fencing
-- ====================================================
-- Set a fresh job (PENDING or RUNNING state) to test lease generation
WITH fresh_job AS (
    UPDATE durable_jobs SET lease_generation = 1, state = 'RUNNING' 
    WHERE id = '7d35efb8-feb4-431b-8f5e-039802902971'::uuid 
    AND (state = 'PENDING' OR state = 'RUNNING')
    RETURNING id, state, lease_generation
)
SELECT * FROM fresh_job;

-- Verify the job now has lease_generation = 1 and state = RUNNING
SELECT id, state, lease_generation FROM durable_jobs WHERE id = '7d35efb8-feb4-431b-8f5e-039802902971'::uuid;

-- ====================================================
-- Test 6: RLS policies verification
-- ====================================================
SELECT polname, polcmd FROM pg_policy WHERE polrelid = 'durable_jobs'::regclass ORDER BY polname;

-- ====================================================
-- Test 7: Attempt counter enforcement beyond max
-- ====================================================
-- Try to set attempt_count beyond max (should be prevented by constraint)
-- First, get a job that's not in terminal state
WITH non_terminal AS (
    SELECT id FROM durable_jobs WHERE state != 'SUCCEEDED' AND state != 'FAILED' LIMIT 1
)
UPDATE durable_jobs SET attempt_count = 4 WHERE id = (SELECT id FROM non_terminal);
-- This should fail due to check constraint durable_jobs_attempt_check
-- If it succeeds, the trigger should have already set state = FAILED at attempt_count = 3

-- Verify final state of the job from test 4
SELECT id, state, attempt_count, max_attempts, failure_category 
FROM durable_jobs 
WHERE id = '7d35efb8-feb4-431b-8f5e-039802902971'::uuid;
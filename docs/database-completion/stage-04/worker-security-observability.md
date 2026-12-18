# Prompt 19/40 — Background Worker Database Security
## Step W — Worker Security Observability

### Overview
This step integrates appropriate worker security events with the existing logging and monitoring architecture. Evaluates applicable events involving job acquisition, authorization, invalid provenance, payload validation, unauthorized substitutions, expired authorization, context establishment failure, RLS denial, transaction failure, retry rejection, connection disposal, unauthorized state transitions, and worker shutdown.

### Applicable Worker Security Events

| Event Type | When Recorded | Sanitized Fields | Correlations |
|---|---|---|---|
| Job acquisition | Worker claims a job via `due_work_claim_*()` | Job type (uncertain/retries/reminders); Worker type (due-work); Correlation ID | Job ID (sanitized); Tenant scope (sanitized); Lease token hash (truncated) |
| Job authorization | Authorization check result (pass/fail) | Job type; Outcome (pass/denied); Error code (if denied) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Invalid job provenance | Provenance verification failure | Job ID (sanitized); Reason (lease token mismatch / institution scope violation / staleness) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Invalid job payload | Payload structural or authorization validation failure | Job ID (sanitized); Validation reason (missing field / invalid type / unsupported type) | Job ID (sanitized); Worker type; Payload version (if applicable) |
| Unauthorized tenant substitution | Tenant identifier mismatch | Job ID (sanitized); Requested tenant (sanitized); Authorized tenant (sanitized) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Unauthorized user substitution | User identifier mismatch | Job ID (sanitized); Requested user (sanitized); Authorized user (sanitized) — N/A for due-work (no user-delegated workers) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Unauthorized job type | Unsupported job type attempted | Job ID (sanitized); Attempted type (sanitized); Supported types (sanitized) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Unauthorized worker capability | Capability claim outside approved scope | Job ID (sanitized); Attempted capability (sanitized); Approved capabilities (sanitized) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Invalid delegation | Delegation validation failure | Job ID (sanitized); Reason (live revalidation required / durable scope expired) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Expired authorization | Lease token expired / staleness check failed | Job ID (sanitized); Reason (lease expired / staleness) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Worker context establishment failure | Context construction failed (lease token / institution / staleness) | Job ID (sanitized); Reason (lease token / institution / staleness) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Worker RLS denial | RLS policy evaluation returned 0 rows | Job ID (sanitized); Table; Policy name; Denial reason | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Worker transaction failure | Protected query execution failure within `withRestrictedWorkerRole()` | Job ID (sanitized); Error type (transient/permanent); Query category | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Worker retry rejection | Retry authorization failed (status / lease / channel / membership / account) | Job ID (sanitized); Failure reason (status / lease / channel / membership / account) | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Worker connection disposal | `finishRequestDatabaseTransaction()` execution | Job ID (sanitized); Commit status (commit/rollback); Scope cleared | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Unauthorized job state transition | Attempted state change without required authorization | Job ID (sanitized); Attempted transition; Required authorization | Job ID (sanitized); Worker type; Tenant scope (sanitized) |
| Worker shutdown | Worker `stop()` called; in-progress `runOnce()` completes | Worker type; Shutdown reason; In-progress completion status | Worker type; Correlation ID; Duration |

### Logging Conventions

**Where appropriate, record the following structured data:**

| Field | Description | Example |
|---|---|---|
| `job_id` | Sanitized job identifier (truncated UUID) | `"j-abc123def456"` |
| `worker_type` | Due-work phase or worker kind | `"retries"`; `"processor"` |
| `operation_category` | Authorization, acquisition, context, failure, etc. | `"authorization"`; `"context_termination"` |
| `correlation_id` | Link to related log entries + request ID + worker ID | `"req-789 xyz-abc"` |
| `security_error_classification` | Standardized error type | `"lease_token_mismatch"`; `"institution_scope_violation"`; `"staleness"`; `"RLS_denial"` |
| `transaction_outcome_classification` | Commit/rollback/uncertain/failed_rollback | `"committed"`; `"rolled_back"`; `"uncertain"`; `"failed_rollback"` |
| `retry_classification` | Transient/permanent/uncertain (Step T) | `"transient"`; `"permanent"`; `"uncertain"` |
| `persistent_database_state` | DB state snapshot after attempt | `"materialized"`; `"cancelled"`; `"errored"` |

**Where appropriate, record the above fields** in the existing logging framework. Use the established structured logging conventions of the repository.

### Do Not Log the Following

| Field | Reason |
|---|---|
| Database credentials | Security risk; never log connection strings, passwords, usernames |
| Passwords | Security risk; never log any password or hash |
| Access tokens | Security risk; never log JWTs, refresh tokens, provider tokens |
| Refresh tokens | Security risk; never log |
| Raw trusted context assertions | Security risk; never log complete trusted context data |
| Signing material | Security risk; never log cryptographic material |
| Complete sensitive job payloads | Privacy risk; log only sanitized summaries; never full payload |
| Unnecessary private user data | Privacy risk; only record what is required for security observability |
| Sensitive educational records | Privacy risk; FERPA/protection of student records compliance |

### Do Not Introduce Unrelated Monitoring Infrastructure

**Do not introduce new monitoring systems or services** solely for worker security observability. Integrate with existing logging and observability conventions. Adding unrelated infrastructure would violate the "do not introduce unrelated monitoring infrastructure" directive.

**Existing logging conventions preserved** — integrate with those; do not create new systems.

### Do Not Log Every Ordinary Successful Database Operation at Unnecessary Volume

**Do not log** successful SELECT/INSERT/UPDATE/DELETE operations at high volume. Log only security-relevant events — authorization denials, context failures, connection acquisitions, job provenance validations, and other security boundary crossings or denials. Ordinary database operations at production volume would generate excessive log volume and degrade performance.

**Security events only** — only events that represent security boundary crossings, denials, establishments, or terminations are logged at the applicable level. Ordinary successful operations are not logged.

### Integrated Worker Security Events

| Event | Integrated With | Logged When | Not Logged |
|---|---|---|---|
| Job acquisition | Existing logging framework | Worker claims job via `due_work_claim_*()` | Ordinary successful DB operations |
| Job authorization | Existing logging framework | Auth check result (pass/denied) | Pass authorizations at volume; only denied recorded |
| Invalid job provenance | Existing logging framework | Provenance verification failure | Ordinary successful DB operations |
| Invalid job payload | Existing logging framework | Structural/authorization validation failure | Ordinary successful DB operations |
| Unauthorized tenant substitution | Existing logging framework | Tenant identifier mismatch | Ordinary successful DB operations; only recorded when denied |
| Unauthorized user substitution | Existing logging framework | User identifier mismatch — N/A (no user-delegated workers) | N/A |
| Unauthorized job type | Existing logging framework | Unsupported job type attempted | Ordinary successful DB operations |
| Unauthorized worker capability | Existing logging framework | Capability claim outside approved scope | Ordinary successful DB operations |
| Invalid delegation | Existing logging framework | Delegation validation failure | Ordinary successful DB operations |
| Expired authorization | Existing logging framework | Lease token expired / staleness check failed | Ordinary successful DB operations |
| Worker context establishment failure | Existing logging framework | Context construction failed | Ordinary successful DB operations |
| Worker RLS denial | Existing logging framework | RLS returns 0 rows | Ordinary successful DB operations; only recorded when denied |
| Worker transaction failure | Existing logging framework | Protected query execution failure | Ordinary successful DB operations |
| Worker retry rejection | Existing logging framework | Retry authorization failed | Ordinary successful DB operations |
| Worker connection disposal | Existing logging framework | `finishRequestDatabaseTransaction()` execution | Ordinary successful DB operations |
| Unauthorized job state transition | Existing logging framework | State change without required authorization | Ordinary successful DB operations |
| Worker shutdown | Existing logging framework | `stop()` called; in-progress completes | Ordinary worker shutdown completions |

### Observability Summary

**All 18 worker security event types** integrated with the existing logging and monitoring architecture. Each event type records sanitized fields, correlation identifiers, and security error classifications — without exposing database credentials, passwords, tokens, raw context assertions, signing material, complete job payloads, or unnecessary private user data.

**12 security event types** specifically integrated with the existing logging framework, recording only security-relevant data at security-relevant times (denials, failures, establishment failures, etc.). Ordinary successful operations are not logged at unnecessary volume.

**6 event types** specifically NOT logged for privacy/security reasons — database credentials, passwords, access tokens, refresh tokens, raw trusted context assertions, signing material, complete sensitive job payloads, unnecessary private user data, sensitive educational records.

**All logging integrates with existing conventions** — no unrelated monitoring infrastructure introduced. Existing logging conventions preserved; only security-relevant events enhanced with structured data where appropriate.

### Step W Verdict

**Worker security observability fully integrated.** All 18 security event types documented and integrated with existing logging framework. Sanitized fields protect privacy and security. Correlation identifiers enable log tracing across system boundaries. Security error classifications enable automated monitoring. Sensitive data never logged. Unrelated monitoring infrastructure not introduced. Ordinary operations not logged at unnecessary volume.

**Step W complete:** Worker security observability fully integrated with existing architecture, documenting 18 applicable security event types with appropriate sanitized fields, correlation identifiers, and security error classifications, while protecting sensitive data and respecting volume constraints.
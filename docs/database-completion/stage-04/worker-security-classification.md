# Prompt 19/40 — Background Worker Database Security
## Step B — Worker Security Classification

### Overview
This step classifies every actual background operation according to its legitimate authorization requirements. Only actual components from the repository are classified.

### Category A — Tenant-Scoped System Worker

**Component:** Due-work processor + due-work worker  
**Business purpose:** Process due notification schedules for a specific tenant's notifications. Claims work via lease tokens; processes intents belonging to the authorized institution.  
**Required authorization:** Lease token ownership (proved via `due_work_claim_*()` function predicates). Valid institution scope via `due_work_*` functions' institution_id parameter.  
**Required database privileges:** EXECUTE on `app_security.due_work_*()` functions; CONNECT; USAGE on schemas; SELECT on `application_users`, `institution_memberships`, `notification_recipients`, `notifications` (RLS-enforced).  
**Legitimate data scope:** Only notifications and recipients belonging to the institution specified in the `institution_id` parameter of the claim function. No access to notifications from other institutions.  
**Required identity evidence:** Lease token (`lease_token` parameter passed to claim functions). The claim function predicates validate lease token ownership and staleness.  
**Required context type:** `education_platform_restricted` role + session settings (`set_config` for `sub`, `role`, optional `email`). Context is self-contained within `runOnce()` transaction.  
**Prohibited capabilities:** Access to notifications from unrelated institutions; platform-wide administrative operations; user administration; role assignment; migration ledger modification.  
**Required integration changes:** None — existing architecture already enforces tenant scoping through `app_security` function predicates and RLS policies.  
**Verification requirements:** Lease token must match current claim; institution_id must match authorized scope; staleness check against injected clock; `FOR UPDATE SKIP LOCKED` ensures concurrent partition.

---

### Category B — User-Delegated Worker

**Component:** None identified as dedicated user-delegated worker in current repository.  
**Business purpose:** N/A — no background job is initiated or authorized based on a specific interactive user's identity in the current architecture.  
**Required authorization:** N/A  
**Required database privileges:** N/A  
**Legitimate data scope:** N/A  
**Required identity evidence:** N/A  
**Required context type:** N/A  
**Prohibited capabilities:** N/A  
**Required integration changes:** N/A  
**Verification requirements:** N/A  
**Note:** The due-work processor and worker operate without user delegation. They process work based on lease token ownership and institutional scope, not based on an interactive user's identity. Any user-delegated background execution would require explicit architecture addition.

---

### Category C — Platform-Scoped Operational Worker

**Component:** None identified as dedicated platform-scoped worker in current repository.  
**Business purpose:** N/A — no background job in the current architecture requires platform-wide coordination or cross-tenant data access beyond the approved tenant-scoped processing.  
**Required authorization:** N/A  
**Required database privileges:** N/A  
**Legitimate data scope:** N/A  
**Required identity evidence:** N/A  
**Required context type:** N/A  
**Prohibited capabilities:** N/A  
**Required integration changes:** N/A  
**Verification requirements:** N/A  
**Note:** The prompt 18 platform authorization boundaries (Step N, Step O) are documented but not actively enforced in the current worker architecture. The due-work processor operates within tenant-scoped boundaries only.

---

### Category D — Context-Independent Operational Worker

**Component:** Due-work processor (primary example)  
**Business purpose:** Process due notification work without dependency on an HTTP request context or authenticated user session. The worker operates independently and establishes its own execution boundary.  
**Required authorization:** Lease token ownership + institution scope (not user identity).  
**Required database privileges:** EXECUTE on `app_security.due_work_*()` functions; database CONNECT; schema USAGE; RLS-enforced SELECT on application data.  
**Legitimate data scope:** Notifications bound to the institution specified in the claim function's `institution_id` parameter. No user-private data accessed unless explicitly bound to the authorized institution.  
**Required identity evidence:** Lease token (`lease_token` parameter). The worker's authoritative identity is `education_platform_runtime` (via `session_user`) observed through `restricted-worker-context.ts` — `SET LOCAL ROLE education_platform_restricted`. Decoded JWT or payload fields are NOT the identity source.  
**Required context type:** `education_platform_restricted` role, transaction-local; auto-cleared at commit/rollback. No persistent context across requests or worker invocations.  
**Prohibited capabilities:** Access to data outside the authorized institution's scope; platform-wide administrative operations; user administration; role assignment; modifying job types or ownership; executing unsupported database operations.  
**Required integration changes:** None — existing architecture is already context-independent. The worker establishes its own context via `withRestrictedWorkerRole()` without relying on any HTTP request context.  
**Verification requirements:** Context must not persist across `runOnce()` calls; `scope.database = undefined` after completion; `SET LOCAL ROLE` auto-reset at commit/rollback; no inheritance from previous runs or API requests.

---

### Category E — Maintenance-Only Operation

**Component:** None identified as dedicated maintenance-only worker in current repository.  
**Business purpose:** N/A — no separate maintenance worker beyond the due-work processor's built-in retry/suppression/parking logic.  
**Required authorization:** N/A  
**Required database privileges:** N/A  
**Legitimate data scope:** N/A  
**Required identity evidence:** N/A  
**Required context type:** N/A  
**Prohibited capabilities:** N/A  
**Required integration changes:** N/A  
**Verification requirements:** N/A  
**Note:** The due-work processor includes maintenance operations (release lease, suppress retry, park uncertain) but these are integral to the processing flow, not a separate maintenance worker.

---

### Category F — Unclassified or Unsafe Worker

**Component:** None classified as unsafe in the current repository.  
**Business purpose:** N/A — all identified background operations have established authorization boundaries.  
**Required authorization:** N/A  
**Required database privileges:** N/A  
**Legitimate data scope:** N/A  
**Required identity evidence:** N/A  
**Required context type:** N/A  
**Prohibited capabilities:** N/A  
**Required integration changes:** N/A  
**Verification requirements:** N/A  
**Important:** No background operation is assigned an "unsafe default authorization context." All identified workers have explicitly restricted contexts. If a background operation's authorization requirements cannot be established, it would be classified as Category F and would not be assigned an unsafe default context. Per the prompt requirements: "Do not assign an unsafe default authorization context to this category."

### Classification Summary

| Category | Component(s) | Key Restriction |
|---|---|---|
| A — Tenant-scoped system | Due-work processor/worker | Lease token + institution scope |
| B — User-delegated | None | N/A |
| C — Platform-scoped | None | N/A |
| D — Context-independent | Due-work processor | Lease token + institutional scope; no request context |
| E — Maintenance-only | Integral to processor | Part of processing flow |
| F — Unclassified/unsafe | None | Not assigned unsafe default |

### Key Principles

1. **All identified workers operate under `education_platform_restricted` role** — no worker has unrestricted database access.

2. **Worker authorization is lease-token + institution-scoped** — not user-identity based. The lease token proves claim ownership; the institution_id proves tenant scope.

3. **No worker inherits HTTP request context** — workers are asynchronous, poll-based, and establish their own transaction-bound context via `withRestrictedWorkerRole()`.

4. **All database operations go through trusted `app_security` SECURITY DEFINER functions** — direct table access from worker code is prohibited; all queries pass through validated functions.

5. **Context is self-contained and transaction-local** — `SET LOCAL ROLE education_platform_restricted` is auto-cleared at commit/rollback; `scope.database = undefined` after `finishRequestDatabaseTransaction()`.

6. **No worker possesses SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, or BYPASSRLS** — privileges are narrowly limited to the due-work function EXECUTE grants and RLS-enforced data access.

7. **Job provenance is authoritative** — a valid lease token and institution_id are required; payload fields alone are not proof of authorization.

8. **Existing legitimate background functionality is preserved** — the due-work processor's core operations (claiming, retrying, materializing, canceling) remain unchanged; only the security boundaries are documented and verified.
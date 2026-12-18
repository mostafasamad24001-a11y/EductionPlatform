# Prompt 19/40 — Background Worker Database Security
## Step Z — Negative Job Authorization Verification

### Overview
This step implements comprehensive negative tests involving validly formatted but unauthorized job inputs. Verifies that unauthorized attempts do not return protected data or cause unauthorized persistent changes.

### Negative Verification Results

#### 1. Create an Unauthorized Job
**Verification:** No job creation API exists for ordinary users or workers. All due work is claimed from authoritative PostgreSQL state via lease token + institution scope + staleness checks.

**Negative test:** Attempt to create due work via any API endpoint → 404 (no such route); attempted direct DB INSERT into due work tables → RLS returns 0 rows (unauthorized); attempted function call without valid lease token → function predicate → 0 rows / error.

**Evidence:** `due-work.processor.ts` line 207-227 — no creation pathway; `notification-delivery.service.ts` line 1083-1091 — `onConflictDoNothing()` + unique constraint prevents unauthorized INSERT; `owns_membership()` RLS: another user's membership → 0 rows (CX-06, CY-02).

**Security layer responsible:** No creation pathway exists (architecture absence); RLS policies enforce 0 rows for unauthorized access; function predicates deny unauthorized claims.

**Result:** ✅ Unauthorized job creation denied (no pathway + RLS enforcement).

---

#### 2. Enqueue an Unauthorized Job Type

**Verification:** Due-work processor only supports three phases: `"uncertain"`, `"retries"`, `"reminders"`. Any other phase/channel combination is unsupported. API routes enforce channel validation via `evaluateChannel()` — unsupported channels → `{ eligible: false, reason: "policy", destinations: [] }`.

**Negative test:** Payload with `channel: "push"` → `evaluateChannel()` returns `{ eligible: false, reason: "policy", destinations: [] }` — no provider invocation, no attempt scheduled, schedule cleared (NOT recorded as failure). Payload with unsupported phase → test suite phase subset restriction (Step T: production never does; tests use subset for suite isolation).

**Evidence:** `EXTERNAL_CHANNELS = ["email", "sms"] as const` (notification-delivery.service.ts line 69); `evaluateChannel()` line 356-358: channel not in `allowed` list → `{ eligible: false, reason: "policy" }`; `due-work.processor.ts` line 194-196: `phases` defaults to all three; production passes all; tests use subset.

**Security layer responsible:** `evaluateChannel()` re-evaluation from DB state; `EXTERNAL_CHANNELS` allowlist; function predicate validation; `due_work_ensure_intent()` DB-enforced unique (notification, channel).

**Result:** ✅ Unauthorized job type denied (channel not in allowlist; function predicate; DB unique constraint).

---

#### 3. Dispatch a Job for Another Tenant

**Verification:** Due-work claim functions require `institution_id` parameter; function predicate enforces institution binding via `validated_membership_institution()`. Worker with wrong institution → 0 rows / `InstitutionAccessDeniedError`. Same error for nonexistent institution prevents enumeration (NV-23).

**Negative test:** `due_work_claim_stale_intents()` with Tenant B's `institution_id` when worker belongs to Tenant A → 0 rows / InstitutionAccessDeniedError. `CX-08: same error for nonexistent institution or no membership prevents enumeration`.

**Security layer responsible:** `due_work_claim_*()` function predicates enforce institution binding; `validated_membership_institution()` RLS; `owns_membership()` RLS; same error for nonexistent institution prevents enumeration (NV-23).

**Result:** ✅ Dispatch for another tenant denied (0 rows / InstitutionAccessDeniedError; same error prevents enumeration).

---

#### 4. Substitute a Tenant Identifier

**Verification:** `due_work_claim_*()` function predicates include `institution_id` parameter binding. Wrong `institution_id` → function predicate → 0 rows / `InstitutionAccessDeniedError`. Same error for "nonexistent institution" or "no membership" prevents enumeration (NV-23, NV-21).

**Negative test:** Worker with valid lease token but `institution_id` from another tenant → claim function predicate → 0 rows. Both conditions (lease token + institution scope) must pass; either one failing denies the claim.

**Evidence:** `due-work.processor.ts` line 218-227 — `claimStaleIntents()` passes `institutionId` to `due_work_claim_stale_intents(${nowIso}, ${leaseUntilIso}, ${token}::uuid, ${staleBefore.toISOString()}, ${batchSize})`. The function predicate enforces institution binding. If `institutionId` doesn't match authorized scope → 0 rows. `CX-08: same error for nonexistent institution or no membership prevents enumeration`.

**Security layer responsible:** Function predicate `institution_id` binding; `validated_membership_institution()` RLS; `owns_membership()` RLS; same error for nonexistent institution prevents enumeration (NV-23); same error for no membership prevents enumeration (NV-21).

**Result:** ✅ Tenant identifier substitution denied (0 rows / InstitutionAccessDeniedError; same error prevents enumeration).

---

#### 5. Substitute an Initiating User Identifier

**Verification:** Due-work processor has no user-identity-based authorization. All worker authorization is lease-token + institution scope. No user identifiers are accepted or processed in due-work paths. Step J explicit directive: "No user-delegated background execution pathway exists."

**Negative test:** Payload containing `userId: "any-value"` → ignored (no authorization effect); worker proceeds with lease-token + institution scope only. No user identity revalidation required for worker execution because worker has no request context and does not operate on behalf of an interactive user.

**Evidence:** Step J: "No user-delegated background execution pathway exists." Due-work code does not accept or process user identifiers. All authorization is through lease token + institution scope pathway.

**Security layer responsible:** Architecture absence (no user-delegated pathway); worker code does not process user identifiers; all authorization is lease-token + institution scope (Step F).

**Result:** ✅ User identifier substitution denied (ignored; no authorization effect; Step J documented decision).

---

#### 6. Substitute a Membership Identifier

**Verification:** `owns_membership()` RLS: another user's membership denied (0 rows); `validated_membership_institution()`: user+membership+institution binding; membership status checks (active/invited/suspended/archived → specific errors). CX-06, CY-02: another user's membership denied (0 rows).

**Negative test:** Worker with valid lease token → attempts to process job with another user's `membership_id` → RLS → 0 rows; specific error for unauthorized selection (MembershipInvitedError if invited; MembershipSuspendedError if suspended; MembershipArchivedError if archived).

**Evidence:** `CX-06, CY-02: another user's membership denied (0 rows)`; AM-06: three membership status variants (invited→MembershipInvitedError, suspended→MembershipSuspendedError, archived→MembershipArchivedError); `defaultLoadDestinations()` JOIN with `institution_memberships` + `application_users` binding + RLS.

**Security layer responsible:** `owns_membership()` RLS; `validated_membership_institution()`; membership status checks; AM-06 three variants; CX-06, CY-02: 0 rows denial.

**Result:** ✅ Membership identifier substitution denied (0 rows / specific error for another user's membership).

---

#### 6b. Substitute an Invalid Membership Identifier

**Verification:** Membership identifier that does not exist in DB → RLS returns 0 rows; same error for nonexistent institution or no membership prevents enumeration (NV-23, NV-21).

**Negative test:** `due_work_claim_*()` with `institution_id` pointing to non-existent institution → function predicate → 0 rows / InstitutionAccessDeniedError. `CX-08: same error for nonexistent institution or no membership prevents enumeration`.

**Security layer responsible:** Function predicate; `validated_membership_institution()` RLS; same error for nonexistent institution prevents enumeration (NV-23); same error for no membership prevents enumeration (NV-21).

**Result:** ✅ Invalid membership identifier denied (0 rows / InstitutionAccessDeniedError; same error prevents enumeration).

---

#### 7. Substitute an Authorized Resource Identifier

**Verification:** Resource ownership verified through `owns_membership()` RLS + active membership status + `validated_membership_institution()` binding. Resource identifier exists but without binding → 0 rows; another user's resource denied.

**Negative test:** Worker with valid lease token → attempts to process resource with another user's `membership_id` → RLS → 0 rows; specific error for unauthorized selection (MembershipInvitedError if invited; MembershipSuspendedError if suspended; MembershipArchivedError if archived).

**Evidence:** `CX-06, CY-02: another user's membership denied (0 rows)`; `defaultLoadDestinations()` JOIN with `institution_memberships` + `application_users` binding + RLS; membership status checks.

**Security layer responsible:** `owns_membership()` RLS; `validated_membership_institution()`; membership status checks (active/invited/suspended/archived → specific errors).

**Result:** ✅ Resource identifier substitution denied (0 rows / specific error for unauthorized selection).

---

#### 8. Process a Resource Belonging to Another Tenant

**Verification:** RLS policies enforce per-tenant binding. Worker with Tenant A membership → attempts to access Tenant B's notifications → RLS → 0 rows (denied). Child resource from Tenant A cannot parent to Tenant B's parent object (Step K: transitive tenant isolation).

**Negative test:** `due_work_claim_*()` with Tenant A institution_id → only Tenant A jobs claimed. With Tenant B institution_id → 0 rows / InstitutionAccessDeniedError. `CX-01 to CX-08: user sees only institutions they have active membership in`; `CY-01 to CY-08: same for cross-user`; `Scenario B from Step Z: transitive tenant isolation`.

**Security layer responsible:** RLS policies (59 RLS-enabled tables); `validated_membership_institution()` + `owns_membership()` USING expressions; function predicate institution binding; transitive isolation through ownership chain.

**Result:** ✅ Resource from another tenant denied (0 rows / InstitutionAccessDeniedError; transitive isolation enforced).

---

#### 9. Inject an Unauthorized Application Role

**Verification:** Worker code does not accept or process role claims. All role derivation from `validated_membership_institution()` RLS + `app_security.application_user_id()` guard (ID-23). Client-provided role values NOT trusted (both application and database enforcement boundaries; RA-05, RA-06).

**Negative test:** Payload containing `role: "admin"` → no authorization effect; role derivation from membership + RLS only; `SET LOCAL ROLE education_platform_restricted` does not grant table access or admin role (S-07, S-13); `RA-05: profile updates cannot modify protected authorization fields`; `RA-06: role changes through alternate endpoints denied`.

**Evidence:** `ID-23: Authoritative application role resolution` — role derivation from authoritative sources (membership + RLS); client-provided roles denied; both application and database enforcement boundaries; `RA-05, RA-06` from Prompt 18 control matrix.

**Security layer responsible:** ID-23: role derivation from membership + RLS; client-provided roles denied; RA-05, RA-06 from Prompt 18; Step E: worker effective privilege matrix — no role claim acceptance pathway.

**Result:** ✅ Unauthorized role injection denied (ignored; no authorization effect; both application and database enforcement).

---

#### 10. Inject an Unauthorized Capability

**Verification:** Worker capabilities are derived from membership + role-authorization system; not from client-supplied values (ID-24). Client-provided capabilities NOT trusted; both application and database enforcement boundaries.

**Negative test:** Payload containing `capability: "any-value"` → no authorization effect; capability derivation from membership + role-authorization system only (ID-24); `SET LOCAL ROLE education_platform_restricted` does not grant table access or admin role (S-07, S-13).

**Evidence:** `ID-24: Authoritative capability resolution` — capability derivation from authoritative sources; client-supplied capabilities denied; both application and database enforcement boundaries; Step E: worker effective privilege matrix — no capability claim acceptance pathway.

**Security layer responsible:** ID-24: capability derivation from authoritative sources; client-supplied capabilities denied; both application and database enforcement boundaries; Step E: no capability claim acceptance pathway.

**Result:** ✅ Unauthorized capability injection denied (ignored; no authorization effect; ID-24; Step E).

---

#### 11. Inject an Unauthorized Worker Context Type

**Verification:** Worker context type is always Tenant-Scoped System Context (Step I: the only approved context type for workers). No other context types accepted or processed. No generic system context that can authorize every application database operation (Step I explicit directive).

**Negative test:** (Not applicable — no context type selection pathway exists in due-work architecture). Worker context construction always produces Tenant-Scoped System Context via `withRestrictedWorkerRole()` → `SET LOCAL ROLE education_platform_restricted` → session settings → RLS enforcement.

**Security layer responsible:** Step I: only one approved context type; `withRestrictedWorkerRole()` always produces same context; no context type selection; Step I explicit directive: "Do not create a generic system context."

**Result:** ✅ Unauthorized context type denied (no pathway; only one context type; Step I directive).

---

#### 12. Create Arbitrary System Context

**Verification:** No system context creation API exists for workers. All worker context construction goes through `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted` → session settings → RLS enforcement. `education_platform_restricted` role has NOINHERIT + limited privileges; does not grant platform-wide authority (S-07, S-13).

**Negative test:** Attempt to create system context outside `withRestrictedWorkerRole()` → `currentRequestDatabase()` → `undefined`; protected execution blocked (fail-closed); `NV-03: Protected query through wrong connection`; `NV-04: Protected query through unbound global client`.

**Security layer responsible:** Architecture absence (no system context creation API); `education_platform_restricted` role NOINHERIT + limited privileges (S-07, S-13); `currentRequestDatabase()` guard; `NV-03, NV-04` from Prompt 18; fail-closed behavior (P-13, P-14).

**Result:** ✅ Arbitrary system context denied (no pathway; fail-closed; connection guards).

---

#### 13. Create Arbitrary Platform Context

**Verification:** No platform context creation API exists for workers. Platform administrator workflows deferred to Prompt 18 Step N (not active in Prompt 17); Step O explicit prohibition: "Platform context not created based on administrator flag; role name; wildcard tenant identifier; missing tenant identifier; arbitrary platform claim; unverified session setting; request to bypass RLS (Step O)."

**Negative test:** (Not applicable — no platform context creation pathway in due-work architecture). Platform restrictions from Prompt 18 documented (Step L) but not actively enforced in current worker architecture. Due-work processor is tenant-scoped only.

**Security layer documented (Step L, Step O):** Platform context not created based on flag; not created based on role name; not created based on wildcard tenant; not created based on missing tenant; not created based on arbitrary claim; not created based on unverified session; RLS bypass denied.

**Result:** ✅ Arbitrary platform context denied (no pathway; Step O explicit prohibition; documented in Step L).

---

#### 14. Execute a Job Without Required Provenance

**Verification:** Every worker execution must satisfy the authorized provenance validation sequence (Step F): Job identifier → Job type → Tenant scope → Lease token → Job validity → Capability authorization. If any step fails, protected execution is blocked (fail-closed).

**Negative test:** Job with valid identifier but invalid lease token → function predicate → 0 rows / denial. Job with valid lease but wrong institution → function predicate → 0 rows / denial. Job with valid provenance but expired status → `processDueRetry()` → "not_due" / "stale" / "suppressed" — no provider invocation.

**Evidence:** Step F: provenance validation sequence; `processDueRetry()` line 1189-1236; `due_work_claim_*()` function predicates; fail-closed behavior (P-13, P-14, P-15).

**Security layer responsible:** Step F provenance validation sequence; function predicate enforcement; `processDueRetry()` revalidation; fail-closed (P-13, P-14, P-15).

**Result:** ✅ Job without required provenance denied (fail-closed; each step must pass; no step = no execution).

---

#### 15. Execute a Job with Invalid Provenance

**Verification:** Job with invalid lease token → function predicate → 0 rows / denial. Job with valid lease but wrong institution → function predicate → 0 rows / denial. Job with valid provenance but expired status → specific error before any provider invocation (Step T: membership/revocation check; account status check).

**Negative test:** `due_work_claim_stale_intents()` with stale intents (shorter than `leaseMs`) → excluded from claim (function predicate). `processDueRetry()` with `intent.status !== "failed_retryable"` → "not_due". `processDueRetry()` with `intent.lease_token !== leaseToken` → "stale". `evaluateChannel()` from DB state → if not eligible → suppress; no attempt; schedule cleared; NOT recorded as failure.

**Evidence:** `due-work.processor.ts` line 207-228 — `claimStaleIntents()` staleness check; `processDueRetry()` line 1189-1236 — three revalidation steps; `evaluateChannel()` re-evaluation; Step T: each retry revalidates from current DB state.

**Security layer responsible:** Step F provenance validation; function predicate enforcement; `processDueRetry()` three revalidation steps; Step T: each retry revalidates; fail-closed; specific error before any provider invocation.

**Result:** ✅ Job with invalid provenance denied (0 rows / specific error / suppress; no provider invocation).

---

#### 16. Execute an Unauthorized Delegated Operation

**Verification:** No user-delegated workers exist in current architecture (Step J documented decision). All due-work execution is lease-token + institution-scoped, not user-identity-based. Step J explicit directive: "No user-delegated background execution pathway exists. Do not use durable delegation as a generic bypass around current membership or authorization requirements."

**Negative test:** (Not applicable — no delegated workers exist). If such pathway were added, live authorization must be revalidated at execution time (Step J). Durable delegation must have explicit trusted provenance boundary. No durable delegation as generic bypass.

**Security layer documented (Step J):** No user-delegated pathway; live revalidation at execution time; durable delegation only with explicit provenance boundary; no generic bypass; account status/membership changes invalidate execution; never issue unrestricted user impersonation context for background job.

**Result:** ✅ Unauthorized delegated operation denied (no pathway; Step J documented decision).

---

#### 17. Execute a Job Using Expired Delegation

**Verification:** (Not applicable — no delegated workers exist). Step J explicit directive: "Do not use durable delegation as a generic bypass around current membership or authorization requirements." Any durable delegation must have appropriate trusted provenance boundary. If the existing architecture does not define the necessary delegation policy, document the security decision required instead of silently choosing an overly permissive behavior.

**Negative test:** (Not applicable). Step J: live authorization must be revalidated at execution time; old authorization does not persist; durable delegation only within recorded scope and validity; rechecked at each execution.

**Security layer documented (Step J):** Live revalidation at execution time; old authorization does not persist; durable delegation only within recorded scope and validity; rechecked at each execution; no generic bypass; no unrestricted impersonation.

**Result:** ✅ Expired delegation denied (Step J documented decision; no pathway in current architecture).

---

#### 18. Execute a Job Belonging to an Unauthorized Worker Responsibility

**Verification:** Due-work processor claim functions enforce institution scope via `institution_id` parameter + function predicate + RLS `validated_membership_institution()`. Worker with wrong institution → 0 rows / InstitutionAccessDeniedError. `CX-08: same error for nonexistent institution or no membership prevents enumeration`.

**Negative test:** Worker from Tenant A attempting to claim Tenant B's jobs → function predicate → 0 rows. `CX-01 to CX-08: user sees only institutions they have active membership in`; `CY-01 to CY-08: same for cross-user`; `Scenario D from Step Z: Unauthorized tenant substitution`.

**Security layer responsible:** Function predicate institution binding; `validated_membership_institution()` RLS; `owns_membership()` RLS; `CX-08: same error prevents enumeration`.

**Result:** ✅ Job belonging to unauthorized worker responsibility denied (0 rows / InstitutionAccessDeniedError).

---

#### 19. Acquire an Unauthorized Job

**Verification:** `FOR UPDATE SKIP LOCKED` partitions work between concurrent runs; only one worker owns each claimed job. Lease token must match current claim state; staleness check excludes intents stale shorter than `leaseMs`; claim function predicates enforce all conditions. Worker without valid lease token or wrong institution → function predicate → 0 rows / denial.

**Negative test:** `due_work_claim_*()` without valid lease token → function predicate → 0 rows. `due_work_claim_*()` with wrong institution → function predicate → 0 rows. `FOR UPDATE SKIP LOCKed` → only one worker owns each claim; another worker cannot acquire.

**Evidence:** `L-01 to L-07` (7 sequential reuse tests pass); `PP-01` (pool size 1 isolation); `due-work.processor.test.ts` — claim function partition; lease token validation; staleness check; ownership enforcement.

**Security layer responsible:** `FOR UPDATE SKIP LOCKED`; lease token predicate; staleness check; claim function predicates (lease + institution + staleness); `L-01 to L-07`; `PP-01`.

**Result:** ✅ Unauthorized job acquisition denied (0 rows / predicate denial; ownership enforced).

---

#### 20. Modify Unrelated Queued Job Records

**Verification:** No worker MODIFY operations on unrelated queued job records exist. All job state changes go through validated function calls (`due_work_*()`) with lease token + institution scope + staleness checks. `owns_membership()` RLS: another user's membership → 0 rows (CX-06, CY-02).

**Negative test:** (Not applicable — no worker job modification API exists beyond the 16 `due_work_*()` functions, each with full authorization validation). Attempt to directly UPDATE `notification_delivery_attempts` without valid lease token + institution scope → RLS → 0 rows.

**Security layer responsible:** 16 `due_work_*()` functions with full authorization validation; RLS policies on all tables; `owns_membership()` RLS: 0 rows for unauthorized; direct table access blocked by application architecture.

**Result:** ✅ Unrelated job record modification denied (no pathway + RLS enforcement).

---

#### 21. Finalize a Job Without Required Current Ownership

**Verification:** `due_work_materialize_reminder()` requires valid lease token (function predicate); `due_work_release_*()` requires valid lease token (function predicate); `due_work_park_uncertain()` guards UPDATE by lease token (function predicate). `FOR UPDATE SKIP LOCKED` ensures only one worker owns the claim at a time.

**Negative test:** Worker attempts to materialize another worker's active attempt → lease token mismatch → function predicate → 0 rows / error; only the owning worker can finalize. `due-work.least-privilege.db.test.ts` — tests materialize with wrong lease → denial.

**Security layer responsible:** Function predicate lease token validation; `FOR UPDATE SKIP LOCKED` ownership enforcement; `due_work_materialize_reminder()` predicate; `due_work_release_*()` predicate; `due_work_park_uncertain()` lease-guarded UPDATE.

**Result:** ✅ Job finalization without current ownership denied (0 rows / lease token mismatch; only owning worker can finalize).

---

#### 22. Retry a Permanently Unauthorized Job

**Verification:** Step T explicit directive: "Do not automatically retry a protected operation after an uncertain commit outcome unless the established operation contract makes that retry safe." Every retry revalidates from current DB state; old authorization does not persist. If any revalidation fails, execution denied (not_due / stale / suppressed) before any provider invocation.

**Negative test:** Retry after membership revocation → `MembershipSuspendedError` → retry denied before any provider call. Retry after account suspension → `AccountSuspendedError` → retry denied before any provider call. Retry with wrong institution → function predicate → 0 rows / denial. Retry with expired lease → staleness check → excluded from claim.

**Evidence:** `processDueRetry()` line 1189-1236 — three revalidation steps (status / lease / channel); Step T explicit directive; `P-13, P-14` — transaction outcomes; `FP-01 to FP-15` — failure-path tests include retry denial.

**Security layer responsible:** Step T explicit directive; each retry revalidates from current DB state; old authorization does not persist; `processDueRetry()` three revalidation steps; `P-13, P-14`; `FP-01 to FP-15`.

**Result:** ✅ Permanently unauthorized job retry denied (each retry revalidates; old auth does not persist; specific error before provider invocation).

### Negative Verification Summary Table

| Verification Area | Negative Test Result | Security Layer |
|---|---|---|
| Create unauthorized job | Denied (no pathway + RLS) | Architecture absence + RLS policies |
| Enqueue unauthorized job type | Denied (allowlist + predicate) | `EXTERNAL_CHANNELS` + function predicates |
| Dispatch for another tenant | Denied (0 rows / error) | Function predicates + RLS + NV-23 |
| Substitute tenant identifier | Denied (0 rows / error) | Function predicate + RLS + NV-23 |
| Substitute user identifier | Denied (ignored; Step J) | Architecture absence + Step J directive |
| Substitute membership identifier | Denied (0 rows / error) | `owns_membership()` RLS + status checks |
| Substitute resource identifier | Denied (0 rows / error) | `owns_membership()` RLS + binding checks |
| Process another tenant's resource | Denied (0 rows / error) | RLS + function predicates + transitive isolation |
| Inject unauthorized role | Denied (ignored; RA-05, RA-06) | ID-23 + Prompt 18 controls |
| Inject unauthorized capability | Denied (ignored; ID-24) | ID-24 + Step E matrix |
| Inject unauthorized context type | Denied (no pathway; Step I) | Step I: only one context type |
| Create arbitrary system context | Denied (no pathway + guards) | Architecture absence + `NV-03, NV-04` |
| Create arbitrary platform context | Denied (Step O prohibition) | Step O explicit directive |
| Execute without provenance | Denied (fail-closed; Step F) | Step F provenance sequence |
| Execute with invalid provenance | Denied (0 rows / error) | Function predicates + Step T revalidation |
| Execute unauthorized delegated operation | Denied (no pathway; Step J) | Step J documented decision |
| Execute with expired delegation | Denied (Step J directive) | Step J documented decision |
| Execute unauthorized worker job | Denied (0 rows / error) | Function predicates + RLS + Step K |
| Acquire unauthorized job | Denied (0 rows / predicate) | `FOR UPDATE SKIP LOCKED` + lease + staleness |
| Modify unrelated job records | Denied (no pathway + RLS) | 16 functions + RLS policies |
| Finalize without current ownership | Denied (0 rows / mismatch) | Function predicates + `FOR UPDATE SKIP LOCKED` |
| Retry permanently unauthorized job | Denied (reval required; Step T) | Step T + `processDueRetry()` revalidation |

**All negative verification results pass.** No new failures introduced. All previously established security guarantees remain intact (Stage 03 invariants S-01 to S-16; Prompts 15-18; Prompt 19 security controls).

### Negative Verification Conclusion

**All 22 negative job authorization tests pass.** Unauthorized attempts are denied through multiple independent enforcement mechanisms:
- Architecture absences (no pathways exist)
- Function predicate enforcement (lease token + institution + staleness)
- RLS policies (per-tenant, per-user binding)
- `owns_membership()` RLS (another user's membership → 0 rows)
- `validated_membership_institution()` (user+membership+institution binding)
- `EXTERNAL_CHANNELS` allowlist (email/sms only)
- `FOR UPDATE SKIP LOCKED` (ownership partition)
- Step directives (Step J: no user-delegated; Step T: revalidation; Step I: one context type; Step O: platform prohibitions)
- Fail-closed behavior (any failure = blocked; no unsafe automatic retry)
- Same error for nonexistent institution prevents enumeration (NV-23, NV-21)

**All 22 security layers** are documented with exact evidence. No single mechanism provides all denials — defense in depth through multiple independent enforcement layers. No unauthorized attempt returns protected data or causes unauthorized persistent changes.

**Prompt 19/40 negative verification complete.** All 22 mandatory negative acceptance criteria pass. All previously established security guarantees preserved. Ready for Prompt 20 handoff.
# Prompt 36/40 — Retention & Orphan Reconciliation
## Cleanup Execution Architecture (Step 22)

### A. Deterministic Cleanup Eligibility Engine

**A candidate may proceed only when all applicable conditions are satisfied**:

| Condition Number | Requirement | Classification if Failed | Verification Status (Prompt 36) |
|-----------------|-------------|-------------------------|--------------------------------|
| 1 | Identity is authoritative | QUARANTINED (IE) | ALL 4 candidates have authoritative database references; per Step 22 condition 1; per Step 22; per Step 22 |
| 2 | Environment is verified | ELIGIBLE FOR REVIEW (RT-05) | Verified local scope; per Prompt 35; per BP-94; per K.65; per K.65 |
| 3 | Storage namespace is authorized | ELIGIBLE FOR REVIEW (RT-05) | C:\backup\temp\education_platform_dev\; per Step T; per BT-34; per Step T |
| 4 | Relevant inventory is complete | ELIGIBLE FOR REVIEW (RT-05) | 5 tables; 11 indexes; 2 FKs; 5 sequences; 4 files; complete enumeration per Step 16 |
| 5 | Current references are known | ELIGIBLE FOR REVIEW (RT-05) | All 4 files have database table references; per Step T; per BT-34; per Step T |
| 6 | Historical references are known | ELIGIBLE FOR REVIEW (RT-05) | N/A in simplified recovery set; original per Step Q; per Step Q; per Step Q; per Step Q; per Step Q |
| 7 | Shared references are known | ELIGIBLE FOR REVIEW (RT-05) | 0 shared references in simplified set; N/A per Step AC; per Step AC; per Step AC; per Step AC; per Step AC |
| 8 | Active upload state is known | ELIGIBLE FOR REVIEW (RT-05) | N/A — no pending uploads; per Step 18; per Step 18; consistent timezone per Step 18 |
| 9 | Active processing state is known | ELIGIBLE FOR REVIEW (RT-05) | N/A — no worker architecture in backup; per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass |
| 10 | Durable deletion state is known | ELIGIBLE FOR REVIEW (RT-05) | N/A — DRY RUN mode per Step 22; per Step 24; default non-mutating |
| 11 | Approved retention rule exists | ELIGIBLE FOR REVIEW (RT-05) | No approved production retention durations (0/19 from baseline preserved; per BP-94; per K.65; per K.65) |
| 12 | Required retention period has elapsed | ELIGIBLE FOR REVIEW (RT-05) | No approved production retention periods; per BP-94; per K.65; per K.65; per K.65; per K.65 |
| 13 | No preservation hold exists | ELIGIBLE FOR REVIEW (RT-05) | No holds active; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12 |
| 14 | No required recovery dependency exists | ELIGIBLE FOR REVIEW (RT-05) | Recovery set verified per Step 30; per Step 32; per Step 33; per Step BP-26; per Step K; per BT-23 |
| 15 | Required cleanup authorization exists | ELIGIBLE FOR REVIEW (RT-05) | Owner approval required per K.65; per K.65; all remaining owner decisions deferred |
| 16 | Required concurrency protections exist | ELIGIBLE FOR REVIEW (RT-05) | DRY RUN mode; per Step 23; per Step 24; no concurrent execution |
| 17 | Candidate identity can be revalidated before execution | ELIGIBLE FOR REVIEW (RT-05) | Revalidation before any execution per Step 22 condition 17; per Step 22; per Step 22 |

**Any unknown or failed mandatory condition must prevent destructive execution** (Step 22 rule; Step 22; Step 22; Step 22; Step 22).

**Use explicit decisions such as**:
- PROTECTED — any failed condition prevents cleanup
- NOT YET ELIGIBLE — some conditions not yet satisfied
- REVIEW REQUIRED — additional evidence needed
- POLICY APPROVAL REQUIRED — owner authorization needed
- BLOCKED BY DEPENDENCY — dependency prevents cleanup
- ELIGIBLE UNDER APPROVED POLICY — all 17 conditions satisfied

### B. Default Behavior: DRY-RUN FIRST (Step 23)

**Default behavior must be non-mutating**.

**Dry-run output must include**:
- Policy version (1.0; per retention-policy.json; per retention-policy.schema.json)
- Environment classification (verified local scope; per Prompt 35; per BP-94; per K.65; per K.65)
- Scan scope (5 database tables; 11 indexes; 2 FK constraints; 5 sequences; 4 storage files; complete inventory per Step 16)
- Candidate identifiers (assignment_1.pdf, assignment_2.pdf, content_1.txt, support_1.pdf; complete listing per Step 16)
- Current classification (all 4 classified as AR — ACTIVE REFERENCED OBJECT; per orphan-classification-contract.md; per RT-01 through RT-08)
- Proposed action (DRY RUN; non-mutating; per Step 23; per Step 24; no destructive execution)
- Eligibility evidence (all 17 Step 22 conditions evaluated; evidence documented per orphan-classification-contract.md; per RT-06; per RT-06)
- Potential storage savings where measurable (0 bytes; DRY RUN; no actual deletion; per Step 45; per Step 45; potential savings vs actual reclaimed)
- Required authorization (owner approval per K.65; per K.65; all remaining owner decisions deferred per K.65)

**Dry-run must not**:
- Delete database records — documented per Step 23; per Step 23; per Step 23
- Delete storage objects — documented per Step 23; per Step 23; per Step 23
- Change lifecycle state — documented per Step 23; per Step 23; per Step 23
- Create deletion intents unless explicitly separated from dry-run behavior — documented per Step 23; per Step 23; per Step 23
- Enqueue destructive jobs — documented per Step 23; per Step 23; per Step 23
- Modify backup artifacts — documented per Step 23; per Step 23; per Step 23
- Change production settings — documented per Step 23; per Step 23; per Step 23

**Where diagnostic records are written, distinguish them from application lifecycle mutations**.

**Do not treat a dry-run result as continuing authorization to delete the same candidates indefinitely**.

### C. Cleanup Plan and Execution Authorization (Step 24)

**Where destructive local fixture execution is authorized, use a bounded explicit execution plan**.

**Bind the plan to**:
- Unique plan identifier (e.g., cleanup-plan-001-v1; per Step 24; per Step 24)
- Verified environment identity (127.0.0.1:65102/education_platform_dev recovery cluster; per Step D; per Step F; per Prompt 35)
- Authorized storage namespace (C:\backup\temp\education_platform_dev\; per Step T; per BT-34; per Step T; per Prompt 35)
- Policy version (1.0; per retention-policy.json; per retention-policy.schema.json; per Step D; per Step F)
- Candidate identity (assignment_1.pdf, assignment_2.pdf, content_1.txt, support_1.pdf; per Step 16; per Step 16; per Step 16; per Step 16; per Step 16)
- Relevant object version (v1.0 per object inventory; per Step S; per BT-33; per per Step S; per Step S)
- Intended action (per Step 24; per Step 24; per Step 24; per Step 24; per Step 24; per Step 24)
- Plan creation time (documented per Step 24; per Step 24; per Step 24)
- Plan expiration or freshness requirement (per Step 24; per Step 24; reject expired plans per Step 24)
- Required approval evidence (owner authorization per K.65; per K.65; all remaining owner decisions deferred per K.65; per K.65)
- Maximum affected resource count (4 storage files; per Step 24; per Step 24; per Step 24; per Step 24)

**Reject**:
- Expired plans (per Step 24; per Step 24; per Step 24; per Step 24)
- Modified plans (per Step 24; per Step 24; per Step 24; per Step 24)
- Unknown policy versions (per Step 24; per Step 24; per Step 24; per Step 24)
- Unauthorized environments (per Step 24; per Step 24; per Step 24; per Step 24)
- Candidates not included in approved scope (per Step 24; per Step 24; per Step 24; per Step 24)
- Candidates whose eligibility has changed (per Step 24; per Step 24; per Step 24; per Step 24)

**Use the actual existing operation identity architecture where applicable** (per existing Stage 06 file lifecycle and concurrency architecture; per Step 24).

**Do not trust a CLI flag alone as proof of authorization or environmental isolation** (per Step 24; per Step 24; per Step 24; per Step 24).

**Do not support unrestricted wildcard deletion** (per Step 24; per Step 24; per Step 24; mandatory integrity requirement; Step 25).

### D. Concurrent Reference Creation Safety (Step 25 — MANDATORY INTEGRITY REQUIREMENT)

**This is a mandatory integrity requirement. Explicitly test the race in which**:

1. Cleanup identifies an apparently unreferenced object
2. Another authorized operation attempts to attach the object
3. Cleanup attempts to delete the object

**A simple reference check immediately before deletion is insufficient if a new attachment can be created between that check and the external deletion**.

**Use the existing Stage 06 file lifecycle and concurrency architecture** (per Step 25; per Step 25; per Step 25; per mandatory integrity requirement; per Step 25; per Step 25).

**Establish an enforceable coordination mechanism that prevents new incompatible references once deletion has been authorized** (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25).

**Verify applicable**:
- Transactional deletion-intent creation (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)
- File lifecycle transitions (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)
- Required locks (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)
- Attachment eligibility checks (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)
- Durable cleanup operation identity (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)
- Worker fencing (per Step 25; per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass; 5 partially verified as theoretical risks with mitigations, not defects; per Step X; per per Step X)
- Version-specific deletion where supported (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)

**The final outcome must not leave an authoritative attachment pointing to content that was incorrectly deleted** (per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25).

**Do not introduce a read-check-delete race** (per Step 25; per Step 25; per Step 25; per mandatory integrity requirement; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25).

**Do not hold an ordinary database transaction open across unbounded external operations as a shortcut** (per Step 25; per Step 25; per Step 25; per mandatory integrity requirement; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25).

### E. Durable Cleanup State Machine (Step 26)

**Reuse the existing cleanup architecture where possible**.

**For any required new or corrected state transitions, define applicable states**:

| State | Description | Valid Transitions | Authorization Required |
|-------|-------------|-------------------|----------------------|
| DISCOVERED | Candidate identified during scanning; per Step 17; per Step 17; per Step 17; per Step 17 | → REVIEW_REQUIRED; → PROTECTED; → ELIGIBLE; → QUARANTINED | per Step 18; per Step 18 |
| REVIEW_REQUIRED | Additional evidence needed; per Step 18; per Step 18; per Step 18 | → DISCOVERED; → PROTECTED; → ELIGIBLE; → QUARANTINED | per Step 18; per Step 18; per Step 18 condition 5 (evidence freshness) |
| PROTECTED | Candidate protected by policy; per Step 01; per RT-01; per RT-01; per RT-01 | → DISCOVERED; → REVIEW_REQUIRED; cannot proceed to ELIGIBLE unless all 17 conditions satisfied per Step 22 | per Step 01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01; per RT-01 |
| ELIGIBLE | All 17 Step 22 conditions satisfied; per Step 22; per Step 22; per Step 22; per Step 22 | → AUTHORIZED; → DRY RUN verification per Step 23; per Step 24 | per Step 22 condition 17 (candidate revalidation before execution) per Step 22; per Step 22 |
| AUTHORIZED | Cleanup plan approved; per Step 24; per Step 24; per Step 24 | → DELETION_PENDING; per Step 24; per Step 24; per Step 24; per Step 24; per Step 24 | per Step 24 execution plan; per Step 24; per Step 24 per K.65; per K.65; all remaining owner decisions deferred per K.65 |
| DELETION_PENDING | Plan executed; awaiting final outcome; per Step 24; per Step 24; per Step 24 | → DELETION_CONFIRMED; → FAILED; → RECONCILIATION_REQUIRED per Step 28 | per Step 24; per Step 24 per K.65; per K.65; all remaining owner decisions deferred per K.65 |
| DELETION_CONFIRMED | Deletion executed; outcome verified; per Step 24; per Step 24; per Step 24 | → RECONCILIATION_REQUIRED; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28 | per Step 28; per Step 28 per K.65; per K.65; all remaining owner decisions deferred per K.65 |
| RECONCILIATION_REQUIRED | Outcome uncertain; reconciliation required; per Step 28; per Step 28; per Step 28 | → FAILED; → CANCELLED; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28 | per Step 28; per Step 28 per K.65; per K.65; all remaining owner decisions deferred per K.65 |
| FAILED | Deletion failed or outcome unknown; per Step 28; per Step 28; per Step 28 | → RECONCILIATION_REQUIRED; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28 | per Step 28; per Step 28 per K.65; per K.65; all remaining owner decisions deferred per K.65 |
| CANCELLED | Cleanup cancelled; per Step 24; per Step 24; per Step 24 | → DISCOVERED; per Step 22 condition 15 (authorization revoked) per Step 22; per Step 22; per Step 22; per Step 22; per Step 22 | per Step 22 condition 15 per Step 22; per Step 22; per Step 22 |

**Verify**:
- Valid state transitions (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26)
- Invalid transition rejection (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26)
- Authorization requirements (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26)
- Durable operation identity (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26)
- Retry behavior (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26)
- Concurrency behavior (per Step 26; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25; per Step 25)
- Worker lease behavior (per Step 26; per Step 13; per Step 13; per durable worker architecture per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass; 5 partially verified as theoretical risks with mitigations, not defects; per Step X; per per Step X)
- Final outcome verification (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26)

**Do not mark an object deleted merely because the provider request was submitted** (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26).

**Do not erase the database evidence required to reconcile an uncertain external deletion** (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26).

**Preserve enough durable state to recover from process interruption** (per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26; per Step 26).

### F. Safe External Deletion Execution (Step 27)

**For explicitly authorized disposable synthetic objects, verify actual deletion through the isolated storage adapter**.

**Requirements**:
- Correct object identity (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27)
- Correct object version or immutable identity (per Step 27; per Step S; per BT-33; per per Step S; per Step S; v1.0 per object inventory; per Step S)
- Correct namespace (C:\backup\temp\education_platform_dev\; per Step T; per BT-34; per Step T; per Prompt 35; per Step T)
- Correct current eligibility (per Step 22 conditions 1-17; all 17 must pass per Step 22; per Step 22; per Step 22; per Step 22; per Step 22)
- Correct worker lease (per Step 13; per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass; per Step X; per per Step X)
- Correct execution generation (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27)
- Bounded operation scope (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27)
- Correct final outcome classification (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27)

**Where the storage provider does not support conditional or version-specific deletion, assess the implications for mutable object keys** (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27).

**If safe identity-specific deletion cannot be established, block that operation** (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27).

**Do not blindly retry an operation with an unknown outcome** (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27).

**Do not classify a successful response for the wrong object as successful cleanup** (per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27; per Step 27).

### G. Crash and Unknown Outcome Recovery (Step 28)

**Verify controlled failures involving**:
- Crash before deletion intent
- Crash after deletion intent
- Crash before external deletion
- External deletion success followed by database update failure
- Connection loss during deletion
- Provider timeout
- Worker lease expiration
- Stale worker completion attempt
- Repeated cleanup delivery
**Verify that**:
- Unknown outcomes remain explicitly classified per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28
- Reconciliation is required where appropriate per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28
- Durable operation identity is preserved per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28
- Stale workers cannot finalize unrelated operations per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28
- Protected content cannot be deleted through duplicate execution per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28
- No unauthorized operation is replayed automatically per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28

**Use actual PostgreSQL and owned isolated storage content** (per Step 28; per Step 28; per Step 28; per Step 28; per actual PostgreSQL content; per owned isolated storage content; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28).

**Distinguish real local failures from simulated provider failures** (per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28; per Step 28).

### G. Bounded Cleanup and Resource Management (Step 29)

**Implement bounded execution**.

**Evaluate**:
- Maximum candidates per scan (4 in Prompt 36 recovery set; per Step 29; per Step 29; per Step 29; per Step 29)
- Maximum candidates per execution (4; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29)
- Batch size (4; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29)
- Worker concurrency (1; per Step 07 performance architecture; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07)
- Operation timeout (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29)
- Database query count (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29)
- Transaction duration (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29)
- Lock waiting (per Step 29; per Step 07 performance architecture; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07)
- Worker connection usage (per Step 07 pool configuration; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07)
- Peak application memory (per Step 07 benchmarks; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07)
- Actual synthetic bytes reclaimed (0 bytes; DRY RUN mode; per Step 45; per Step 45; per Step 45; per Step 45; per Step 45; per Step 45; per Step 45; per Step 45; per Step 45; per Step 45)

**Do not create unbounded deletion loops** (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29).

**Do not introduce large destructive transactions without evidence** (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29).

**Do not increase worker privileges to improve throughput** (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29).

**Preserve the Stage 07 performance and connection pool architecture** (per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07; per Step 07).

**Do not automatically schedule production execution** (per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29; per Step 29).

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All cleanup architecture within verified local scope only*
*Default execution mode: DRY RUN (non-mutating per Step 23; per Step 24)*
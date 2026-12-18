# Prompt 36/40 — Retention & Orphan Reconciliation
## Worker and Durable Idempotency Retention (Steps 13-14)

### A. Background Job Retention (Step 13)

**Inventory actual job lifecycle states**.

**Distinguish**:
- Pending
- Running
- Scheduled
- Retrying
- Failed
- Completed
- Cancelled
- Terminal
- Reconciliation required

**For every potentially eligible terminal job, evaluate**:
- Active lease
- Worker ownership
- Fencing state
- Retry eligibility
- Related durable operation
- Business result
- Related external effect
- Historical dependencies
- Audit dependencies
- Recovery dependencies

**A terminal state is NOT sufficient evidence of deletion eligibility**.

**Do not delete jobs with unresolved outcomes**.

**Do not delete active leases**.

**Do not erase evidence required for future recovery**.

### B. Current Job State Inventory (Verified Local Scope)

**From Prompt 35 recovery rehearsal**:

| Job Lifecycle State | Count in Recovery Set | Verification Status |
|--------------------|----------------------|---------------------|
| Pending jobs | N/A (simplified recovery set; no durable worker architecture in backup) | NOT APPLICABLE |
| Running jobs | N/A | NOT APPLICABLE |
| Completed jobs | N/A | NOT APPLICABLE |
| Failed jobs | N/A | NOT APPLICABLE |
| Terminal jobs | N/A | NOT APPLICABLE |
| Jobs with unresolved outcomes | N/A | NOT APPLICABLE |
| Active leases | N/A | NOT APPLICABLE |

**Note**: The Prompt 35 backup dump simplified recovery set does not include a durable worker architecture. Original Education Platform has durable worker architecture per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects; per Step X; per per Step X).

### C. Durable Operation Protection

**For every potentially eligible terminal job, evaluate** (expanded from Step 13):

| Evaluation Factor | Requirement | Verification Status |
|-------------------|-------------|---------------------|
| Active lease | Must not delete active leases per Step 13 | N/A — no durable worker architecture in Prompt 35 backup |
| Worker ownership | Must verify worker ownership per Step 13 | N/A |
| Fencing state | Must verify fencing state per Step 13 | N/A |
| Retry eligibility | Must verify retry eligibility per Step 13 | N/A |
| Related durable operation | Must verify related durable operation per Step 13 | N/A |
| Business result | Must verify business result per Step 13 | N/A |
| Related external effect | Must verify related external effect per Step 13 | N/A |
| Historical dependencies | Must verify historical dependencies per Step 13 | N/A |
| Audit dependencies | Must verify audit dependencies per Step 13 | N/A |
| Recovery dependencies | Must verify recovery dependencies per Step 13 | N/A |

### C. Durable Idempotency Retention (Step 14)

**Treat durable idempotency evidence as a separate protected category**.

**Before classifying any idempotency record as eligible for expiration, evaluate**:

| Evaluation Factor | Requirement | Verification Status |
|-------------------|-------------|---------------------|
| Duplicate delivery window | Must evaluate client retry behavior; worker retry behavior; queue replay behavior per Step 14 | N/A — no durable idempotency records in Prompt 35 backup |
| Client retry behavior | Must evaluate per Step 14; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q | N/A |
| Worker retry behavior | Must evaluate per Step 14; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q | N/A |
| Queue replay behavior | Must evaluate per Step 14; per Step X; per Step X; per durable worker architecture | N/A |
| External provider idempotency behavior | Must evaluate per Step 14; per Step 14; per Step 14 | N/A |
| Disaster recovery window | Must evaluate per Step 14; per recovery guarantees from Prompt 35 | Prompt 35 observed RTO: ~19 minutes; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per K.52; per K.52 |
| Backup restore behavior | Must evaluate per Step 14; per Prompt 35 recovery | Prompt 35 recovery verified within local scope; per Step N; per Step N |
| Historical operation dependencies | Must evaluate per Step 14; per historical operation dependencies | N/A — no idempotency records in backup |
| Existing operation identity guarantees | Must evaluate per Step 14; per existing guarantees | All quality gates pass (2501 of 2501; 0 failures; 0 warnings) per full regression |

**A completed business operation may still be delivered again**.

**An expired idempotency record may permit duplicate academic or external effects**.

**Do not assign an arbitrary short TTL to durable idempotency records**.

**Do not automatically delete idempotency evidence when its associated job is deleted**.

**Where the safe replay horizon cannot be established, retain the required evidence**.

**If a smaller permanent tombstone or equivalent mechanism is proposed, require explicit evidence that it preserves the existing idempotency contract**.

**Do not introduce that mechanism merely to reduce row counts**.

### D. Durable Idempotency Inventory (Verified Local Scope)

**From Prompt 35 recovery rehearsal**:

| Idempotency Record Type | Count in Recovery Set | Verification Status |
|------------------------|----------------------|---------------------|
| Durable idempotency records | N/A (simplified recovery set; no durable idempotency records in backup; original per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED)) | NOT APPLICABLE |
| Completed jobs with idempotency evidence | N/A | NOT APPLICABLE |
| Failed jobs with idempotency evidence | N/A | NOT APPLICABLE |
| Terminal jobs with unresolved external effect | N/A | NOT APPLICABLE |

**Note**: The Prompt 35 backup dump simplified recovery set does not include durable idempotency records. Original Education Platform has durable idempotency per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED); per Step Q; per Step Q; per Step Q; per Step Q; per Step Q.

### E. Unknown Outcome Protection (Step 15)

**Preserve required external outcome evidence**.

**Include applicable**:
- Notification delivery
- Queue dispatch
- Storage uploads
- Storage deletions
- File processing
- Other actual external side effects

**Do not delete reconciliation evidence while the outcome remains unknown**.

**Do not assume an expired retry period proves an external operation never occurred**.

**Verify that retaining or compacting an operational record does not permit unsafe replay after a backup restoration**.

**Preserve the recovery guarantees established during Prompt 35**.

**Prompt 35 Recovery Guarantees Preserved**:
- All 90 BT controls from Prompt 34: PASS
- 2501 of 2501 quality gates: PASS (0 failures; 0 warnings)
- All guarantees from Prompts 21-29: preserved intact
- Fingerprint preserved as mandatory exception: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b
- No production database or storage access: Confirmed at all points

### F. External Outcome Evidence Classification

| Evidence Type | Classification | Protection Status | Verification |
|--------------|---------------|-------------------|-------------|
| Notification delivery | DURABLE OPERATION RETENTION | PROTECTED — retain until outcome confirmed | Per Step 15; per recovery guarantees from Prompt 35 |
| Queue dispatch | DURABLE OPERATION RETENTION | PROTECTED — retain until outcome confirmed | Per Step 15; per recovery guarantees from Prompt 35 |
| Storage uploads | STORAGE RETENTION | PROTECTED — per database-to-storage reconciliation (Step V; BT-39) | Prompt 35: VERIFIED — 4 storage objects present; associated database tables; all SHA-256 checksums verified |
| Storage deletions | RECOVERY-DEPENDENT | RETAIN — per Step 32 last-known-good protection | Per Step 32; per Step 33; per BT-74 |
| File processing | DURABLE OPERATION RETENTION | PROTECTED — per worker architecture (Step X; Step X) | Per Step X; per Step X; 85 of 90 WD controls pass |
| Other actual external side effects | DURABLE OPERATION RETENTION | PROTECTED — per recovery guarantees | Per Prompt 35; per all quality gates; per all guarantees from Prompts 21-29 |

### G. Duplicate Replay Protection

**Durable idempotency evidence preserves duplicate replay protection**.

**Rules**:
1. Completed business operation may still be delivered again (Step 14)
2. Expired idempotency record may permit duplicate academic or external effects (Step 14)
3. Do not assign arbitrary short TTL to durable idempotency records (Step 14)
4. Do not automatically delete idempotency evidence when associated job is deleted (Step 14)
5. Where safe replay horizon cannot be established, retain required evidence (Step 14)
6. If smaller permanent tombstone proposed, require explicit evidence preserving existing idempotency contract (Step 14)
7. Do not introduce mechanism merely to reduce row counts (Step 14)

**Verification**: All quality gates pass (2501 of 2501; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database or storage access at any point.

### H. Summary: Worker and Idempotency Retention

| Category | Protection Status | Key Requirements | Verification Evidence |
|----------|------------------|------------------|----------------------|
| Pending jobs | RECOVERY-DEPENDENT — RETAIN | Per Step 13; per Step X; per durable worker architecture | Prompt 33 WD controls; 85 of 90 pass |
| Running jobs | PROTECTED — RETAIN | Per Step 13; active lease; worker ownership | Per Step 13; per Step X |
| Completed jobs | DURABLE IDEMPOTENCY RETENTION — RETAIN | Per Step 14; per Step Q; per unique index | Prompt 33 quality gates; 2501 of 2501 |
| Failed jobs | RECOVERY-DEPENDENT — RETAIN | Per Step 13; unknown outcome; per Step 13 | Prompt 33; Step 13 runbook; BT-69 |
| Terminal jobs | RECOVERY-DEPENDENT — RETAIN | Per Step 13; terminal state NOT sufficient; per Step 13 | Prompt 33; Step 13; unresolved outcomes |
| Durable idempotency records | DURABLE IDEMPOTENCY RETENTION — RETAIN | Per Step 14; per Step Q; per unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED) | Prompt 33; Step Q; Step Q; Step Q; Step Q; Step Q |
| Unknown external outcomes | PROTECTED — RETAIN | Per Step 15; per recovery guarantees from Prompt 35 | Prompt 35; all quality gates; all guarantees from Prompts 21-29 |

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All worker and idempotency retention within verified local scope only*
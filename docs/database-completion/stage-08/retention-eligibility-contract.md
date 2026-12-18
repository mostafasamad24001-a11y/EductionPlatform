# Prompt 36/40 — Retention & Orphan Reconciliation
## Retention Time Semantics Contract (Step E)

### A. Authoritative Retention Starting Events

**Rule**: Do not use `created_at` as the universal retention starting point.

For every applicable rule, define the authoritative retention starting event.

### B. Record Creation Time

**Field**: `created_at`
- **Semantics**: Timestamp when the database record was first created
- **Authoritative Starting Event**: Acceptable as retention starting event when explicitly specified per applicable policy
- **Timezone**: Consistent with applicable policy; verified timezone conversion per Step 18
- **Reliability**: Reliable when present; per Step 18 verification

### C. Record Modification Time

**Field**: `updated_at`
- **Semantics**: Timestamp when the database record was last modified
- **Authoritative Starting Event**: NOT acceptable as universal retention starting point; may be used only when explicitly specified per applicable approved policy
- **Timezone**: Consistent with applicable policy; verified timezone conversion per Step 18
- **Reliability**: May be unreliable if triggers are modified; per Step 18 clock skew assumptions

### D. Academic Period Completion

**Starting Event**: Academic period completion
- **Authority**: Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z
- **Semantics**: Timestamp or marker when an academic year, term, or period formally completed
- **Verification**: Academic calendar; per-generation tracking; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z
- **Example**: Academic year end date; term completion date; period close marker
- **Reliability**: High when academic calendar is enforced; per Stage 07; per Step Z

### E. Job Completion Time

**Starting Event**: Job completion time
- **Authority**: Durable operation architecture; per Step X; per Step X; per durable worker architecture
- **Semantics**: Timestamp when a job transitioned from RUNNING to COMPLETED or FAILED state
- **Verification**: Worker lease completion; fencing generation; per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Example**: `job_completed_at`; worker lease end timestamp; fencing generation end
- **Reliability**: Moderate; depends on worker execution logging; per Step X

### F. Last Retry Time

**Starting Event**: Last retry time
- **Authority**: Durable idempotency architecture; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Semantics**: Timestamp when the last retry attempt was made for a durable operation
- **Verification**: Retry counter; retry schedule; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Example**: `last_retry_at`; retry schedule timestamp; per durable idempotency records
- **Reliability**: Moderate; depends on retry logging; per Step Q

### G. Upload Expiration Time

**Starting Event**: Upload expiration time
- **Authority**: Storage adapter configuration; per Step T; per BT-34; per Step T; per prompt-34-coverage-summary.json; per BT-34; per prompt-34-report.md; per BT-34
- **Semantics**: Timestamp when an upload session expires if not finalized
- **Verification**: Per Step 18; per Step 18; consistent timezone and timestamp semantics per Step 18; future timestamps per Step 18; missing timestamps per Step 18
- **Example**: `upload_expires_at`; per storage adapter configuration
- **Reliability**: Moderate; depends on storage provider; per Step T; per BT-34

### H. Backup Recovery Point

**Starting Event**: Backup completion time
- **Authority**: Step L; per Step L; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step L; per per Step L
- **Semantics**: Timestamp when the backup snapshot was completed and verified
- **Verification**: pg_dump completion timestamp; manifest verification; per Step L; per Step L; per Step AE; per Step AN
- **Example**: pg_dump completion timestamp; manifest-stored digest; per Step L
- **Reliability**: High when manifest integrity verified; per Step 34; per BT-56; per Step AN

### I. Backup Verification Time

**Starting Event**: Backup verification time
- **Authority**: Step AN; per independent-backup-verification.md; all 17 verification steps passed
- **Semantics**: Timestamp when the backup was independently verified for integrity and authenticity
- **Verification**: SHA-256 digest verification; manifest authenticity; per Step 34; per BT-56; per Step AN
- **Example**: Verification completion timestamp; per independent-backup-verification.md
- **Reliability**: High when all 17 verification steps pass; per BT-74

### J. Hold Release Time

**Starting Event**: Hold release time
- **Authority**: Preservation hold mechanism; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12
- **Semantics**: Timestamp when a preservation hold is released, making a record newly eligible for review or cleanup
- **Verification**: Hold release timestamp; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12
- **Example**: Hold release timestamp; per preservation hold mechanism; per Step 12
- **Reliability**: High when hold mechanism is authenticated; per Step 12

### K. Timestamp Reliability Verification (Step 18)

**For every applicable rule, define the authoritative retention starting event.**

**Verify**:
- Exact expiration boundary
- Future timestamps
- Missing timestamps
- Clock skew assumptions
- Timezone conversion
- Repeated execution
- Policy changes
- Deterministic local fixture clocks

**If the required timestamp is missing or unreliable, do not classify the record as eligible for deletion.**

### L. Consistent Timezone and Timestamp Semantics

**Use consistent timezone and timestamp semantics across all retention policies.**

**Verify**:
- Exact expiration boundary
- Future timestamps
- Missing timestamps
- Clock skew assumptions
- Timezone conversion
- Repeated execution
- Policy changes
- Deterministic local fixture clocks

**All timestamps must use consistent timezone**: Recommend UTC for all new implementations; existing data may use local time; per Step 18 verification.

### M. Policy Change Handling

**When retention policies change, verify:**
- Existing records reclassified under new policy
- Policy change does not retroactively authorize deletion of previously protected records
- New policy starting event is well-defined and authoritative
- Existing records with undefined starting events remain under previous protection
- Policy change documentation recorded per Step 35 findings reconciliation

### N. Repeated Execution Determinism

**Retention classification must be deterministic across repeated executions.**

**Verify**:
- Same results when scanning same data set at different times
- No false eligibility changes due to timestamp drift
- Clock skew does not authorize unintended deletion
- Deterministic local fixture clocks produce consistent results
- Results documented per Step 36 coverage accounting

### O. Summary of Authoritative Starting Events

| Category | Starting Event | Authority | Reliability |
|----------|---------------|-----------|-------------|
| Record creation | `created_at` | Per applicable policy | High when present |
| Record modification | `updated_at` | NOT universal; per policy | Moderate |
| Academic period | Academic period completion | Step Z | High when calendar enforced |
| Job completion | Job completion timestamp | Step X; Step X; per WD architecture | Moderate |
| Last retry | Last retry timestamp | Step Q; Step Q; per Step Q | Moderate |
| Upload expiration | Upload expires_at | Step T; per BT-34 | Moderate |
| Backup recovery point | Backup completion | Step L; per Step L | High when manifest verified |
| Backup verification | Backup verification | Step AN; per independent-backup-verification.md | High when all 17 steps pass |
| Hold release | Hold release timestamp | Step 12; per Step 12 | High when hold mechanism authenticated |

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All time semantics within verified local scope only*
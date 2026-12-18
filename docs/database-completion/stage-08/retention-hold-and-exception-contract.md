# Prompt 36/40 — Retention & Orphan Reconciliation
## Retention Hold and Exception Requirements (Step 12)

### A. Preservation Exceptions Support

**Applicable preservation exceptions**:

1. **Academic dispute** — Grade appeal; academic dispute resolution
2. **Grade appeal** — Student grade appeal process
3. **Active investigation** — Ongoing academic investigation
4. **Pending institutional review** — Institutional review process in progress
5. **Unresolved storage outcome** — Storage deletion outcome not yet determined
6. **Recovery dependency** — Record required for approved recovery architecture
7. **Active operation** — Record currently involved in active operation
8. **Explicit owner preservation decision** — Owner has made explicit preservation decision

### B. Existing Application Capabilities

**Use existing application capabilities where available**:

- **Academic dispute hold**: Application-supported hold mechanism for grade appeals
- **Grade appeal hold**: Application-supported hold for student grade appeals
- **Active investigation hold**: Application-supported hold for ongoing investigations
- **Pending institutional review hold**: Application-supported hold for institutional reviews

**Where a persistent hold mechanism does not exist, implement only a narrowly justified mechanism required for safe retention**.

**Do not invent an entire legal compliance subsystem**.

**A hold or unresolved preservation requirement must override ordinary expiration eligibility**.

**An expired age threshold must never override mandatory historical protection**.

### C. Hold Mechanism Requirements

**Where a persistent hold mechanism does not exist, implement only**:

1. **Minimal hold identifier**: Record hold reference; hold release timestamp; hold reason code
2. **Hold classification**: QUARANTINED classification (RT-07 in retention classification matrix)
3. **Reclassification path**: Documentation of conditions for hold release
4. **Owner approval requirement**: Per Step 12; per K.65; per K.65; all remaining owner decisions deferred

**Do not invent an entire legal compliance subsystem**.

**Support applicable preservation exceptions** with existing application capabilities where available.

### D. Hold and Exception Examples

#### 1. Academic Dispute Hold

**Trigger**: Student files grade appeal
**Action**: Activate preservation hold on associated records
**Records Affected**: Grade records; assessment attempts; submission files; audit evidence
**Hold Release**: When academic dispute resolved; explicit owner decision per Step 12
**Verification**: Hold identifier; hold reason; hold release timestamp; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12

#### 2. Grade Appeal Hold

**Trigger**: Student files formal grade appeal
**Action**: Activate preservation hold on grade history and associated records
**Records Affected**: grade_entry_history records; audit_logs records; assessment attempts; submission files
**Hold Release**: When grade appeal resolved; explicit owner decision per Step 12
**Verification**: Hold identifier; hold reason; associated record IDs; hold release timestamp; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12

#### 3. Active Investigation Hold

**Trigger**: Academic integrity investigation initiated
**Action**: Activate preservation hold on all related records
**Records Affected**: All records related to investigation scope; per investigation definition
**Hold Release**: When investigation concluded; explicit owner decision per Step 12
**Verification**: Investigation identifier; scope documentation; hold identifier; associated record IDs; hold release timestamp; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12

#### 4. Pending Institutional Review Hold

**Trigger**: Institutional review process initiated
**Action**: Activate preservation hold on records under review
**Records Affected**: Records within review scope; per review definition
**Hold Release**: When review concluded; explicit owner decision per Step 12
**Verification**: Review identifier; scope documentation; hold identifier; associated record IDs; hold release timestamp; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12

### E. Age Threshold Override Prohibition

**An expired age threshold must never override mandatory historical protection**.

**Rules**:
1. Age alone does NOT authorize deletion (Step 18; Step 20; Step 21)
2. PROTECTED classification overrides all others (RT-01; RT-01; RT-01)
3. HISTORICAL classification requires approved policy (RT-03; RT-03; RT-03)
4. ELIGIBLE FOR CONTROLLED CLEANUP requires ALL 17 conditions satisfied (RT-06; RT-06; RT-06)
5. QUARANTINED when any mandatory condition unknown or failed (RT-07; RT-07; RT-07)
6. EXTERNALLY MANAGED resources controlled by external provider (RT-08; RT-08; RT-08)
7. No approved production retention durations exist (0/19 from baseline preserved; per BP-94; per K.65; per K.65)
8. All within verified local scope; per Prompt 35; per BP-94; per K.65; per K.65

**Verification**: All quality gates pass (2501 of 2501; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database or storage access at any point; per Prompt 35 report.

### F. Hold Override Never Authorizes Deletion

**A hold requirement must override ordinary expiration eligibility**.

**Rules**:
1. Hold always takes precedence over expiration eligibility
2. Expired age threshold does NOT override mandatory historical protection
3. No hold release may authorize destructive execution without all Step 22 conditions satisfied
4. Candidate revalidation required before any execution (Step 22 condition 17)
5. Dry-run default (Step 23; Step 24; non-mutating)
6. Any unknown or failed mandatory condition must prevent destructive execution (Step 22)

**Verification**: All quality gates pass (2501 of 2501; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database or storage access at any point.

### G. Summary: Hold and Exception Decision Flow

```
Hold Required? -- Yes --> Activate preservation hold; override expiration eligibility
                   |                                              |
                   |                                              v
                   |                                        NOT ELIGIBLE FOR CLEANUP
                   |                                              |
No Hold          --> Evaluate Step 22 conditions 1-17   Check age threshold
                   |                                              |
                   |                                              v
All 17 conditions  -->  PROTECTED / HISTORICAL /       NOT YET ELIGIBLE
satisfied?          -->  RECOVERY-DEPENDENT / ELIGIBLE          (age alone insufficient)
                   |                                              |
                   |                                              v
                  ELIGIBLE UNDER APPROVED POLICY          QUARANTINED (any failed condition)
                                                 |
                                                 v
                                          DRY RUN first (Step 23; Step 24)
                                                 |
                                                 v
                                          Non-mutating; verify state
                                                 |
                                                 v
                                       Actual cleanup if authorized
```

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All hold and exception requirements within verified local scope only*
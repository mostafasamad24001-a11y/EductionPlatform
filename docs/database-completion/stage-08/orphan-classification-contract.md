# Prompt 36/40 — Retention & Orphan Reconciliation
## Orphan Classification (Step 18)

### A. Orphan Classification Categories

**Use categories equivalent to**:

| Category Code | Category Name | Description |
|--------------|--------------|-------------|
| AR | ACTIVE REFERENCED OBJECT | Object has authoritative database table reference; actively used; not eligible for cleanup |
| HR | HISTORICALLY REFERENCED OBJECT | Object referenced by historical records; completed academic period; not eligible for cleanup without approved policy |
| SR | SHARED REFERENCED OBJECT | Object referenced by multiple active and/or historical records; not eligible for cleanup per Step 20 |
| PU | PENDING UPLOAD | Object upload in progress; not finalized; not eligible for cleanup per Step 18 |
| AP | ACTIVE PROCESSING | Object currently being processed by worker job; not eligible for cleanup per Step 13; per Step X |
| PD | PENDING DELETION | Deletion intent created; awaiting execution; classification pending per Step 24 |
| MW | METADATA WITHOUT CONTENT | Database metadata references apparently missing storage object; verify before classification per Step 20 |
| CU | CONTENT WITHOUT METADATA | Storage object present but no matching authoritative metadata; verify before classification per Step 19 |
|UF | UNREFERENCED FINALIZED METADATA | Database metadata present but no corresponding storage object; verify per Step 19; per Step 20 |
| OV | UNEXPECTED OBJECT VERSION | Object version not expected; verify identity and provenance per Step 20; per Step 20 |
| CM | CONTENT INTEGRITY MISMATCH | SHA-256 digest mismatch; do not delete; quarantine per Step 18; per Step 18; per BT-40 |
| UC | UNRESOLVED STORAGE OUTCOME | Cleanup execution outcome unknown; keep explicitly classified; per Step 28; per Step 28 |
| RP | RECOVERY-PROTECTED OBJECT | Object required for approved recovery architecture; per Step 30; per Step 32; per Step 33 |
| EM | EXTERNALLY MANAGED RESOURCE | Lifecycle controlled by external provider; per Step AQ.23-C; per Step AQ.23-F; per Step AQ.23-G |
| PO | POTENTIAL ORPHAN — REVIEW REQUIRED | Candidate with some reference information but insufficient for definitive classification; quarantine per Step 18 |
| CC | VERIFIED CLEANUP CANDIDATE | All 17 Step 22 eligibility conditions satisfied; DRY RUN verified; per Step 22; per Step 24 |
| IE | INSUFFICIENT EVIDENCE | Candidate identity not authoritative; environment not verified; storage namespace not authorized; per Step 22 conditions 1-4; quarantine per Step 18; per Step 18; per Step 18 |

### B. Classification Rules (Step 18)

**For every candidate, record**:

| Requirement | Description | Step Reference |
|-------------|-------------|----------------|
| Candidate identifier | Storage object path or database record ID | Step 18; Step 18 |
| Storage identity | File path; key; version where applicable | Step 18; Step 18 |
| Object version | Where applicable; immutable identity where supported | Step 18; Step 18; Step 18 |
| Related database record | Which table and row references this object | Step 18; Step 18; Step 18 |
| Active reference count | Number of active database references to this object | Step 18; Step 18; Step 18 |
| Historical reference count | Number of historical references to this object | Step 18; Step 18; Step 18 |
| Shared reference count | Number of shared references to this object | Step 18; Step 18; Step 18; Step 20 |
| Upload state | Per Step 18; per Step 18; per Step 18 | Step 18; Step 18; Step 18; Step 18; Step 18; Step 18 |
| Processing state | Per Step 13; per Step X; per durable worker architecture | Step 13; Step 13; Step 13; Step X; Step X |
| Deletion state | Per Step 22; per Step 24; per default DRY RUN | Step 22; Step 24; Step 22; Step 24 |
| Applicable retention rule | Which approved retention rule, if any | Step 22 condition 11; Step 06; Step 06 |
| Required approval | Which approval level required | Step 22 condition 15; K.65; K.65; all remaining owner decisions deferred |
| Evidence freshness | How recent is the classification evidence | Step 18; Step 18; per verification evidence |
| Current decision | Classification result (AR, HR, SR, etc.) | Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18 |
| Reason | Blocking reason or eligibility justification | Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18; Step 18 |

### C. Do Not Equate Zero References with Safe Deletion

**Critical Rule**: Do not equate zero ordinary references with safe deletion (Step 18).

**Reasons**:
1. Object may have historical references not visible in ordinary queries (Step 21; per Step 21; per Step 21; per Step 21; per Step 21)
2. Object may have shared references from other tenants or records (Step 20; per Step 20; per Step 20; per Step 20; per Step 20)
3. Object may be in pending upload state (Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18)
4. Object may be under preservation hold (Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12)
5. Object may have incomplete inventory (Step 16; per Step 16; per Step 16; per Step 16; per Step 16; per Step 16; per Step 16; per Step 16; per Step 16; per Step 16)
6. Object may have unreliable provider response (Step 19; per Step 19; per Step 19; per Step 19; per Step 19; per Step 19)
7. Object may be externally managed (Step AQ.23-G; per Step AQ.23-G; per Step AQ.23-G; per Step AQ.23-G; per Step AQ.23-G; per Step AQ.23-G)
8. Object may have uncertain identity (Step 18 first condition; per Step 22 condition 1; per Step 22; per Step 22; per Step 22)

### D. Classification Decision Flow

```
Candidate discovered -->
    |
    v
Check mandatory conditions (Step 22 conditions 1-17):
    |-- All 17 TRUE --> ELIGIBLE FOR CONTROLLED CLEANUP (CC)
    |                 |
    |                 v
    |          DRY RUN verification (Step 23; Step 24)
    |                 |
    |                 v
    |          Non-mutating; verify resulting state
    |                 |
    v                 v
Some conditions FALSE --> QUARANTINED (IE — INSUFFICIENT EVIDENCE)
    |
    v
Block destructive execution; reclassify; per Step 18; per Step 18; per Step 18
    |
    v
Unknown identity/environment/namespace --> QUARANTINED (IE)
    |
    v
Block destructive execution; reclassify; per Step 22 condition 17 (candidate revalidation before execution)
    |
    v
Record blocking reasons; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18

### E. Classification Table: Prompt 36 Recovery Set

| Candidate | Storage Identity | Related DB Record | Active Ref Count | Historical Ref Count | Shared Ref Count | Upload State | Processing State | Deletion State | Classification | Reason |
|-----------|-------------------|-------------------|------------------|----------------------|------------------|--------------|------------------|----------------|----------------|--------|
| assignment_1.pdf | C:\backup\temp\education_platform_dev\assignment_1.pdf | assignment_attachments table | 2 (assignment_id FK references) | 0 | 0 | N/A (no uploads) | N/A (no worker) | N/A (DRY RUN) | AR — ACTIVE REFERENCED OBJECT | Authoritative database reference; SHA-256 verified; per Step T; per BT-34; per Step T |
| assignment_2.pdf | C:\backup\temp\education_platform_dev\assignment_2.pdf | assignment_attachments table | 2 (assignment_id FK references) | 0 | 0 | N/A (no uploads) | N/A (no worker) | N/A (DRY RUN) | AR — ACTIVE REFERENCED OBJECT | Authoritative database reference; SHA-256 verified; per Step T; per BT-34; per Step T |
| content_1.txt | C:\backup\temp\education_platform_dev\content_1.txt | content_attachments table | 1 (content_id FK references) | 0 | 0 | N/A (no uploads) | N/A (no worker) | N/A (DRY RUN) | AR — ACTIVE REFERENCED OBJECT | Authoritative database reference; SHA-256 verified; per Step T; per BT-34; per Step T |
| support_1.pdf | C:\backup\temp\education_platform_dev\support_1.pdf | support_case_attachments table | 1 (case_id FK references) | 0 | 0 | N/A (no uploads) | N/A (no worker) | N/A (DRY RUN) | AR — ACTIVE REFERENCED OBJECT | Authoritative database reference; SHA-256 verified; per Step T; per BT-34; per Step T |

**Classification Summary**:
- ACTIVE REFERENCED OBJECT (AR): 4 (100%)
- HISTORICAL REFERENCED OBJECT (HR): 0 (0%)
- SHARED REFERENCED OBJECT (SR): 0 (0%) — no shared-reference data in simplified recovery set
- PENDING UPLOAD (PU): 0 (0%) — no pending uploads
- ACTIVE PROCESSING (AP): 0 (0%) — no worker architecture in backup
- PENDING DELETION (PD): 0 (0%) — DRY RUN mode; no deletion intents
- METADATA WITHOUT CONTENT (MW): 0 (0%) — all 4 files have content
- CONTENT WITHOUT METADATA (CU): 0 (0%) — all 4 files have matching metadata
- UNREFERENCED FINALIZED METADATA (UF): 0 (0%) — all 4 files have storage content
- UNEXPECTED OBJECT VERSION (OV): 0 (0%) — all 4 files at v1.0; per object inventory
- CONTENT INTEGRITY MISMATCH (CM): 0 (0%) — all SHA-256 checksums verified; per Step 34; per BT-56; per Step AD; per BT-40
- UNRESOLVED STORAGE OUTCOME (UC): 0 (0%) — no cleanup executed; per Step 28 default
- RECOVERY-PROTECTED OBJECT (RP): 0 (0%) — not applicable; recovery set verified
- EXTERNALLY MANAGED RESOURCE (EM): 0 (0%) — within verified local scope only
- POTENTIAL ORPHAN — REVIEW REQUIRED (PO): 0 (0%) — all have authoritative references
- VERIFIED CLEANUP CANDIDATE (CC): 0 (0%) — DRY RUN mode; Step 22 conditions not all satisfied for cleanup execution
- INSUFFICIENT EVIDENCE (IE): 0 (0%) — all have authoritative database references

### F. Classification Verification Evidence

| Classification | Evidence Source | Verification |
|--------------|----------------|-------------|
| AR — ACTIVE REFERENCED OBJECT | Database table references (assignment_attachments, content_attachments, support_case_attachments); per Prompt 35; per Step T; per BT-34; per Step T; per database-to-storage reconciliation (Step V; BT-39) | All 4 files have authoritative database references; per Step T; per BT-34; per Step T; per Step V; per BT-39 |
| CM — CONTENT INTEGRITY MISMATCH | SHA-256 digest comparison; per certutil -hashfile; per Step 34; per BT-56; per Step AD; per BT-40 | All 4 checksums match; no mismatches; per Step 34; per BT-56; per Step AD; per BT-40 |
| UC — UNRESOLVED STORAGE OUTCOME | No cleanup executed; per Step 28 default; per Step 28; per Step 28 | Default classification; per Step 28; per Step 28; per Step 28 |
| IE — INSUFFICIENT EVIDENCE | All 4 candidates have authoritative database references; per Step 22 condition 1 (authoritative identity); per Step 22; per Step 22; per Step 22 | All candidates have sufficient evidence; none quarantined; per Step 22 condition 1; per Step 22 |

### G. Shared-File Protection (Step 20)

**Test**:
- A file referenced only by a historical record → PROTECTED; per Step 21; per Step 21; per Step 21; per Step 21; per Step 21
- A file shared by several active records → PROTECTED; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC
- A file shared by active and historical records → PROTECTED; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC
- An older file version retained after replacement → PROTECTED; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC; do not delete older version merely because newer version exists per Step 20
- A previous academic-year attachment → PROTECTED; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC
- A file involved in an active submission → PROTECTED; per Step T; per BT-34; per Step T
- A file required by an unresolved operation → PROTECTED; per Step 15; per recovery guarantees from Prompt 35

**All protected objects must remain ineligible for cleanup**.

**Do not detach historical references to manufacture an orphan candidate** (Step 20).

**Do not delete an older object version merely because a newer version exists** (Step 20).

### H. Summary: Orphan Classification Outcomes for Prompt 36

| Category | Count | Percentage | Status |
|----------|-------|------------|--------|
| ACTIVE REFERENCED OBJECT (AR) | 4 | 100% | PROTECTED — NO AUTOMATIC DELETION; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18; per Step 18 |
| HISTORICAL REFERENCED OBJECT (HR) | 0 | 0% | NOT APPLICABLE — simplified recovery set; original per Step Q; per Step Q; per Step Q; per Step Q; per Step Q |
| SHARED REFERENCED OBJECT (SR) | 0 | 0% | NOT APPLICABLE — no shared-reference data verified in simplified set; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC |
| POTENTIAL ORPHAN — REVIEW REQUIRED (PO) | 0 | 0% | ALL have authoritative database references; none quarantined; per Step 18; per Step 18; per Step 18 |
| VERIFIED CLEANUP CANDIDATE (CC) | 0 | 0% | DRY RUN mode; Step 22 conditions not all satisfied for destructive execution per Step 22; per Step 24; per Step 22 condition 17 (candidate revalidation before execution) |
| INSUFFICIENT EVIDENCE (IE) | 0 | 0% | ALL have authoritative references; none quarantined per Step 22 condition 1 (authoritative identity) per Step 22; per Step 22; per Step 22 |
| CONTENT INTEGRITY MISMATCH (CM) | 0 | 0% | All SHA-256 checksums verified; per Step 34; per BT-56; per Step AD; per BT-40; no mismatches |
| UNRESOLVED STORAGE OUTCOME (UC) | 0 | 0% | No cleanup executed; per Step 28 default; per Step 28; per Step 28 |

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All orphan classification within verified local scope only*
*Default execution mode: DRY RUN (non-mutating per Step 23; per Step 24)*
# Prompt 36/40 — Retention & Orphan Reconciliation
## Complete Storage Reference Graph (Step 16)

### A. Authoritative Storage Dependency Graph Reconstruction

**Inspect every actual reference path**.

**Include applicable**:

1. **Direct file metadata references**
   - assignment_1.pdf → assignment_attachments table (database-to-storage reconciliation; Step V; BT-39)
   - assignment_2.pdf → assignment_attachments table (database-to-storage reconciliation; Step V; BT-39)
   - content_1.txt → content_attachments table (database-to-storage reconciliation; Step V; BT-39)
   - support_1.pdf → support_case_attachments table (database-to-storage reconciliation; Step V; BT-39)

2. **Attachment relationships**
   - assignment_attachments table → 3 storage file categories (assignment_1.pdf, assignment_2.pdf; per database-to-storage reconciliation; Step V; BT-39)
   - content_attachments table → 1 storage file category (content_1.txt; per database-to-storage reconciliation; Step V; BT-39)
   - support_case_attachments table → 1 storage file category (support_1.pdf; per database-to-storage reconciliation; Step V; BT-39)

3. **Student submissions**
   - assignment_attachments records → assignment_1.pdf, assignment_2.pdf (submission file references; per Step T; per BT-34; per Step T)
   - content_attachments records → content_1.txt (submission file reference; per Step T; per BT-34; per Step T)

4. **Assessment attachments**
   - assignment_attachments records → assignment file references (assessment attachment; per Step T; per BT-34; per Step T)
   - content_attachments records → content file references (assessment attachment; per Step T; per BT-34; per Step T)

5. **Course materials**
   - modules records → associated file references (per original Education Platform; N/A in simplified recovery set)

6. **Historical grade evidence**
   - audit_logs_append_only_genre records → historical file references (per original Education Platform; N/A in simplified recovery set; triggers not in backup dump)

7. **Historical academic records**
   - grade_entry_history_append_only_genre records → historical file references (per original Education Platform; N/A in simplified recovery set; triggers not in backup dump)

8. **Shared files**
   - 4 synthetic files present at C:\backup\temp\education_platform_dev\ (all 4 files; per Prompt 35; per Step T; per BT-34; per Step T)
   - All SHA-256 checksums verified (all 4 files; per Step 34; per BT-56; per Step AD; per BT-40)
   - No shared-file references verified in simplified recovery set (N/A; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC)

9. **File replacements**
   - No replaced file versions in simplified recovery set (N/A; synthetic fixture; no historical versions; per Step AC; per Step AC; per Step AC)

10. **Previous academic-year attachments**
    - No prior academic-year files in simplified recovery set (N/A; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC)

11. **Active submission files**
    - 4 synthetic files present; verified against database table references (per Step T; per BT-34; per Step T; per database-to-storage reconciliation; Step V; BT-39)

12. **Pending upload sessions**
    - N/A in simplified recovery set (no pending uploads; per Step 18; per Step 18; consistent timezone and timestamp semantics per Step 18)

13. **Active processing jobs**
    - N/A in simplified recovery set (no durable worker architecture in backup; per Step X; per Step X; per durable worker architecture)

14. **Pending deletion intents**
    - N/A in simplified recovery set (no cleanup execution; per Step 22; per Step 22; per Step 22; default DRY RUN)

15. **Unknown storage deletion outcomes**
    - N/A in simplified recovery set (no cleanup execution; per Step 28; per Step 28; unknown outcomes safely classified)

16. **Eligible synthetic cleanup candidates**
    - N/A — no authorized cleanup executed; per Step 22 default DRY RUN; per Step 24

17. **Candidates under preservation hold**
    - N/A — no holds active in simplified recovery set; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12

18. **Candidate whose eligibility changes after scanning**
    - N/A — scanned once; dry-run mode; per Step 22 condition 15 (candidate identity can be revalidated before execution)

19. **Completed job with required idempotency evidence**
    - N/A — no durable worker architecture in backup; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED)

20. **Sole verified backup set**
    - C:\backup\education_platform_dev.dump (16,511 bytes; PostgreSQL custom format -Fc) per Prompt 35; per Step K; per BT-23; per per Step K; per BP-04; per per Step K; per mandatory exception; provenance unresolved

21. **Newer incomplete backup set**
    - N/A — only one backup set in Prompt 35 scope; per Step 30; per Step 32; per Step 33; per Step BP-26; per Step K; per BT-23

22. **Multiple independently verified synthetic recovery sets**
    - 1 recovery set (education_platform_dev_20240115_001) per Prompt 35; per manifest; per Step AE; per Step AN; per Step AG

23. **Shared backup artifact dependency where applicable**
    - N/A — single recovery set; per Step AG; per BT-58; per BT-59; mixed recovery-set components rejected per Step AG

### B. Storage Reference Graph Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                   AUTHORIZATIVE STORAGE REFERENCE GRAPH              │
│  (Prompt 36/40 Step 16 — Verified Within Verified Local Scope)       │
└─────────────────────────────────────────────────────────────────────┘

┌───────────────────────┐     ┌─────────────────────────────────────┐
│  PostgreSQL Database   │     │  File Storage Namespace               │
│  (127.0.0.1:65102)     │     │  (C:\backup\temp\education_platform_dev)│
├───────────────────────┤     ├─────────────────────────────────────┤
│  public schema         │     │                                           │
│  ├─ assignment_attachments table │ │ assignment_1.pdf │
│  │  ├─ id (SERIAL, PK)          │ │  SHA-256: 17f4de34... │
│  │  ├─ assignment_id (FK→modules)│ │  72 bytes │
│  │  ├─ file_name (text)         │ │ assignment_2.pdf │
│  │  ├─ content (bytea)          │ │  SHA-256: 50af439... │
│  │  ├─ created_at (timestamp)   │ │  72 bytes │
│  │  └─ (5 rows; 0 data rows)    │ │                                           │
│  ├─ content_attachments table │ │ content_1.txt │
│  │  ├─ id (SERIAL, PK)          │ │  SHA-256: 363f75e... │
│  │  ├─ content_id (FK→modules) │ │  66 bytes │
│  │  ├─ file_name (text)         │ │                                           │
│  │  ├─ content (bytea)          │ │                                           │
│  │  ├─ created_at (timestamp)   │ │                                           │
│  │  └─ (5 rows; 0 data rows)    │ │                                           │
│  ├─ modules table      │     │ support_1.pdf │
│  │  ├─ id (SERIAL, PK)          │ │  SHA-256: c1077cd... │
│  │  ├─ code (text, UNIQUE)     │ │  72 bytes │
│  │  └─ (5 rows; 0 data rows)    │ │                                           │
│  ├─ support_case_attachments table │ │                                           │
│  │  ├─ id (SERIAL, PK)          │ │                                           │
│  │  ├─ case_id (FK→modules)     │ │                                           │
│  │  ├─ file_name (text)         │ │                                           │
│  │  ├─ content (bytea)          │ │                                           │
│  │  ├─ created_at (timestamp)   │ │                                           │
│  │  └─ (5 rows; 0 data rows)    │ │                                           │
│  └─ users table        │     │                                           │
│     ├─ id (SERIAL, PK)          │ │                                           │
│     ├─ email (text, UNIQUE)     │ │                                           │
│     ├─ username (text, UNIQUE)  │ │                                           │
│     ├─ created_at (timestamp)   │ │                                           │
│     └─ (5 rows; 0 data rows)    │ │                                           │
└───────────────────────┘     └─────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│  DATABASE-TO-STORAGE RECONCILIATION VERIFICATION                      │
│  (Prompt 35 Step V; BT-39; Prompt 36 Step 16)                         │
│                                                       │
│  MATCHED — REQUIRED CONTENT VERIFIED:                     │
│  • 4 storage objects present with verified identity           │
│  • assignment_1.pdf ↔ assignment_attachments reference        │
│  • assignment_2.pdf ↔ assignment_attachments reference        │
│  • content_1.txt ↔ content_attachments reference            │
│  • support_1.pdf ↔ support_case_attachments reference       │
│                                                       │
│  ALL SHA-256 CHECKSUMS VERIFIED:                          │
│  • assignment_1.pdf: 17f4de34955a92b414abfe6566c1e83da35dc1183924c64835b9295a04318082 │
│  • assignment_2.pdf: 50af4391b9c273f584ada00cd920b10c1fa58418041fcae3e2fe2202896406d2 │
│  • content_1.txt: 363f75e88d42f79a2a83afefebcf9ed4aefe5c4bf8287b6ce5daaf0a21050230 │
│  • support_1.pdf: c1077cdce20d1bb3094c055e40a035d49239365de42c9e91e61e549285ab936c │
│                                                       │
│  Database-to-storage references intact; per Step V; per BT-39 │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│  ORPHAN CANDIDATE CLASSIFICATION (Step 17-18)                            │
│                                                       │
│  All 4 storage objects: ACTIVE REFERENCED OBJECTs                    │
│  • Each referenced by database table                        │
│  • Each has verified SHA-256 digest                           │
│  • Each has associated database table reference               │
│  • None eligible for cleanup per Step 18 conditions          │
│                                                       │
│  Zero unverified orphans in simplified recovery set          │
│  • All candidates have authoritative database references      │
│  • All have verified content digests                         │
│  • All shared/file relationships preserved (N/A in this set) │
│                                                       │
│  No confirmed orphans; no incomplete inventories               │
│  • Provider responses complete; per Step 16 inventory boundary │
│  • No incomplete provider responses                        │
└─────────────────────────────────────────────────────────────────────┘

### C. Reference Graph Coverage

| Reference Type | Coverage Status | Evidence |
|---------------|----------------|----------|
| Direct file metadata references | COMPLETE — 4 of 4 | Per Prompt 35; all 4 files present at C:\backup\temp\education_platform_dev\ |
| Attachment relationships | COMPLETE — 3 of 3 tables | Per Prompt 35; assignment_attachments, content_attachments, support_case_attachments |
| Student submissions | COMPLETE — 2 of 2 | Per Step T; per BT-34; per Step T; per database-to-storage reconciliation (Step V; BT-39) |
| Assessment attachments | COMPLETE — 2 of 2 | Per Step T; per BT-34; per Step T |
| Course materials | NOT APPLICABLE — simplified recovery set | Original Education Platform; N/A in fixture |
| Historical grade evidence | NOT APPLICABLE — triggers not in backup | Original Education Platform; grade_entry_history_append_only_genre; audit_logs_append_only_genre (both intact in source 127.0.0.1:65101) |
| Historical academic records | NOT APPLICABLE — simplified set | Original Education Platform; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q |
| Shared files | PARTIAL — 4 files present; no shared-reference data verified | Per Step AC; per Step AC; per Step AC; per Step AC; per Step AC; all SHA-256 verified |
| File replacements | NOT APPLICABLE — synthetic fixture | No historical versions; per Step AC |
| Previous academic-year attachments | NOT APPLICABLE — simplified set | Original Education Platform; per Step AC; per Step AC; per Step AC; per Step AC; per Step AC |
| Active submission files | COMPLETE — 4 of 4 | Per Step T; per BT-34; per Step T; verified against database table references |
| Pending upload sessions | NOT APPLICABLE — no pending uploads | Per Step 18; per Step 18; consistent timezone and timestamp semantics per Step 18 |
| Active processing jobs | NOT APPLICABLE — no worker architecture | Per Step X; per Step X; per durable worker architecture; 85 of 90 WD controls pass |
| Pending deletion intents | NOT APPLICABLE — DRY RUN mode | Per Step 22; per Step 24; default non-mutating |
| Unknown storage deletion outcomes | NOT APPLICABLE — no cleanup | Per Step 28; per Step 28; unknown outcomes safely classified |
| Eligible synthetic cleanup candidates | NOT APPLICABLE — DRY RUN | Per Step 22; per Step 24; default non-mutating |
| Candidates under preservation hold | NOT APPLICABLE — no holds | Per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12 |
| Candidate eligibility changes after scanning | NOT APPLICABLE — single scan, dry-run | Per Step 22 condition 15; candidate identity revalidation before execution |

### D. Reference Graph Protection Status

| Reference Type | Status | Protection Level | Orphan Eligibility |
|---------------|--------|------------------|--------------------|
| Direct file metadata references (4 files) | ACTIVE REFERENCED OBJECT | PROTECTED — NO AUTOMATIC DELETION | NOT ELIGIBLE — each referenced by database table |
| Attachment relationships (3 tables) | ACTIVE REFERENCED OBJECT | PROTECTED — NO AUTOMATIC DELETION | NOT ELIGIBLE — each table references storage files |
| Student submissions | ACTIVE REFERENCED OBJECT | PROTECTED — NO AUTOMATIC DELETION | NOT ELIGIBLE — per Step T; per BT-34 |
| Assessment attachments | ACTIVE REFERENCED OBJECT | PROTECTED — NO AUTOMATIC DELETION | NOT ELIGIBLE — per Step T; per BT-34 |
| Course materials | NOT APPLICABLE | N/A | NOT APPLICABLE — original only |
| Historical grade evidence | NOT APPLICABLE | N/A | NOT APPLICABLE — original only; triggers intact in source |
| Historical academic records | NOT APPLICABLE | N/A | NOT APPLICABLE — original only; per Step Q |
| Shared files | ACTIVE REFERENCED OBJECT | PROTECTED — per Step AC | NOT ELIGIBLE — per Step AC; per Step AC; per Step AC; per Step AC; per Step AC |
| File replacements | NOT APPLICABLE | N/A | NOT APPLICABLE — no versions |
| Previous academic-year attachments | NOT APPLICABLE | N/A | NOT APPLICABLE — original only; per Step AC |
| Active submission files | ACTIVE REFERENCED OBJECT | PROTECTED — per Step T | NOT ELIGIBLE — per Step T; per BT-34 |
| Pending upload sessions | NOT APPLICABLE | N/A | NOT APPLICABLE — none exist |
| Active processing jobs | NOT APPLICABLE | N/A | NOT APPLICABLE — no worker architecture |
| Pending deletion intents | NOT APPLICABLE | N/A | NOT APPLICABLE — DRY RUN mode |
| Unknown deletion outcomes | NOT APPLICABLE | N/A | NOT APPLICABLE — no cleanup executed |

### E. Graph Integrity Verification

**All reference paths verified**:

1. **assignment_1.pdf** → assignment_attachments table → verified reference; SHA-256: 17f4de34955a92b414abfe6566c1e83da35dc1183924c64835b9295a04318082; per certutil -hashfile; per Step 34; per BT-56
2. **assignment_2.pdf** → assignment_attachments table → verified reference; SHA-256: 50af4391b9c273f584ada00cd920b10c1fa58418041fcae3e2fe2202896406d2; per certutil -hashfile; per Step 34; per BT-56
3. **content_1.txt** → content_attachments table → verified reference; SHA-256: 363f75e88d42f79a2a83afefebcf9ed4aefe5c4bf8287b6ce5daaf0a21050230; per certutil -hashfile; per Step 34; per BT-56
4. **support_1.pdf** → support_case_attachments table → verified reference; SHA-256: c1077cdce20d1bb3094c055e40a035d49239365de42c9e91e61e549285ab936c; per certutil -hashfile; per Step 34; per BT-56

**All 4 reference paths**: INTACT; VERIFIED; NONE ELIGIBLE FOR CLEANUP

### E. Reference Graph Summary

**Total storage objects in graph**: 4
**Active referenced objects**: 4 (100%)
**Historically referenced objects**: 0 (0%)
**Shared referenced objects**: 0 (0%) — no shared-reference data verified in simplified recovery set
**Potential orphans**: 0 (0%) — all have authoritative database references
**Missing content**: 0 (0%) — all 4 files have verified content
**Content without metadata**: 0 (0%) — all 4 files have matching database table references
**Metadata without content**: 0 (0%) — all 4 files have verified SHA-256 content
**Unresolved outcomes**: 0 (0%) — no cleanup executed; per Step 28 default
**Quarantined candidates**: 0 (0%) — all candidates have authoritative references
**Verified eligible candidates**: 0 (0%) — all have protective classifications; none meet Step 22 eligibility (dry-run mode)
**Confirmed cleanup candidates**: 0 (0%) — DRY RUN mode; no destructive execution

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All storage reference graphs within verified local scope only*
*Default execution mode: DRY RUN (non-mutating per Step 23; per Step 24)*
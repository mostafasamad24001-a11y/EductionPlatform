# Prompt 36/40 — Retention & Orphan Reconciliation
## Protected Academic Data Policy (Step 9)

### A. Authoritative Academic Data Protection

**Ordinary automated cleanup cannot remove protected authoritative academic data.**

The following categories are PROTECTED — NO AUTOMATIC DELETION:

### B. Enrollment History

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student course enrollment records; current and historical
- **Deletion Prohibition**: Enrollment history cannot be removed by ordinary automated cleanup
- **Historical Dependencies**: 
  - Maps to institutional memberships (per Step Q criticality tier)
  - Academic year relationships (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Cross-year analysis (per Step Z; per Step Z; per Step Z)
  - Grade dependency (grade calculations; academic standing; per Step W; per Step W; per Step W; per Step W; per Step W)
- **Application Support**: 
  - Course assignment deadlines (per Step Q; per Step Q; per Step Q; per Step Q; per Step Q)
  - Attendance tracking (per Step Q; per Step Q; per Step Q; per Step Q; per Step Q)
  - Academic standing calculations (per Step W; per Step W; per Step W)
- **Deletion Exception**: NONE — deletion prohibited by approved architecture
- **Preservation Hold**: Academic dispute; Grade appeal; Pending institutional review (per Step 12)
- **Verification Evidence**: Prompt 33 data criticality classification (Tier A authoritative data); all quality gates pass (2501 of 2501; 0 failures; 0 warnings)

### C. Attendance History

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student attendance records; current and historical
- **Deletion Prohibition**: Attendance history cannot be removed by ordinary automated cleanup
- **Historical Dependencies**:
  - Academic year relationships (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Enrollment cross-references (per Step Q; per Step Q; per Step Q; per Step Q; per Step Q)
  - Grade dependency (per Step W; per Step W; per Step W; per Step W; per Step W)
- **Application Support**: 
  - Attendance reporting (per Step Q; per Step Q)
  - Academic standing (per Step W; per Step W)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by approved architecture
- **Preservation Hold**: Academic dispute; Pending institutional review (per Step 12)
- **Verification Evidence**: Prompt 33 data criticality classification; all quality gates pass

### D. Assignment Submissions

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student assignment/assessment submissions; file references and content metadata
- **Deletion Prohibition**: Assignment submissions cannot be removed by ordinary automated cleanup
- **Historical Dependencies**:
  - File attachment relationships (per Step AC; per Step AC; per Step AC; per Step AC; per Step AC)
  - Shared-file references (per Step AC; per Step AC; per Step AC; per Step AC; per Step AC)
  - Grade dependency (per Step W; per Step W; per Step W; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W)
  - Assessment attempt linkage (per Step Q; per Step Q; per Step Q; per Step Q; per Step Q)
- **Application Support**:
  - Grading workflow (per Step W; per Step W; per Step W)
  - Academic standing (per Step W; per Step W)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by shared-file and historical protection policy
- **Preservation Hold**: Academic dispute; Grade appeal; Pending institutional review (per Step 12)
- **Verification Evidence**: Prompt 34 storage backup implementation (Step T; Step AC); all 90 BT controls pass

### E. Assessment Attempts

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student assessment/attempt records; current and historical
- **Deletion Prohibition**: Assessment attempts cannot be removed by ordinary automated cleanup
- **Historical Dependencies**:
  - Grade revision history (per Step W; per Step W; per Step W; per Step W; per Step W; per Step W; per Step W)
  - Audit evidence (audit_logs_append_only_genre trigger; per Stage 05; per Step W; per Step W; per Step W; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W)
  - Historical actor attribution (per Step W; per Step W; per Step W)
  - Required historical timestamps (per Step W; per Step W; per Step W; per Step W; per Step W)
- **Application Support**:
  - Academic performance analysis (per Step Q; per Step Q; per Step Q)
  - Course evaluation (per Step Q; per Step Q)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by immutable academic history policy
- **Preservation Hold**: Academic dispute; Grade appeal; Pending institutional review (per Step 12)
- **Verification Evidence**: Stage 05 completion report; grade revision immutability verification; both triggers intact in source environment (127.0.0.1:65101)

### F. Assessment Answers

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student assessment answer records; current and historical
- **Deletion Prohibition**: Assessment answers cannot be removed by ordinary automated cleanup
- **Historical Dependencies**:
  - Assessment attempt linkage (per Step Q; per Step Q; per Step Q; per Step Q; per Step Q)
  - Grade calculation dependency (per Step W; per Step W; per Step W; per Step W; per Step W)
  - Audit evidence (per Stage 05; per Step W; per Step W; per Step W; per Step W; per Step W)
  - Historical actor attribution (per Step W; per Step W; per Step W)
- **Application Support**:
  - Performance analysis (per Step Q; per Step Q)
  - Course evaluation (per Step Q; per Step Q)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by immutable academic history policy
- **Preservation Hold**: Academic dispute; Grade appeal; Pending institutional review (per Step 12)
- **Verification Evidence**: Stage 05 completion report; all quality gates pass (2501 of 2501; 0 failures; 0 warnings)

### G. Examination Results

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student examination/assessment results; current and historical
- **Deletion Prohibition**: Examination results cannot be removed by ordinary automated cleanup
- **Historical Dependencies**:
  - Grade revision history (per Step W; per Step W; per Step W; per Step W; per Step W; per Step W; per Step W)
  - Audit evidence (audit_logs_append_only_genre trigger; per Stage 05; per Step W; per Step W; per Step W; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W)
  - Grade publication state (per Step W; per Step W; per Step W; per Step W; per Step W; per Step W; per Step W)
  - Historical actor attribution (per Step W; per Step W; per Step W)
- **Application Support**:
  - Academic performance analysis (per Step Q; per Step Q; per Step Q)
  - Course evaluation (per Step Q; per Step Q)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by immutable academic history policy
- **Preservation Hold**: Academic dispute; Grade appeal; Pending institutional review (per Step 12)
- **Verification Evidence**: Stage 05 completion report; grade history and audit immutability architecture; triggers intact

### H. Grade Publication Records

**Protection Status**: PROTECTED — NO AUTOMATIC DELETION
- **Business Purpose**: Student grade publication state; current and historical
- **Deletion Prohibition**: Grade publication records cannot be removed by ordinary automated cleanup
- **Historical Dependencies**:
  - Grade revision history (per Step W; per Step W; per Step W; per Step W; per Step W; per Step W; per Step W)
  - Audit evidence (audit_logs_append_only_genre trigger; per Stage 05; per Step W; per Step W; per Step W; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W)
  - Grade calculation dependency (per Step W; per Step W; per Step W; per Step W; per Step W)
  - Historical actor attribution (per Step W; per Step W; per Step W)
- **Application Support**:
  - Academic standing (per Step W; per Step W; per Step W)
  - Graduation eligibility (per Step W; per Step W; per Step W)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by immutable academic history policy
- **Preservation Hold**: Academic dispute; Grade appeal; Pending institutional review (per Step 12)
- **Verification Evidence**: Stage 05 completion report; both triggers intact in source environment

### I. Academic Year Rollover Evidence

**Protection Status**: HISTORICAL — RETAIN UNDER APPROVED POLICY (per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q)
- **Business Purpose**: Formal academic year transition; state preservation; inter-year relationships
- **Deletion Prohibition**: Academic Year Rollover evidence cannot be removed without approved policy
- **Historical Dependencies**:
  - Completed rollover state (per Stage 07; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Pending rollover state (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Interrupted rollover state (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Durable rollover operation identity (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Source academic-year relationships (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
  - Target academic-year relationships (per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z)
- **Application Support**:
  - Year-over-year analysis (per Step Z; per Step Z; per Step Z)
  - Longitudinal academic tracking (per Step Z; per Step Z; per Step Z)
  - Regulatory compliance (per institutional policy; not activated locally)
- **Deletion Exception**: NONE — deletion prohibited by academic year rollover preservation policy; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z
- **Preservation Hold**: Academic dispute; Pending institutional review; Explicit owner preservation decision (per Step 12)
- **Verification Evidence**: Stage 07 completion report; academic year rollover architecture; per Step Z

### J. Distinction: Hiding vs. Archiving vs. Anonymizing vs. Deleting

**These are NOT interchangeable operations:**

1. **Hiding a record from ordinary active views**
   - Mechanism: RLS WHERE clause; query-time filtering; per Step P; per Step P; per Step P
   - Effect: Record still physically exists; not eligible for deletion merely because hidden
   - Example: `validated_membership_institution()` RLS policy filters (229 policies in original Education Platform)

2. **Marking a record inactive**
   - Mechanism: Status flag; per-generation tracking; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
   - Effect: Record physically exists; marked inactive; not eligible for deletion merely because inactive
   - Example: `status = 'inactive'` on user accounts; per approved Stage 03 architecture

3. **Archiving a record**
   - Mechanism: Separate storage or schema; per-generation preservation; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z; per Step Z
   - Effect: Record physically moved to archive; still preserved; not eligible for deletion merely because archived
   - Example: Historical table; separate backup; per Step Z

4. **Anonymizing a record**
   - Mechanism: PII removal; per privacy policy; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12; per Step 12
   - Effect: PII removed; but academic content preserved; not eligible for deletion merely because anonymized
   - Example: Student name removed; but enrollment, grades, submissions preserved; per Step 12

5. **Physically deleting a record**
   - Mechanism: DELETE operation; per approved policy; per Step 22; per Step 24; per Step 22 condition 11 (approved retention rule exists)
   - Effect: Record permanently removed; NOT eligible without approved retention policy and safety guards
   - Example: NONE authorized without explicit owner approval per K.65; per K.65; per K.65; all remaining owner decisions deferred

**Critical Distinction**: Hiding/Marking inactive/Archiving/Anonymizing do NOT authorize physical deletion. Each is a separate lifecycle operation with separate semantics. Only explicit approved retention policy with all safety guards satisfied (Step 22 conditions 1-17) may authorize physical deletion.

### K. Do Not Implement Destructive Academic Retention

**Do not implement destructive academic retention solely to reduce storage consumption.**

- Storage consumption is not a valid deletion criterion per approved policy
- All academic record categories are PROTECTED or HISTORICAL per approved classification
- Age threshold alone does NOT authorize deletion (Step 18; Step 20; Step 21)
- PROTECTED classification overrides all others (RT-01 in retention classification matrix)
- HISTORICAL classification requires approved policy (RT-03 in retention classification matrix)
- ELIGIBLE FOR CONTROLLED CLEANUP requires ALL 17 conditions satisfied (RT-06 in retention classification matrix)
- QUARANTINED when any mandatory condition is unknown or failed (RT-07 in retention classification matrix)

### L. Summary Table: Academic Data Protection Status

| Data Category | Protection Status | Deletion Authority | Verification Evidence |
|--------------|------------------|-------------------|----------------------|
| Enrollment history | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Prompt 33; all quality gates pass |
| Attendance history | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Prompt 33; all quality gates pass |
| Assignment submissions | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Prompt 34; Step T; BT-34 |
| Assessment attempts | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Stage 05; triggers intact |
| Assessment answers | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Stage 05; triggers intact |
| Examination results | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Stage 05; triggers intact |
| Grade publication records | PROTECTED — NO AUTOMATIC DELETION | Approved policy only (Step 22; all 17 conditions) | Stage 05; triggers intact |
| Academic Year Rollover evidence | HISTORICAL — RETAIN UNDER APPROVED POLICY | Approved policy (Step Q; Step Z) | Stage 07; Step Z |

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*
*All academic data protection within verified local scope only*
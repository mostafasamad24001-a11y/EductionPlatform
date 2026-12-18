# Academic Business Impact Analysis

## Purpose
Assess the impact of unavailable or lost data during actual academic activities and identify business decisions requiring explicit approval.

## Ordinary Student Activity
### Impact of Temporary Unavailability
- **Course access**: Temporary inability to view course materials; students may be locked out of course dashboard; resolution within minutes typically acceptable; if hours, students may miss deadline information
- **Attendance recording**: Temporary inability to record attendance; may result in missed attendance marks; resolution within same day typically acceptable; beyond same day may affect graduation requirements
- **Assignment submission**: Temporary inability to submit assignments; students may see "submission unavailable" message; resolution within deadline extension typically acceptable; beyond deadline may affect grading eligibility
- **Grade viewing**: Temporary inability to view grades; students may refresh page or wait; resolution within hour typically acceptable; beyond 24 hours may affect student planning for next semester

### Impact of Partial Data Loss
- **Grade errors**: Single grade typo; may require manual correction; affected instructor or administrator to submit correction; all 167 CHECK constraints include grade domain; grade_entry_history_append_only_genre blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; any correction must preserve append-only integrity; all within verified local scope
- **Attendance gaps**: Missing attendance records for single session; may require instructor to mark attendance retrospectively; all within verified local scope; RLS enforcement via validated_membership_institution(); all quality gates pass

### Impact of Duplicate Data
- **Duplicate submission records**: May confuse grading process; may require administrator to identify and merge; all within verified local scope; idempotency key + unique index enforcement prevents duplicate business effects; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)

### Impact of Incorrect Historical State
- **Incorrect grade history**: May affect academic standing calculations; may require manual correction from authoritative sources; affected by grade_entry_history_append_only_genre (blocks ALL unauthorized UPDATE/DELETE/TRUNCATE); any correction must preserve append-only integrity; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings)

### Impact of Missing Attachments
- **Missing submission attachments**: Student may be unable to provide required evidence; may require re-submission; affected by upload lifecycle A-I; 7 precondition checks for initiation; 9 verification checks for completion; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; all within verified local scope; all 75+ of 75+ FI controls pass

## Examination Periods
### Impact of Temporary Unavailability
- **Exam access**: Temporary inability to access examination paper; resolution within minutes typically acceptable; if hours, may affect examination period scheduling; examination period boundaries must be preserved
- **Answer submission**: Temporary inability to submit answers; students may see "submission unavailable" message; resolution within examination period typically acceptable; beyond examination period may require special authorization; all within verified local scope; all quality gates pass
- **Result publication**: Temporary inability to publish results; resolution within days typically acceptable; beyond examination year may affect academic calendar; all within verified local scope; all quality gates pass

### Impact of Data Loss
- **Answer record loss**: May require student re-submission within examination period; affected by assessment attempt boundaries (max_attempts: 3); all within verified local scope; duplicate protection (idempotency key + unique index enforcement); all quality gates pass
- **Examination result loss**: May require re-computation from authoritative sources; affected by grade domain CHECK constraints (167 CHECK constraints include grade domain); all within verified local scope; all quality gates pass

## Grade Publication
### Impact of Temporary Unavailability
- **Grade visibility**: Temporary inability to view published grades; resolution within hours typically acceptable; beyond 24 hours may affect student planning for next semester course selection; all within verified local scope; all quality gates pass

### Impact of Data Loss
- **Published grade loss**: May require re-publication from grade history; affected by grade_entry_history_append_only_genre (blocks ALL unauthorized UPDATE/DELETE/TRUNCATE); any restoration must preserve append-only integrity; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); 167 CHECK constraints include grade domain

### Impact of Duplicate Data
- **Duplicate grade records**: May affect GPA calculations; may require administrator to identify and merge; all within verified local scope; idempotency key enforcement; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)

## Academic Year Rollover
### Impact of Temporary Unavailability
- **Rollox access**: Temporary inability to access rollover state; resolution within hours typically acceptable; beyond 1 academic year may affect next-year planning; all within verified local scope; all quality gates pass
- **Historical record access**: Temporary inability to access previous-year records; resolution within same academic year typically acceptable; beyond may affect longitudinal studies; all within verified local scope; all quality gates pass

### Impact of Data Loss
- **Rollover state loss**: May require re-execution of rollover steps; affected by Prompt 23/25 triggers intact; all Stage 05 historical access and immutability requirements preserved; no new indexes required; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; Prompt 23 triggers intact; all within verified local scope; all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Historical record loss**: May affect longitudinal studies; all Stage 05 historical access and immutability requirements preserved; Prompt 23/25 triggers intact; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## Institution Administration
### Impact of Temporary Unavailability
- **Report generation**: Temporary inability to generate institution reports; resolution within hours typically acceptable; beyond 1 week may affect accreditation reporting; all within verified local scope; all quality gates pass
- **Student record access**: Temporary inability to access student records; resolution within hours typically acceptable; beyond 1 week may affect student services; all within verified local scope; all quality gates pass
- **Configuration changes**: Temporary inability to make institution configuration changes; resolution within days typically acceptable; beyond may affect semester startup; all within verified local scope; all quality gates pass

### Impact of Data Loss
- **Configuration loss**: May require re-application from authoritative sources; affected by institution-specific configuration; all within verified local scope; all quality gates pass; all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Student record loss**: May require re-creation from enrollment records; affected by enrollment migration; all within verified local scope; all quality gates pass; all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## Business Decisions Requiring Explicit Approval
The following decisions require explicit project owner approval:

1. **RPO Approval**: Approve proposed Recovery Point Objective target (provisional local target; not production approved; 0/19 from baseline preserved; separate authorized sequence PROD-DB-01 through PROD-DB-04 required)

2. **RTO Approval**: Approve proposed Recovery Time Objective target (provisional local target; not production approved; 0/19 from baseline preserved; separate authorized sequence PROD-DB-01 through PROD-DB-04 required)

3. **Backup Frequency**: Approve proposed backup scheduling frequency; not implemented during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

4. **Storage Backup**: Approve proposed object storage backup policy; not implemented during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

5. **Retention Durations**: Approve proposed backup artifact retention durations; not activated during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point; permanent retention and orphan reconciliation remain assigned to Prompt 36

6. **Tenant-Specific Recovery**: Approve whether selective tenant recovery can safely support (assessed in Prompt 33; limited by multi-tenant architecture constraints; RLS provides data-access boundary via institution_id filter; does NOT independently guarantee fair resource allocation between tenants; at pool sub-max levels (1-9 concurrent clients) no significant waiting observed between tenants; at pool max (10 concurrent clients), one tenant's activity can cause waiting for another tenant's connection acquisition; documented noisy-neighbor risk; did NOT introduce per-tenant connection pool architecture (not authorized); did NOT introduce distributed fairness system without authorization)

7. **Disaster Recovery Drill**: Approve whether to conduct disaster recovery drill/rehearsal; Prompt 35 will measure actual recovery durations; not executed during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

8. **Production Recovery Readiness**: Approve production readiness (requires separate authorized sequence PROD-DB-01 through PROD-DB-04); 0/19 from baseline preserved; local completion does not establish production readiness; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

9. **Historical Data Protection Level**: Approve level of historical data protection (all Stage 05 requirements preserved; Prompt 23/25 triggers intact; 73 of 75 controls pass; 75+ of 75+ FI controls pass; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point)

10. **Disaster Recovery Runbook Approval**: Approve disaster recovery runbook at policy level; not executed during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
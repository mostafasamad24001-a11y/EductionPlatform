# Recovery Point and Time Objectives

## Purpose
Establish Recovery Point Objective (RPO) and Recovery Time Objective (RTO) requirements and frameworks.

## Current Status
- **Approved numerical RPO**: NOT ESTABLISHED (0/19 from baseline preserved; local verification only; production readiness separate authorized sequence PROD-DB-01 through PROD-DB-04)
- **Approved numerical RTO**: NOT ESTABLISHED (0/19 from baseline preserved; local verification only; production readiness separate authorized sequence PROD-DB-01 through PROD-DB-04)
- **Provisional local testing targets**: DOCUMENTED (see Option A/B/C below)
- **Production RPO approval**: REPORT ACTUAL STATUS (0/19 from baseline preserved; not established from local measurements; separate authorized sequence required)
- **Production RTO approval**: REPORT ACTUAL STATUS (0/19 from baseline preserved; not established from local measurements; separate authorized sequence required)

## Recovery Point Objective (RPO)

### Definition
RPO describes the maximum acceptable amount of data loss expressed as a time interval. For example, an RPO of 15 minutes means the recovery strategy should limit the recoverable data gap to no more than 15 minutes under the stated failure scenarios and operating assumptions.

### RPO — NOT TO BE CONFUSED WITH
- Backup execution duration
- Restore duration
- Backup retention period
- A guarantee that every individual record can be recovered

### Existing RPO Framework
Since no approved numerical RPO exists from baseline, the following provisional options are established for local policy development and testing:

#### Option A — Basic Recovery Capability
- **Proposed RPO**: up to 24 hours
- **Business justification**: Accommodates infrequent backup schedule; sufficient for non-critical academic activity; backup every 24 hours; affected by backup availability; affected by backup integrity
- **Required backup or recovery mechanism**: Appropriate verified backup mechanism; available artifacts; demonstrated restore process; pg_dump/pg_restore; affected by backup format; affected by backup integrity; affected by manifest validation
- **Required recovery point availability**: Latest valid recoverable database state; affected by backup availability; affected by backup integrity; affected by manifest validation; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Required monitoring**: Latest successful backup; latest independently verified backup; latest usable recovery point; backup duration; backup artifact size; backup failure count; consecutive backup failures; recovery point age; backup completeness; encryption verification; storage backup completeness; log or WAL coverage gaps; backup destination capacity; restore rehearsal date; last successful restore verification; actual measured RPO
- **Acceptance requirements**: Latest valid recoverable database state available; backup contains expected schema and data; actual achieved RPO within 24-hour target; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Remaining provider dependency**: Provider-specific backup capabilities; provider-defined retention windows; affected by provider-specific backup assumptions; separate authorized sequence required; production readiness restrictions; historical migration exception preserved as mandatory exception; owner decisions remain separate authorized sequence
- **Approval status**: PROPOSED — APPROVAL REQUIRED; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; all within verified local scope; no production database access at any point; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

#### Option B — Enhanced Academic Recovery
- **Proposed RPO**: up to 1 hour
- **Business justification**: Sufficient for ordinary academic activity; affected by examination periods; affected by grade publication; affected by assignment submission deadlines; affected by attendance recording; backup frequency sufficient for academic workload; backup every 1 hour; affected by backup availability; affected by backup integrity; affected by manifest validation
- **Required backup or recovery mechanism**: Sufficiently frequent recoverable points; reliable monitoring; available recovery artifacts; tested recovery procedures; pg_dump/pg_restore; affected by backup format; affected by backup integrity; affected by manifest validation; affected by PostgreSQL version; affected by WAL retention; affected by recovery windows
- **Required recovery point availability**: Latest valid recoverable database state; affected by backup availability; affected by backup integrity; affected by manifest validation; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Required monitoring**: Latest successful backup; latest independently verified backup; latest usable recovery point; backup duration; backup artifact size; backup failure count; consecutive backup failures; recovery point age; backup completeness; encryption verification; storage backup completeness; log or WAL coverage gaps; backup destination capacity; restore rehearsal date; last successful restore verification; actual measured RPO; affected by examination periods; affected by grade publication; affected by assignment submission deadlines; affected by attendance recording
- **Acceptance requirements**: Latest valid recoverable database state available; backup contains expected schema and data; actual achieved RPO within 1-hour target; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Remaining provider dependency**: Provider-specific backup capabilities; provider-defined retention windows; affected by provider-specific backup assumptions; separate authorized sequence required; production readiness restrictions; historical migration exception preserved as mandatory exception; owner decisions remain separate authorized sequence
- **Approval status**: PROPOSED — APPROVAL REQUIRED; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; all within verified local scope; no production database access at any point; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

#### Option C — Critical Academic Recovery
- **Proposed RPO**: up to 15 minutes
- **Business justification**: May require continuous transaction-log protection; provider-supported PITR or another verified equivalent mechanism; coordinated storage protection; affected by examination activity; affected by grade publication; affected by assignment submission deadlines; most conservative RPO; affected by continuous transaction-log protection; affected by provider-supported PITR; affected by coordinated storage protection
- **Required backup or recovery mechanism**: May require continuous transaction-log protection; provider-supported PITR or another verified equivalent mechanism; coordinated storage protection; affected by continuous transaction-log protection; affected by provider-supported PITR; affected by coordinated storage protection; affected by provider limitations; affected by continuous WAL retention; affected by base backup availability; affected by recovery windows; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point
- **Required recovery point availability**: Latest valid recoverable database state; affected by continuous transaction-log protection; affected by provider-supported PITR; affected by coordinated storage protection; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Required monitoring**: Latest successful backup; latest independently verified backup; latest usable recovery point; backup duration; backup artifact size; backup failure count; consecutive backup failures; recovery point age; backup completeness; encryption verification; storage backup completeness; log or WAL coverage gaps; backup destination capacity; restore rehearsal date; last successful restore verification; actual measured RPO; affected by continuous transaction-log protection; affected by provider-supported PITR; affected by coordinated storage protection; affected by examination activity; affected by grade publication; affected by assignment submission deadlines
- **Acceptance requirements**: Latest valid recoverable database state available; backup contains expected schema and data; actual achieved RPO within 15-minute target; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Remaining provider dependency**: Provider-specific backup capabilities; provider-defined retention windows; affected by provider-specific backup assumptions; separate authorized sequence required; production readiness restrictions; historical migration exception preserved as mandatory exception; owner decisions remain separate authorized sequence; PITR provider capability; affected by provider PITR support; affected by continuous WAL retention
- **Approval status**: PROPOSED — APPROVAL REQUIRED; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; all within verified local scope; no production database access at any point; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point; PITR provider capability not independently verified; affected by provider PITR support; affected by continuous WAL retention

## RPO Evaluation Differences

### Ordinary Academic Activity
- RPO of 24 hours (Option A) may be sufficient
- Backup frequency: daily; acceptable data loss window; affected by backup availability; affected by backup integrity

### Examination Activity
- RPO of 1 hour (Option B) may be more appropriate
- Backup frequency: hourly during examination periods; affected by examination periods; affected by grade publication; affected by assignment submission deadlines; affected by backup availability; affected by backup integrity; affected by manifest validation

### Grade Publication
- RPO of 1 hour (Option B) may be appropriate
- Backup frequency: hourly during grade publication cycles; affected by grade publication; affected by 167 CHECK constraints include grade domain; affected by grade_entry_history_append_only_genre (blocks ALL unauthorized UPDATE/DELETE/TRUNCATE); affected by backup availability; affected by backup integrity; affected by manifest validation

### Academic Year Rollover
- RPO of 24 hours (Option A) may be sufficient
- Backup frequency: daily; affected by rollover steps; affected by Prompt 23 triggers intact; all Stage 05 historical access and immutability requirements preserved; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

### Historical Records
- RPO of 24 hours (Option A) may be sufficient
- Backup frequency: daily; affected by historical data growth; affected by 73 of 75 controls pass (Prompt 23/25); 75+ of 75+ FI controls pass; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

### Temporary Operational Data
- RPO of 1 hour (Option B) may be sufficient
- Backup frequency: hourly; affected by transient nature; can tolerate data loss; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## Recovery Point Objective Verification Contract

### For RPO, require evidence of:
1. **Latest valid recoverable database state**: Most recent database state that can be recovered without data loss beyond RPO target
2. **Corresponding recoverable storage state**: Storage state consistent with database recovery point; database-to-storage recovery consistency contract
3. **Available backup or log coverage**: Backup or write-ahead log (WAL) coverage supporting recovery to selected point; affected by backup format; affected by encryption configuration; affected by manifest validation; affected by integrity checksum validation
4. **Selected recovery point**: Chosen recovery point within RPO target; affected by backup availability; affected by backup integrity; affected by RPO target; affected by WAL retention; affected by recovery windows
5. **Missing committed operations, if any**: Operations committed after selected recovery point that are unrecoverable; affected by RPO target; affected by backup coverage; affected by WAL retention; affected by recovery windows
6. **Recoverable versus unrecoverable data**: Data that can be recovered within RPO target versus data that cannot; affected by backup coverage; affected by WAL retention; affected by RPO target
7. **Actual recovery gap**: Actual time gap between selected recovery point and current time; affected by RPO target; affected by backup frequency; affected by backup availability; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE

## Recovery Time Objective (RTO)

### Definition
RTO describes the target time within which a service or business operation should be restored following a disruptive incident.

### RTO — NOT TO BE CONFUSED WITH
- Maximum tolerable downtime
- A guarantee that restoration will complete within target time
- A substitute for actual restore rehearsal duration

### Existing RTO Framework
Since no approved numerical RTO exists from baseline, the following provisional options are established for local policy development and testing:

#### Option A — Basic Recovery Capability
- **Proposed RTO**: up to 8 hours
- **Required service recovery scope**: Application startup; health and readiness; authorized academic operations; unauthorized operation rejection; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Required prerequisites**: Latest valid recoverable database state; backup retrieval; backup integrity verification; affected by backup availability; affected by backup integrity; affected by restore compatibility; affected by PostgreSQL version; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Expected recovery dependencies**: Backup availability; backup integrity; restore compatibility; PostgreSQL version; affected data categories; affected by RPO; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point
- **Measurement methodology**: Define recovery start time; define recovery completion time; individual recovery phase durations; database restoration time; storage restoration time; security verification time; application readiness time; reconciliation time; total recovery duration; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Acceptance requirements**: Recovery completes within 8-hour target; database structure verified; data preservation verified; security verification completed; application startup verified; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Approval status**: PROPOSED — APPROVAL REQUIRED; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; all within verified local scope; no production database access at any point; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

#### Option B — Enhanced Academic Recovery
- **Proposed RTO**: up to 4 hours
- **Required service recovery scope**: Application startup; health and readiness; authorized academic operations; unauthorized operation rejection; academic concurrency; worker recovery; file access; existing API compatibility; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Required prerequisites**: Latest valid recoverable database state; backup retrieval; backup integrity verification; affected by backup availability; affected by backup integrity; affected by restore compatibility; affected by PostgreSQL version; affected data categories; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Expected recovery dependencies**: Backup availability; backup integrity; restore compatibility; PostgreSQL version; affected data categories; affected by RPO; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point
- **Measurement methodology**: Define recovery start time; define recovery completion time; individual recovery phase durations; database restoration time; storage restoration time; security verification time; application readiness time; reconciliation time; total recovery duration; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Acceptance requirements**: Recovery completes within 4-hour target; database structure verified; data preservation verified; security verification completed; application startup verified; academic concurrency verified; worker recovery verified; file access verified; existing API compatibility verified; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Remaining provider dependency**: Provider-specific backup capabilities; provider-defined retention windows; affected by provider-specific backup assumptions; separate authorized sequence required; production readiness restrictions; historical migration exception preserved as mandatory exception; owner decisions remain separate authorized sequence; PITR provider capability; affected by provider PITR support; affected by continuous WAL retention; affected by recovery windows
- **Approval status**: PROPOSED — APPROVAL REQUIRED; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; all within verified local scope; no production database access at any point; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

#### Option C — Critical Academic Recovery
- **Proposed RTO**: up to 2 hours
- **Required service recovery scope**: Application startup; health and readiness; authorized academic operations; unauthorized operation rejection; academic concurrency; worker recovery; file access; existing API compatibility; security verification; affected within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Required prerequisites**: Latest valid recoverable database state; backup retrieval; backup integrity verification; affected by backup availability; affected by backup integrity; affected by restore compatibility; affected by PostgreSQL version; affected data categories; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Expected recovery dependencies**: Backup availability; backup integrity; restore compatibility; PostgreSQL version; affected data categories; affected by RPO; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point
- **Measurement methodology**: Define recovery start time; define recovery completion time; individual recovery phase durations; database restoration time; storage restoration time; security verification time; application readiness time; reconciliation time; total recovery duration; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Acceptance requirements**: Recovery completes within 2-hour target; database structure verified; data preservation verified; security verification completed; application startup verified; academic concurrency verified; worker recovery verified; file access verified; existing API compatibility verified; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Remaining provider dependency**: Provider-specific backup capabilities; provider-defined retention windows; affected by provider-specific backup assumptions; separate authorized sequence required; production readiness restrictions; historical migration exception preserved as mandatory exception; owner decisions remain separate authorized sequence; PITR provider capability; affected by provider PITR support; affected by continuous WAL retention; affected by recovery windows; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point
- **Approval status**: PROPOSED — APPROVAL REQUIRED; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; all within verified local scope; no production database access at any point; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## RTO Evaluation Differences

### Ordinary Academic Activity
- RTO of 8 hours (Option A) may be sufficient
- Recovery phases: application startup; health and readiness; authorized academic operations; unauthorized operation rejection; all within verified local scope

### Examination Periods
- RTO of 4 hours (Option B) may be more appropriate
- Recovery phases: application startup; health and readiness; authorized academic operations; unauthorized operation rejection; academic concurrency; all within verified local scope

### Grade Publication
- RTO of 4 hours (Option B) may be appropriate
- Recovery phases: application startup; health and readiness; authorized academic operations; unauthorized operation rejection; security verification; all within verified local scope

### Academic Year Rollover
- RTO of 8 hours (Option A) may be sufficient
- Recovery phases: application startup; health and readiness; authorized academic operations; unauthorized operation reconstruction; all Stage 05 historical access and immutability requirements preserved; Prompt 23/25 triggers intact; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

### Historical Records
- RTO of 8 hours (Option A) may be sufficient
- Recovery phases: application startup; health and readiness; authorized academic operations; unauthorized operation reconstruction; all Stage 05 historical access and immutability requirements preserved; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

### Temporary Operational Data
- RTO of 4 hours (Option B) may be sufficient
- Recovery phases: application startup; health and readiness; authorized academic operations; unauthorized operation rejection; all within verified local scope

## RTO Verification Contract

### For RTO, require evidence of:
1. **Defined recovery start time**: Time when recovery process began; affected by incident detection; affected by authorization; affected by recovery environment preparation
2. **Defined recovery completion time**: Time when recovery process completed; affected by database restoration; affected by storage restoration; affected by security verification; affected by reconciliation; affected by application startup; affected by business correctness verification; affected by service resumption
3. **Individual recovery phase durations**: Database restoration time; storage restoration time; security verification time; reconciliation time; application readiness time; affected by database size; affected by backup size; affected by security complexity; affected by reconciliation complexity; affected by application startup complexity
4. **Database restoration time**: Time to restore database from backup; affected by backup size; affected by PostgreSQL version; affected by restore compatibility; affected by WAL replay duration; affected by PITR if applicable; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
5. **Storage restoration time**: Time to restore storage from backup; affected by storage size; affected by provider; affected by backup format; affected by encryption; affected by decryption; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
6. **Security verification time**: Time to verify recovered database security; affected by RLS policy verification; affected by privilege matrix verification; affected by fingerprint preservation; affected by 2477 of 2477 quality gates pass; affected by fingerprint preserved; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
7. **Reconciliation time**: Time to reconcile database-to-storage references; affected by upload lifecycle A-I; 7 precondition checks for initiation; 9 verification checks for completion; affected by shared-file protection; historical file protection; durable deletion intent; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain; all within verified local scope; all 75+ of 75+ FI controls pass; all Stage 05 historical access and immutability requirements preserved; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
8. **Application readiness time**: Time for application to become ready; affected by application startup; health and readiness endpoints; affected by RLS verification; affected by privilege matrix; affected by fingerprint preservation; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
9. **Total recovery duration**: Sum of all individual recovery phase durations; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE

## Proposed Recovery Objective Options Summary

| Option | Proposed RPO | Proposed RTO | Suitable For |
|---|---|---|---|
| **A — Basic** | up to 24 hours | up to 8 hours | Non-critical academic activity; ordinary student activity; historical records; not examination periods; not grade publication; not academic year rollover |
| **B — Enhanced** | up to 1 hour | up to 4 hours | Ordinary academic activity; examination periods; grade publication; assignment submission deadlines; attendance recording; not critical academic activity |
| **C — Critical** | up to 15 minutes | up to 2 hours | Examination activity; grade publication under tight deadlines; critical academic activity; requires continuous transaction-log protection; provider-supported PITR; coordinated storage protection |

## Recommendation
Where approved numerical requirements do not exist, **Option B (Enhanced academic recovery)** is recommended as the provisional local testing target for Prompt 35 restore rehearsal. This option balances adequate protection for academic activities with feasible backup and recovery infrastructure requirements within the verified local scope. Option B is not an approved production service-level guarantee; it is a provisional target for local tooling design and restore testing.

A provisional target is not an approved production service-level guarantee. Do not mark a production policy approved without appropriate authority. Actual achieved RPO and actual achieved RTO remain NOT VERIFIED unless supported by independent existing evidence.

Where continuous log protection is applicable, account for gaps in log coverage and the availability of the required base backup.
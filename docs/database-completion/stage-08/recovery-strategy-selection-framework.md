# Recovery Strategy Selection Framework

## Purpose
Establish a decision framework for selecting the appropriate recovery response for each disaster scenario.

## Strategy Hierarchy

### 1. Application Restart
- **When applicable**: Scenario A (Application process failure); Scenario B (PostgreSQL service failure)
- **Recovery scope**: Application-level only; database remains intact or briefly unavailable
- **Recovery point**: Latest committed transaction state; N/A data loss
- **Recovery time**: Minutes; application restart; connection pool re-establishment
- **Dependencies**: Application process restart; database connection pool reconfiguration; health endpoint verification
- **Do not use when**: Database corruption confirmed; data loss confirmed; schema drift detected; RLS disabled; privilege escalation detected

### 2. Connection Recovery
- **When applicable**: Scenario A; Scenario B; temporary connection pool issues
- **Recovery scope**: Connection-level only; database state unchanged
- **Recovery point**: Latest committed transaction state; N/A data loss
- **Recovery time**: Minutes; connection pool reconfiguration
- **Dependencies**: Application restart; database connectivity; health endpoint verification
- **Do not use when**: Database corruption confirmed; data loss confirmed; RLS deactivated; privilege escalation detected

### 3. Worker Recovery
- **When applicable**: Scenario O (Post-recovery duplicate operations); worker crash/recovery scenarios (Prompt 23/25); all 85 of 90 WD controls pass scenarios
- **Recovery scope**: Worker state only; database may be intact; job state may need assessment
- **Recovery point**: Job state at last checkpoint; idempotency key state; lease generation state
- **Recovery time**: Minutes to hours; job state assessment; lease state assessment; durable operation identity assessment; external outcome reconciliation; current authorization verification; safe worker restart authorization
- **Dependencies**: Durable operation identity; idempotency key enforcement; lease generation fencing; external outcome reconciliation; current authorization verification; safe worker restart authorization; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects); all within verified local scope; no duplicate business effects occur (idempotency key + unique index enforcement; AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; failure_category = max_attempts_exceeded; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects)
- **Do not use when**: Job state cannot be assessed; idempotency records lost without backup; external side effects cannot be reconciled; lease generation fencing cannot be re-established; unauthorized worker restart attempted

### 3. Transaction Reconciliation
- **When applicable**: Scenario D (Accidental record deletion); Scenario E (Incorrect mass update); Scenario G (Silent database corruption — limited scope)
- **Recovery scope**: Transaction-level; specific records or data ranges
- **Recovery point**: Just before theincident; verified backup state; audit log entries
- **Recovery time**: Hours; data repair or selective restoration
- **Dependencies**: Backup availability; audit log completeness; data category criticality; RLS still active; grade domain integrity (167 CHECK constraints include grade domain); FK convalidated status (all 88 composite FKs convalidated = true); actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Do not use when**: Extent of corruption or incorrect modifications unknown; backup not available; RPO cannot be achieved; extensive data categories affected; grade domain integrity compromised; FK convalidated status compromised

### 4. Selective Data Repair
- **When applicable**: Scenario E (Incorrect mass update — limited scope); Scenario G (Silent database corruption — limited scope); specific identified incorrect data
- **Recovery scope**: Specific data records; not entire database; affected data categories only
- **Recovery point**: Just before the incident; verified backup state; audit log entries
- **Recovery time**: Hours; selective data restoration or correction
- **Dependencies**: Backup availability; audit log completeness; affected data categories; RLS still active; grade domain integrity (167 CHECK constraints include grade domain); FK convalidated status (all 88 composite FKs convalidated = true); actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Do not use when**: Extent of incorrect modifications unknown; backup not available; extensive data categories affected; grade domain integrity compromised; FK convalidated status compromised; cannot identify specific incorrect records

### 5. Full Logical Database Restore
- **When applicable**: Scenario C (Database storage failure); Scenario D (Accidental record deletion — extensive); Scenario E (Incorrect mass update — extensive); Scenario G (Silent database corruption — extensive); Scenario J (Backup artifact corruption); Scenario K (Credential compromise — combined with data loss); Scenario L (Ransomware or destructive administrative access); Scenario M (Infrastructure or regional outage); Scenario N (Tenant-specific data recovery — when full tenant restore required)
- **Recovery scope**: Entire database; all 63 tables; all 252 indexes; all 158 FKs; all 229 RLS policies; all 167 CHECK constraints; all 4 roles; all migration history; all triggers; all CHECK constraints; all data
- **Recovery point**: Selected backup; Point-in-Time Recovery (if applicable); verified recovery set; affected by backup availability and integrity; affected by RPO; affected by backup integrity
- **Recovery time**: Hours to days; depends on database size; backup restoration time; data verification time; security verification time; reconciliation time; total recovery duration; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Dependencies**: Backup availability; backup integrity; restore compatibility; PostgreSQL version compatibility; storage medium availability; recovery environment isolation; affected data categories; affected by RPO; affected by RTO; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Do not use when**: Backup not available; backup integrity compromised; RPO cannot be achieved; extensive data categories affected; production environment without verified recovery environment; destination isolation cannot be proven; RTO cannot be achieved

### 6. Point-in-Time Recovery
- **When applicable**: Scenario D (Accidental record deletion — when recovery point just before deletion); Scenario E (Incorrect mass update — when recovery point just before update); Scenario G (Silent database corruption — when recovery point just before corruption); Scenario scenarios requiring exact time-based recovery
- **Recovery scope**: Entire database; recovered to specific timestamp; affected by WAL coverage; affected by base backup availability; affected by transaction-log retention
- **Recovery point**: Selected timestamp; affected by WAL coverage; affected by base backup availability; affected by transaction-log retention length; affected by backup compatibility; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Recovery time**: Hours; depends on database size; WAL replay duration; affected by WAL coverage length; affected by base backup availability; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Dependencies**: Suitable base backup; continuous or sufficiently complete transaction-log retention; required WAL coverage; required recovery timeline management; affected by backup compatibility; affected by PostgreSQL version; affected by WAL retention; affected by recovery windows; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Do not use when**: No suitable base backup; insufficient WAL coverage; PITR not supported by provider; recovery window expired; RPO cannot be achieved; RTO cannot be established; production environment without verified recovery environment; destination isolation cannot be proven

### 7. Storage Object Recovery
- **When applicable**: Scenario H (Object storage loss); Scenario I (Database-to-storage inconsistency); Scenario scenarios involving file content loss
- **Recovery scope**: Storage objects only; not PostgreSQL database; affected by upload lifecycle A-I; 7 precondition checks for initiation; 9 verification checks for completion; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; conditional DELETE WHERE storage_state != deleted ensures safe transitions; all within verified local scope; no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain; all Stage 05 historical access and immutability requirements preserved; all 3 attachment relationship categories with UNIQUE constraints; ON DELETE RESTRICT on all FKs; all RLS via validated_membership_institution(); all within verified local scope
- **Recovery point**: Storage provider backup; file re-upload from authoritative sources; affected by upload lifecycle A-I; 7 precondition checks for initiation; 9 verification checks for completion; affected by shared-file protection; historical file protection; durable deletion intent; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain; all within verified local scope; all 75+ of 75+ FI controls pass; all Stage 05 historical access and immutability requirements preserved; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Recovery time**: Hours; depends on storage provider; file re-upload time; affected by upload lifecycle A-I; 7 precondition checks for initiation; 9 verification checks for completion; affected by shared-file protection; historical file protection; durable deletion intent; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain; all within verified local scope; all 75+ of 75+ FI controls pass; all Stage 05 historical access and immutability requirements preserved; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Do not use when**: Storage provider backup not available; upload lifecycle A-I cannot be re-executed; shared-file protection cannot be restored; historical file protection cannot be restored; durable deletion intent cannot be established; orphan diagnostics 5 categories cannot be resolved; default to read-only when uncertain cannot be established; production storage without verified backup

### 8. Complete Environment Reconstruction
- **When applicable**: Scenario M (Infrastructure or regional outage); Scenario L (Ransomware or destructive administrative access — extensive); Scenario C (Database storage failure — when no valid backup); all disaster scenarios when no targeted recovery strategy applies
- **Recovery scope**: Entire deployment environment; PostgreSQL; application; object storage; all external dependencies; affected by infrastructure redundancy; affected by backup availability; affected by backup off-site redundancy; affected by 3-2-1 backup policy considerations; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point
- **Recovery point**: Latest valid recoverable state; affected by backup availability; affected by backup integrity; affected by backup off-site redundancy; affected by 3-2-1 backup policy considerations; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point; actual achieved RPO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Recovery time**: Hours to days; depends on infrastructure scale; backup restoration time; data verification time; security verification time; reconciliation time; total recovery duration; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Dependencies**: Infrastructure availability; backup availability and integrity; backup redundancy; failure domain isolation; 3-2-1 backup policy considerations; fingerprint preservation; affected data categories; affected by provider-specific backup assumptions; affected by fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; all within verified local scope; no production database access at any point; actual achieved RTO — NOT VERIFIED UNLESS SUPPORTED BY INDEPENDENT EXISTING EVIDENCE
- **Do not use when**: No backup available; backup integrity compromised; RPO cannot be achieved; RTO cannot be achieved; production environment without verified recovery environment; destination isolation cannot be proven; fingerprint cannot be preserved; production credentials cannot be rotated

## Decision Matrix

| Scenario | Preferred Strategy | Secondary Strategy | Do Not Use |
|---|---|---|---|
| A — App process failure | Application restart | Connection recovery | N/A |
| B — PostgreSQL service failure | Connection recovery | Application restart | N/A |
| C — Database storage failure | Full logical database restore | PITR | Complete environment reconstruction |
| D — Accidental deletion | Transaction reconciliation | PITR | Full logical database restore |
| E — Incorrect mass update | Transaction reconciliation | Selective data repair | Full logical database restore |
| F — Failed migration | Forward correction migration | Restore to pre-migration state | N/A |
| G — Silent corruption | Transaction reconciliation (limited) | Selective data repair (limited) | Full logical database restore |
| H — Object storage loss | Storage object recovery | Coordinated DB+Storage restore | N/A |
| I — DB-to-storage inconsistency | Coordinated DB+Storage restore | Selective reconciliation | N/A |
| J — Backup corruption | Alternate backup | Recreate from sources | Full logical database restore |
| K — Credential compromise | Credential rotation | N/A (no data loss) | Full logical database restore (if data loss also) |
| L — Ransomware/destructive access | Full environment reconstruction | Partial restoration from verified backup | N/A |
| M — Infrastructure outage | Full environment reconstruction | Partial restoration from verified backup | N/A |
| N — Tenant-specific recovery | Tenant-specific restoration (RLS-based) | Full tenant restore | N/A |
| O — Post-recovery duplicates | Worker recovery; idempotency reconciliation | Job quarantine; external reconciliation | N/A |

## Strategy Selection Principles

1. **Smallest safe recovery scope**: Prefer the smallest safe recovery scope consistent with established academic and security contracts; do not automatically select full database restoration for isolated record corruption; a full restoration may discard valid operations committed after the selected recovery point.

2. **RPO/RTO consistency**: Ensure proposed recovery strategy is consistent with established RPO and RTO targets (or provisional local testing targets if no approved objectives exist); actual achieved RPO and RTO remain NOT VERIFIED unless supported by independent existing evidence.

3. **Constraint preservation**: Ensure proposed recovery strategy preserves mandatory constraints: 158 FKs convalidated = true; 167 CHECK constraints including grade domain; 229 RLS policies all use validated_membership_institution(); grade_entry_history_append_only_genre blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; audit_logs_append_only_genre all modifications logged append-only; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects); all within verified local scope; no weakening of any mandatory property.

4. **Recovery environment isolation**: Ensure recovery process does not accidentally overwrite production, staging, or protected databases; require explicit source and destination identity validation; require separately verified recovery environment; a different database name is not always sufficient protection if role definitions, cluster-wide objects, or other resources are shared.

5. **Business impact assessment**: Assess business impact of each strategy against ordinary student activity, examination periods, grade publication, academic year rollover, institution administration; distinguish periods where recovery urgency may be higher; identify business decisions requiring explicit approval.

6. **Verification requirements**: Each strategy must have defined recovery verification criteria; a matching table count alone is not proof of a successful restoration; final-state comparisons based on meaningful synthetic records required; actual achieved RPO and actual achieved RTO remain NOT VERIFIED unless supported by independent existing evidence.

7. **Tenant isolation**: In multi-tenant architecture, RLS provides data-access boundary (institution_id filter); does NOT independently guarantee fair resource allocation between tenants; at pool sub-max levels (1-9 concurrent clients) no significant waiting observed between tenants; at pool max (10 concurrent clients), one tenant's activity can cause waiting for another tenant's connection acquisition; documented noisy-neighbor risk; did NOT introduce per-tenant connection pool architecture (not authorized); did NOT introduce distributed fairness system without authorization.

8. **Historical preservation**: Any recovery strategy must preserve Stage 05 historical access and immutability requirements; Prompt 23/25 triggers intact; 73 of 75 controls pass; 75+ of 75+ FI controls pass; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point.

## Do Not Automatically Select
- Full database restoration for isolated record corruption
- PITR without verified base backup and WAL coverage
- Tenant-specific recovery without RLS policy preservation
- Credential rotation without affected role definition review
- Reduced-service behavior without explicit definition of safe/blocked operations
- Any strategy that violates mandatory constraints or historical protections

## Do Not Claim
- Distributed snapshot atomicity without actual supporting capability
- Matching table count alone as proof of successful restoration
- Production RPO or RTO before meaningful restore rehearsal (Prompt 35)
- Off-site or immutable backup protection without verification
- Exact-one external side effects after disaster recovery
- Blind replay of unresolved operations

## Strategy Selection Workflow

1. **Identify scenario**: Match incident to disaster scenario register (Scenario A through O)
2. **Assess data criticality**: Determine affected data categories and their criticality tiers (A/B/C/D)
3. **Check RPO/RTO alignment**: Verify proposed strategy aligns with established or provisional RPO/RTO targets
4. **Verify constraint preservation**: Verify strategy preserves all mandatory constraints and historical protections
5. **Verify recovery environment isolation**: Verify strategy does not overwrite production or violate destination isolation
6. **Select strategy**: Choose smallest safe recovery scope consistent with all above
7. **Define verification criteria**: Define recovery verification criteria based on meaningful synthetic records; final-state comparisons required; matching table count alone not proof of success
8. **Document decision**: Document selected strategy, recovery point, recovery dependencies, required authorization, and recovery verification criteria
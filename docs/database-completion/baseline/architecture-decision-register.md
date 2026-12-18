# Database Architecture Decision Register

**Evidence date:** 2026-11-26 (Asia/Baghdad)  
**Decision boundary:** This register records observed architecture and approved
program requirements; it does not pre-approve later implementation choices.

| ID | Decision or direction | Classification | Status and owner |
|---|---|---|---|
| ADR-DB-01 | Preserve PostgreSQL as the relational database and Drizzle as the schema/query layer used by the repository | Existing accepted architecture | Source verified; no provider or ORM replacement is proposed |
| ADR-DB-02 | Keep migration SQL, journal order, hashes and migration execution under the database package; do not treat Drizzle snapshots as the complete database contract | Existing accepted architecture | Source verified; detailed chain audit belongs to Stage 02 |
| ADR-DB-03 | Preserve `attendance_alerts` and `attendance_risk_policies` as documented SQL-owned tables until a separately reviewed migration/snapshot compatibility decision exists | Existing accepted architecture | Source/test verified; do not auto-convert |
| ADR-DB-04 | Use explicitly guarded local PostgreSQL and a distinct disposable test target for mutating verification | Approved program requirement | Prompt 02/03 and Prompt 04 target guards; applies to later local tests |
| ADR-DB-05 | Keep normal API runtime, migration authority, test preparation and recovery as separate operational responsibilities | Approved program requirement | Source-supported boundary; actual least-privilege role implementation remains open |
| ADR-DB-06 | Normal runtime must not require superuser, BYPASSRLS, table ownership, schema/database/role creation or unrestricted migration access | Approved program requirement | Target requirement; role choice and grants belong to Prompts 10–13 |
| ADR-DB-07 | Preserve application-level authorization when database RLS is added; treat RLS as defense in depth | Approved program requirement | Applies to all future security work; no current API behavior changed |
| ADR-DB-08 | Trusted database claims must derive from already verified server identity and validated membership/institution, and must be transaction-local | Approved program requirement | Target direction for Prompts 15–17; existing Claim Bridge is not wired into normal API calls |
| ADR-DB-09 | Request context must not leak across pooled connections, rollback, background work or tenant boundaries; failures must not fall back to a privileged client | Approved program requirement | Target requirement; verify in Prompts 15–20 |
| ADR-DB-10 | Do not grant platform administration unrestricted tenant academic access; identity/bootstrap operations need narrow pre-tenant paths | Approved program requirement | Target boundary; detailed execution model belongs to Prompt 18 |
| ADR-DB-11 | Worker access must be scoped to durable work it processes and must not inherit user tenant claims without validated identity | Approved program requirement | Target requirement; implementation belongs to Prompt 19 and Stage 06 |
| ADR-DB-12 | Preserve academic/audit history and make schema changes reproducible from version-controlled migration sources | Approved program requirement | Future schema changes require explicit migration, compatibility and regression evidence |
| ADR-DB-13 | Do not add or remove indexes without query/workload evidence; historical candidates are not an approved change list | Approved program requirement | Measurement and decision belong to Stage 07 |
| ADR-DB-14 | Keep production provider activation, backup/recovery verification and deployment approval separate from local completion | Approved program requirement | Production remains NOT APPROVED; requires explicit future authorization |
| ADR-DB-15 | Final PostgreSQL role count, exact role names, memberships, grants, ownership transfer and SECURITY DEFINER exposure | Decision requiring later verification/user approval | Prompt 10 owns the role design; no role is created or altered in Prompt 04 |
| ADR-DB-16 | Whether and how the hosted runtime can use transaction-mode pooling, prepared statements and role switching | Decision requiring later verification | Requires a concrete provider/pooler configuration and tests; no compatibility claim is made now |
| ADR-DB-17 | Recovery point/time objectives, backup schedule/storage/retention owners and production restore cadence | Decision requiring user/operator approval | Stage 08; repository runbook explicitly leaves these as operator inputs |
| ADR-DB-18 | Whether the two SQL-owned tables should ever receive Drizzle representations | Decision requiring later compatibility verification | Preserve current exceptions unless a separate forward-compatible decision proves safe |

## Application rule

The architecture contract describes current source separately from future
requirements. A program requirement does not mean its implementation exists;
an accepted architecture does not establish production verification. Update a
row's status only with evidence and authorization from the responsible prompt.


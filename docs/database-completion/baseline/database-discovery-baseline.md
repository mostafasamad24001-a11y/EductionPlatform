# Database Discovery & Audit — Historical Evidence Summary

**Evidence class:** SUPPLIED REPORT EVIDENCE and HISTORICAL AUDIT EVIDENCE.  
**Document type:** newly prepared summary of the prior conversation report; not
the original standalone audit report.  
**Assessment:** PARTIAL; sufficient evidence for local planning.  
**Provisional assessment:** 65/100.  
**Production readiness:** NOT APPROVED.

The prior report was a read-only audit of source and a local PostgreSQL
development database. Prompt 01 did not reconnect to that database, refresh its
catalog, access any records, or run tests. Counts below remain historical
local runtime observations unless explicitly called source-verified.

## Historical local runtime inventory

| Object | Historical count |
|---|---:|
| Application tables | 62 |
| Columns | 596 |
| Primary keys | 62 |
| Foreign keys | 157 |
| Unique constraints | 9 |
| CHECK constraints | 165 |
| Indexes | 246 |
| Unique indexes | 176 |
| RLS-enabled tables | 59 |
| RLS policies | 225 |
| Functions | 16 |
| Triggers | 2 |
| `public` enum types | 1 |
| SQL migration files | 47 |
| Journal entries | 47 |
| Migration snapshots | 35 |
| PostgreSQL | 16.9 |

Historical source-level ownership was 60 Drizzle-owned tables plus 2
documented SQL-owned tables: `attendance_alerts` and
`attendance_risk_policies`. Prompt 01 independently confirmed the current
source counts of 60 `pgTable` declarations, 47 migration files, 47 journal
entries, and 35 snapshots. These are source counts, not fresh runtime counts.

## Ten inherited findings

1. **DB-SEC-001 — High:** ordinary API execution was not shown to invoke the
   trusted Claim Bridge; the local role observed in the previous audit was
   SUPERUSER/BYPASSRLS and owned application tables. This does not establish a
   production vulnerability or confirmed leak.
2. **DB-SEC-002 — Medium:** local TEMP was inherited through PUBLIC, so
   role-specific TEMP revoke did not remove effective TEMP.
3. **DB-MIG-001 — Medium:** journal timestamp warnings involve migrations 0030,
   0043, and 0045; the journal transitions from 0033 to 0035.
4. **DB-MIG-002 — Medium:** local development migration history had 48 records
   against 47 recognized migrations, with one unidentified fingerprint; it
   must not be assumed to be 0034.
5. **DB-INT-001 — Medium:** `announcements.author_id`,
   `calendar_events.created_by_membership_id`, and
   `holidays.created_by_membership_id` do not independently enforce
   institution matching at the foreign-key level.
6. **DB-INT-002 — Medium:** the documented immutability semantics for
   `grade_entry_history` were not fully enforced by database permissions,
   policies, or a trigger.
7. **DB-PERF-001 — Medium:** 60 of 157 foreign keys were structural candidates
   without suitable leading-column B-tree coverage; this was not approval to
   add 60 indexes. No production workload data was available.
8. **DB-OPS-001 — High:** provider-backed production backups, recovery targets,
   production restoration, and storage recovery were not established.
9. **DB-OPS-002 — Medium:** comprehensive retention, scheduled cleanup, and
   orphan reconciliation were not established.
10. **DB-SCHEMA-001 — Low:** two documented SQL-owned tables are intentional
    exceptions to the Drizzle schema model.

The canonical status, evidence, ownership stage, production limitation, and
closure requirement for each finding are maintained in
[`../findings-register.md`](../findings-register.md).

## Six inherited dependencies

- `DB-DEP-01` — migration integrity and upgrade safety.
- `DB-DEP-02` — runtime roles, least privilege, and effective RLS.
- `DB-DEP-03` — identity, tenant context, and connection isolation.
- `DB-DEP-04` — relational integrity, concurrency, and academic history.
- `DB-DEP-05` — query performance, indexing, and workload verification.
- `DB-DEP-06` — retention, orphan handling, backup, and recovery.

See [`../dependency-ledger.md`](../dependency-ledger.md) for evidence and
separate local/production closure states.

## Supporting historical evidence

- The custom migration runner was reported to use journal order, hashes,
  transaction-per-migration, a reserved session, and an advisory lock. It was
  not run in Prompt 01.
- The prior audit reported a historical hash alias for
  `0041_notification_retry_scheduling`; this summary does not revalidate its
  behavior.
- The local role bridge and RLS tests exist in source. Historical tests do not
  prove production role membership or that ordinary API requests use the
  bridge.
- `infra/supabase/readiness-manifest.json` declares local-first behavior and
  hosted Supabase required for production; no hosted service was contacted.
- `docs/database-backup-restore.md` documents local synthetic restore drills
  and explicitly leaves provider schedule, storage, retention, RPO, and RTO as
  operator inputs.
- `docs/production-storage.md` describes a private bucket contract and limited
  dry-run-first cleanup, without claiming a production bucket was configured.

## Historical local safety notes

The earlier report records `127.0.0.1:55432`,
`education_platform_dev`, PostgreSQL 16.9, and historical test target
`campus_phase05_test_20261123`. They are historical observations only. No
connection was established during Prompt 01. Never run a mutating check against
an unverified default target.

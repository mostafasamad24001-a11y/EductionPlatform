# Database Completion Program — Production Verification Ledger

**Overall status:** NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE.

This ledger tracks production-only facts separately from local implementation.
Prompts 01–09 did not contact a hosted database, Supabase, storage, deployment,
or other provider. Prompts 07–09 used only local disposable databases; their
schema, upgrade, and application results do not establish any hosted state.
Prompts 05–06 inspected only an explicitly local, read-only migration ledger
and source/Git objects; this does not verify hosted values. Prompt 09's
fail-closed synthetic-history tests do not reconcile the protected historical
database. Do not infer production values from local configuration or
documentation.

| # | Requirement | Current status | Evidence required in a separately authorized stage |
|---:|---|---|---|
| 1 | Hosted PostgreSQL version and provider | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Approved provider metadata and server version |
| 2 | Applied production migration history | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Read-only comparison against approved release: all current runner hashes, independently supported aliases, no unidentified entries, and correct handling of timestamp ordering; local history does not establish production history |
| 3 | Production runtime database role | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Actual login identity and role attributes |
| 4 | Production migration execution role | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Actual dedicated migration role, minimum required authority, and separation from runtime; local `runner` is privileged and is not evidence |
| 5 | Production table ownership | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Catalog evidence for owner, schema, and RLS bypass behavior |
| 6 | Effective grants and inherited privileges | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Effective table, schema, database, PUBLIC, and role-membership privileges |
| 7 | Actual RLS enforcement | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Restricted-role tests against the actual approved staging/production-equivalent target |
| 8 | Tenant context propagation | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Verified identity-to-membership flow in ordinary API requests |
| 9 | Connection pooler compatibility | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Direct/session-mode migration connection for the reserved session lock, TLS verification, pooler mode, transaction/session behavior, prepared-statement compatibility |
| 10 | Production schema compatibility | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Read-only source-to-target schema and migration compatibility evidence, including unknown-history handling, independently supported aliases, timestamp warnings, snapshot-generation boundary, and existing-data preflight |
| 11 | Production workload measurements | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Approved workload, representative query plans, latency and connection measurements |
| 12 | Database backup configuration | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Provider-backed backup policy, schedule, scope, owner, and monitoring; backup prerequisites before any production migration |
| 13 | Approved recovery objectives | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Explicit owner-approved RPO and RTO and migration recovery decision |
| 14 | Isolated provider restore | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Successful restore to a new isolated target with recorded sentinels; never restore over production as part of a rehearsal |
| 15 | Supabase Auth behavior | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Authorized hosted-auth configuration and end-to-end verification |
| 16 | Supabase Storage behavior | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Authorized provider and signed upload/read/delete verification |
| 17 | Private bucket configuration | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Private visibility, file-size/MIME policy, and exact allowed origins |
| 18 | Secret management and connectivity | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Secret-manager presence and safe connectivity evidence; never copy secret values into this ledger |
| 19 | Deployment prerequisites | NOT VERIFIED — FUTURE AUTHORIZED PRODUCTION STAGE | Approved hosting, TLS, origins, roles, migration sequence, timestamp-tool compatibility decision, existing-data preflight, monitoring, backup/recovery plan, and release approval |

The local program does not require live Supabase activation. All **19/19**
entries remain NOT VERIFIED after Prompt 09 and must not be marked complete
during ordinary local implementation. Local migration and application
verification evidence does not establish production history, provider
privileges, backup, recovery, or approval. See
[`baseline/database-architecture-contract.md`](baseline/database-architecture-contract.md)
and
[`baseline/database-environment-contract.md`](baseline/database-environment-contract.md)
for the current-source boundary and future verification requirements.

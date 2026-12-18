# Migration Compatibility Matrix — updated through Prompt 09

| Database state | Known history | Final verification and compatibility | Operational restriction |
|---|---|---|---|
| Clean fresh database | Empty local disposable target plus the supported minimal `auth.users` bootstrap | Prompt 09 applied all 47 migrations, validated 47 ordered unique ledger identities, and verified a safe repeat. Normalized schema-only SHA-256: `f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2`. | Verified only for the current local canonical source and PostgreSQL 16.9. |
| Supported early checkpoint | Synthetic canonical prefix with 9 applied entries (`0008`) | 38 applied to 47; 6 populated source tables and 7 source rows preserved; repeat skipped all 47; schema matched the fresh reference. | Synthetic, not an authentic deployed snapshot. |
| Supported intermediate checkpoint | Synthetic canonical prefix with 31 applied entries (`0030`) | 16 applied to 47; 6 populated source tables and 10 source rows preserved; repeat skipped all 47; schema matched the fresh reference. | Synthetic, not an authentic deployed snapshot. |
| Supported recent checkpoint | Synthetic canonical prefix with 42 applied entries (`0042`) | 5 applied to 47; 6 populated source tables and 10 source rows preserved; repeat skipped all 47; schema matched the fresh reference. | Synthetic, not an authentic deployed snapshot. |
| Supported latest checkpoint | Synthetic canonical prefix with 46 applied entries (`0046`) | 1 applied to 47; 6 populated source tables and 10 source rows preserved; ledger-insert failure rolled back migration SQL and ledger row; retry and schema comparison passed. | Synthetic, not an authentic deployed snapshot. |
| Recognized historical alias state | The declared 0041 alias equals the current runner hash; no distinct authentic old hash is available. | Current identity passes. A distinct historical alias-only row is NOT VERIFIED. | Do not claim compatibility for a different historical hash. |
| Synthetic unknown or malformed ledger state | Unknown hash, duplicate identity, non-prefix sequence, malformed ledger, and app schema without ledger | Each scenario failed before pending SQL and preserved the inspected ledger/schema. | Do not bypass validation or repair automatically. |
| Affected historical development database | The historical ledger has 48 distinct rows, including the unresolved fingerprint recorded in Prompt 06. | **UPGRADE BLOCKED**; Prompt 09 did not connect to it. Provenance remains unresolved. | No migration until trusted provenance and compatibility evidence are established. |
| Future production database | No production connection or metadata inspection occurred. | NOT VERIFIED; production readiness remains NOT APPROVED. | Requires separate authorization, actual history reconciliation, privileges/session/TLS checks, data preflight, backup, recovery, and release approval. |

## Operational restriction

**DO NOT APPLY NEW MIGRATIONS TO THE AFFECTED HISTORICAL DATABASE UNTIL ITS
MIGRATION COMPATIBILITY IS ESTABLISHED.**

This restriction does not block independent fresh local verification or
synthetic canonical-prefix testing. Do not clone, reset, restore over, or seed
the unresolved historical record into those targets.

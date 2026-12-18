# Fingerprint Evidence Matrix — Prompt 06/40

**Target unknown fingerprint:** `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b`  
**Runner calculation:** SHA-256 of the UTF-8 string returned by
`readFileSync(file, 'utf8')`, passed to `crypto.createHash().update(string)`.  
**Repository limit:** shallow; conclusions include only available local refs
and reflogs.  
**Result:** no exact current or available historical content match.

| Evidence source | Artifact | Calculated fingerprint / metadata | Exact match to unknown? | Evidence quality | Conclusion |
|---|---|---|---|---|---|
| Local migration ledger | `education_platform_dev`, row `id=67` | `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b`; 64 lowercase hex; `created_at=1792857426383` | Exact self-match | LOCAL RUNTIME VERIFIED; read-only transaction | Unknown still exists. `created_at` is the journal `when` copied by the runner, not an execution timestamp. |
| Current canonical migration set | All 47 files in `packages/database/drizzle/*.sql`; per-file runner digests in [`migration-catalog.md`](migration-catalog.md) | 47 unique runner hashes; every file recomputed using the exact runner method | No; 0 of 47 | REPRODUCIBLE SOURCE HASHES | Unknown does not match current canonical content. |
| Current 0041 raw bytes | `packages/database/drizzle/0041_notification_retry_scheduling.sql` | `8dd4e6dbc30ff7de7c803d77739284a67aba5d892b8c95df63600fc37834ffef` | No | SOURCE BYTE HASH | Raw bytes are not the runner's hash input because the file contains invalid UTF-8 byte `0x97` in a comment. |
| Current 0041 runner input | Same 0041 file read as UTF-8 text | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` | No | EXACT RUNNER ALGORITHM | This equals the declared alias; the current 0041 ledger row therefore matches current runner content. |
| Historical 0041 Git blob | Blob `ce36d9754623f45d1a2dce94a6319129ebde2580`, path `packages/database/drizzle/0041_notification_retry_scheduling.sql` | Raw bytes `8dd4e6dbc30ff7de7c803d77739284a67aba5d892b8c95df63600fc37834ffef`; runner-decoded text `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` | No | EXACT AVAILABLE HISTORICAL GIT OBJECT | The only available historical 0041 SQL blob is byte-identical to current content; it is not a distinct legacy content artifact. |
| Historical canonical SQL objects | All 47 `.sql` blobs reachable under the migration directory from local refs and reflogs | Each path's historical raw bytes match the current path; all 47 runner hashes unique; none equals the target | No | LOCAL GIT OBJECT AUDIT | No recoverable historical migration SQL explains the unknown. Pre-shallow objects remain unavailable. |
| Declared historical alias | `LEGACY_MIGRATION_HASHES['0041_notification_retry_scheduling']` | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` | No | SOURCE VERIFIED | The alias digest equals current 0041 runner digest; unknown is not an alias match. No separate alias-only local row exists. |
| Current migration runner | `packages/database/migrate.mjs` | SHA-256 of decoded SQL string; alias fallback is scoped by tag | No fingerprint implied | SOURCE VERIFIED | Extra ledger hashes are silently ignored, not reconciled or rejected. |
| Existing alias integration test | `packages/database/tests/migrate-runner.db.test.ts` | Test computes raw `Buffer` digest `8dd4…`; runner current digest and declared alias are `67473…` | No unknown comparison | SOURCE INSPECTION ONLY; test not run | Update target matches no fresh-runner row; unchecked update count allows the test to pass without testing distinct legacy content. |
| Current journal | `packages/database/drizzle/meta/_journal.json` | 47 entries; no `when=1792857426383`, no tag/index 0034 | No | SOURCE VERIFIED | Unknown timestamp is not current journal metadata. |
| Historical journals | Three journal blobs in available history (45, 46, 47 entries) | None contains index/tag 0034 or `when=1792857426383` | No | LOCAL GIT OBJECT AUDIT | The 0033→0035 gap predates local 0046/0047 additions. The shallow boundary prevents conclusions about earlier history. |
| Current snapshots | 35 current snapshot files | No `0034_snapshot.json` | No | SOURCE VERIFIED | No current snapshot identifies a 0034 migration. |
| Historical snapshot/path history | Available Git refs and reflogs under migration metadata | No 0034 snapshot path found | No | LOCAL GIT OBJECT AUDIT | No historical 0034 snapshot is recoverable in available local history. |
| LF diagnostic variants | Each current SQL string normalized to LF before hashing | Computed for 47 files; none equals target | No | DIAGNOSTIC HASH ONLY | No current-content LF representation explains the fingerprint. |
| CRLF diagnostic variants | Each current SQL string represented with CRLF line endings before hashing | Computed for 47 files; none equals target | No | DIAGNOSTIC HASH ONLY | No current-content CRLF representation explains the fingerprint. |
| UTF-8 BOM diagnostic variants | UTF-8 BOM prepended to each current SQL string before hashing | Computed for 47 files; none equals target | No | DIAGNOSTIC HASH ONLY | No current-content BOM representation explains the fingerprint. |
| Historical discovery summary | `docs/database-completion/baseline/database-discovery-baseline.md` | Reports 48 local records / 47 recognized; no exact fingerprint value | Not applicable | HISTORICAL SUMMARY; original standalone report unavailable | Confirms an earlier count observation only, not fingerprint provenance. |
| Prompt 05 persistent report | `docs/database-completion/stage-02/prompt-05-report.md` | First available persistent record of the exact target hash; current report now carries a correction for 0041's hash method | Not a SQL artifact | DOCUMENTATION EVIDENCE | Records the historical observation, not the execution source. |
| Scoped local SQL/archive search | Current `packages/database` and migration-related docs | 47 canonical SQL files; no additional local SQL migration/archive file found | No | LOCAL FILE INVENTORY | No separate archive explains the unknown within the inspected locations. |

## Classification

- Unknown fingerprint provenance: **F — UNRESOLVED UNKNOWN FINGERPRINT**.
- Relationship to migration 0034: **UNVERIFIABLE**. No evidence links them, but
  the shallow Git boundary prevents proving they are unrelated.
- Relationship to the declared 0041 alias: **NO MATCH**. The unknown differs
  from the alias/current 0041 runner digest.
- No hash match proves that SQL ran or that schema effects are compatible.

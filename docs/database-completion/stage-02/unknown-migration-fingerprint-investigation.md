# Unknown Migration Fingerprint Investigation — Prompt 06/40

**Investigation date:** 2026-11-26 (Asia/Baghdad)  
**Primary finding:** DB-MIG-002 — remains OPEN, provenance unresolved  
**Fingerprint:** `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b`  
**Migration 0034 relationship:** UNVERIFIABLE; no supporting relationship evidence found in available history  
**Affected development database:** UPGRADE BLOCKED pending compatibility evidence  
**Independent fresh install:** May proceed only on a newly allocated disposable database under Prompt 07  
**Production readiness:** NOT APPROVED

## Executive result

Prompt 05's actual report and its required closing markers were verified before
investigation. At the start, the repository was `/home/runner/workspace`, on
`main` at `8411f5b04f26b5b9a68695e49cba6103c6875354`, with a clean tree, no
staged changes and no untracked files.

The unknown entry still exists in the explicitly local `education_platform_dev`
database. It is ledger row **id 67**, contains a lowercase 64-character
hexadecimal SHA-256-shaped value, and has `created_at=1792857426383`. No current
runner fingerprint, current SQL byte digest, historical SQL blob, recognized
alias, current or available historical journal timestamp, or tested LF/CRLF/
BOM representation matched it. Its origin and schema effects remain unknown.

The local Git repository is **shallow**. Across available local branches,
remote-tracking refs, reflogs and reachable migration objects, no migration
0034 file, journal entry, snapshot, or exact fingerprint match was found.
Available journal history starts with the 0033 → 0035 gap already present.
Because history before the shallow boundary is unavailable, this negative
search cannot establish that 0034 never existed before the imported project
history. The relationship is therefore **UNVERIFIABLE**, not confirmed
unrelated.

Prompt 06 also uncovered and corrected a fingerprint-method error in the
Prompt 05 documents for migration 0041. The runner reads SQL as a UTF-8 string
and hashes that string. The 0041 file contains invalid byte `0x97` in a
comment; Node replaces it with U+FFFD while decoding. The current runner digest
is `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd`, which
is exactly the value in the declared 0041 alias. The raw file-byte digest is
`8dd4e6dbc30ff7de7c803d77739284a67aba5d892b8c95df63600fc37834ffef`.
Consequently, the local 0041 row is a current runner-hash match, not a
separately distinguishable alias-only match.

The existing alias test has a related gap: it hashes a `Buffer` (raw file
bytes) rather than the runner's decoded string, attempts to update a hash that
isn't present in the freshly prepared test ledger, doesn't assert the update
count, and then passes because the alias value already equals the current
runner hash. The test therefore does not prove support for a distinct legacy
fingerprint. This is recorded as new LOW-severity finding DB-MIG-005; no test
was executed.

The unknown row does not imply that a fresh database is corrupt or that the
canonical 47-entry chain is incomplete. It does make the affected development
database an unsupported history for future upgrades until provenance and
compatibility are established. The current runner silently ignores unmatched
ledger hashes, so future pending migrations could proceed without resolving
this state. Preserve the record and do not apply new migrations to that
database. An independently guarded fresh-database verification can proceed in
Prompt 07; it must not use or copy the affected database.

## 1. Prompt 05 entry gate

Verified actual report:

- `docs/database-completion/stage-02/prompt-05-report.md` exists.
- Its final markers are exactly:
  - `PROMPT 05/40 — COMPLETE`
  - `READY FOR PROMPT 06/40 — UNKNOWN MIGRATION FINGERPRINT INVESTIGATION`
- The migration chain audit, catalog, reconciliation matrix, risk register,
  architecture/environment contracts, findings, dependency and production
  ledgers exist.

The Prompt 05 report's source inventory and read-only ledger observations were
available. Prompt 06 does not treat its assertions as execution of migrations.
The Prompt 05 count that described 0041 as a distinct alias match was corrected
after reproducing the actual runner hash in Prompt 06. The correction is
preserved in the Prompt 05 report as an erratum rather than silently rewriting
what that prompt originally reported.

## 2. Current repository and local Git evidence

| Item | Prompt 06 starting state |
|---|---|
| Root | `/home/runner/workspace` |
| Branch | `main` |
| HEAD | `8411f5b04f26b5b9a68695e49cba6103c6875354` |
| Working tree | Clean |
| Staged / unstaged changes | None / none |
| Untracked files | None |
| Repository shallow status | `true`; shallow boundary at `ee5577dd498d7dd62ac4b7e840a931269ceb8de2` |
| Local refs inspected | `main`, `replit-agent`, `subrepl-vvvmnw0u`, `origin/main`, `gitsafe-backup/main`; no local tags |
| Remote access | None; no fetch or pull |

The shallow boundary is the locally available project-import commit dated
2026-10-23. Its parent history is not available through this checkout. Local
`--all` and `--reflog` inspection covered 241 and 242 reachable commits
respectively. Forensic conclusions below are limited to those local objects;
they do not claim a complete pre-import project history.

The migration-directory history contains:

- The 2026-10-23 import commit with the 0041 SQL file and a 45-entry journal.
- A 2026-10-24 journal/file addition for 0046.
- A 2026-10-24 journal/file addition for 0047.
- No deleted or renamed SQL migration files in available history.
- No historical journal version that contains index/tag 0034 or timestamp
  `1792857426383`.
- A 2026-10-29 commit that adds `migration-hash-aliases.mjs` and alias matching
  in the runner, without changing 0041 SQL or its hash algorithm.

The initial available journal already jumps from index/tag 33 to 35. All three
available journal versions (45, 46, and 47 entries) preserve that gap. This
confirms the gap is older than the two local additions, but cannot place its
origin before the shallow boundary.

## 3. Current local ledger evidence

The database identity was explicitly verified before each read:
`education_platform_dev`, PostgreSQL 16.9, server `127.0.0.1:55432`, user
`runner`, and `transaction_read_only=on`. Queries were run with explicit local
host, port, database and user; they did not use `.env`, print a connection
string, or read application/business records.

| Ledger field | Current observed value |
|---|---|
| Table | `drizzle.__drizzle_migrations` |
| `id` | `integer NOT NULL`, default sequence, primary key |
| `hash` | `text NOT NULL`; no uniqueness constraint |
| `created_at` | `bigint NOT NULL` |
| Total rows | 48 |
| Distinct hashes | 48 |
| Duplicate hash rows | 0 |
| Current runner-hash matches | 47 |
| Unidentified hashes | 1 |

### Unidentified record

| Field | Observed value |
|---|---|
| Ledger `id` | `67` |
| Stored fingerprint | `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` |
| Fingerprint length | 64 characters |
| Format | Lowercase hexadecimal; syntactically SHA-256-shaped |
| `created_at` | `1792857426383` |
| Current match | None |
| Historical SQL blob match in available local Git objects | None |
| Declared alias match | None |
| Current/historical journal timestamp match | None |
| Duplicate or ambiguous current fingerprint matches | None |

The source runner inserts `entry.when` into `created_at`; this value is
journal metadata, **not an execution-time field**. The unknown value is not
present in any current or locally available historical journal. Neither this
value nor the row identifier establishes when or what SQL executed.

Rows are returned ordered by `id`: the unknown row at 67 appears after the
recognized 0045 row at 45 and before recognized 0046/0047 rows at 68/69.
Sequence values 46–66 are absent. The table uses a serial sequence, which can
have gaps; neither those gaps nor row order proves actual execution chronology
or explains the unknown row.

## 4. Current canonical fingerprint reconciliation

### Exact runner method

`packages/database/migrate.mjs`:

1. Reads a migration with `readFileSync(sqlFile, 'utf8')`.
2. Computes `createHash('sha256').update(sqlContent).digest('hex')`.
3. Node's `crypto.update(string)` encodes the decoded JavaScript string as
   UTF-8. The runner does not hash the original file `Buffer`, parse SQL,
   normalize whitespace or line endings, or include journal metadata in the
   digest.

All 47 current files have unique hashes under this exact runner method. The
unknown fingerprint matches none of them. No distinct duplicate SQL content
was found.

### Migration 0041 byte/runner distinction

`0041_notification_retry_scheduling.sql` contains byte `0x97` in a SQL comment
on line 48. It is not valid as a standalone UTF-8 byte. Reading the file as
UTF-8 causes Node to replace the invalid sequence with U+FFFD; the decoded text
is two bytes longer when re-encoded.

| Representation | SHA-256 |
|---|---|
| Raw current file bytes | `8dd4e6dbc30ff7de7c803d77739284a67aba5d892b8c95df63600fc37834ffef` |
| Current runner's UTF-8-decoded text | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` |
| Declared 0041 legacy alias | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` |

The raw file bytes in the available initial Git object are identical to the
current file bytes. Applying the runner's actual UTF-8 string hashing to that
historical object also yields the alias digest. The alias therefore duplicates
the current runner fingerprint for the source currently available; it is not a
separate historical content fingerprint in this checkout. The unknown
`5c3921…` value matches neither representation.

### Historical alias and test

The alias module declares one value scoped to
`0041_notification_retry_scheduling`. The 0041 ledger row's hash equals both
the current runner digest and the declared alias. The row is best classified
as an **exact current runner-hash match**; the data does not show a distinct
alias-only row.

The existing test named “recognizes a historical applied hash” reads the SQL
without an encoding, so it hashes a raw `Buffer` as `8dd4…`. It then updates
rows matching that raw digest to the `67473…` alias but does not assert that any
row was updated. A fresh run already inserted `67473…`, so the following
count and “47 skipped” checks pass without exercising a distinct historical
alias. This is source inspection only; the test was not executed.

The 2026-10-29 alias commit does not explain why the alias was added. Its
comment claims schema effects were verified, but no separate historical 0041
SQL artifact or schema-verification report supporting an independent legacy
content version was found in the available history. Do not delete or change
the alias during Prompt 06.

## 5. Historical artifacts, encodings and journals

| Artifact class searched | Actual result | Evidence limit |
|---|---|---|
| Current canonical SQL | 47 files; 47 unique runner hashes; unknown hash matches 0 | Current tree only |
| Historical SQL under canonical migration directory | 47 reachable blobs; each current path's raw bytes match its only local historical blob; unknown raw/runner matches 0 | Shallow history; pre-import artifacts unavailable |
| Historical 0041 SQL | Exact imported blob is current byte content; runner hash is the declared alias | Does not recover any different pre-import 0041 content |
| Other local SQL migration/archive files in `packages/database` | None outside the canonical 47 files | Does not include inaccessible remote archives |
| LF/CRLF and UTF-8 BOM diagnostics | Computed using runner input semantics for all 47 current files; no variant matched unknown | Diagnostic variants do not establish executed content |
| Current journal | 47 entries; no index, tag or timestamp match for unknown; 0033→0035 | Current source only |
| Historical journals reachable from local refs/reflog | Three versions with 45, 46 and 47 entries; no 0034 and no unknown timestamp | History before shallow boundary unavailable |
| Current/historical snapshots | 35 current files; none named 0034; no locally available historical 0034 snapshot | Snapshot metadata does not reveal unknown SQL effects |
| Relevant repository documentation | Prior baseline records only 48/47 counts; original discovery report is unavailable. Prompt 05 is the first available document with the exact hash. | The baseline is a summary, not the original audit |
| Relevant local archives | No migration archive or historical SQL backup found in the scoped project locations | Unrelated files were not searched |

### Historical 0034 search

- Current SQL files: no 0034 file.
- Current journal: indices 33 then 35; no tag with 0034.
- Current snapshots: no `0034_snapshot.json`.
- Source references and migration-related history: no supported 0034 reference
  or content artifact.
- All locally available journal versions: no 0034 entry.
- Local Git path history and reflogs: no 0034 path, deleted file, rename, or
  exact content artifact found.
- Historical project-import boundary: 0034 was already absent in the first
  locally available journal, but the repository is shallow.

**Required relationship classification:** `UNVERIFIABLE`. No evidence links
the unknown fingerprint to 0034; the missing pre-import history prevents
confirming they are unrelated. The raw ledger `created_at` does not match a
known journal timestamp and is not a reason to infer a relationship.

## 6. Schema impact

No historical SQL matching the unknown fingerprint was recovered. Its actual
tables, columns, constraints, indexes, functions, triggers, policies, grants,
or data effects are therefore unknown. A ledger row alone does not prove that
SQL ran, completed, or changed schema; it also cannot prove the current schema
is consistent.

No application schema/catalog comparison was performed because no legitimate
historical SQL artifact defined expected changes. Only the migration ledger
table metadata was inspected. No business records were accessed. The
intentional SQL ownership of `attendance_alerts` and
`attendance_risk_policies` remains unchanged and is not evidence of corruption.

## 7. Current runner behavior and risk

The runner loads ledger hashes into a `Set`. For each current journal entry it
skips when the current hash or a tag-scoped alias is present; otherwise it
executes the SQL and inserts a ledger row. It does not reject, warn about, or
reconcile extra unknown ledger hashes. This is confirmed source behavior, not a
Prompt 06 execution.

| Scenario | Source-backed behavior | Evidence/test | Future verification |
|---|---|---|---|
| Exact current fingerprint | Skip that entry | Runner source; current ledger mapping | Prompt 07 fresh install and repeat |
| Declared 0041 alias | Alias check exists, but its value equals the current 0041 runner hash | Source and current file hash; existing test is not an independent alias test | Prompt 09 repair test with a separately supported alias artifact, if available |
| Unknown fingerprint | Silently ignored while pending current entries are selected | Runner source; one current local unknown row | Prompt 09 synthetic unknown-row fail-closed test |
| Duplicate fingerprint | `Set` collapses duplicate hashes; no explicit rejection | Runner source; current local DB has no duplicates | Prompt 09 synthetic duplicate test |
| Missing earlier migration | Entry is applied if its hash is absent, even when later hashes exist | Runner source; not executed | Prompt 09 isolated out-of-order fixture |
| Out-of-order history | No prefix/order validation | Runner source; not executed | Prompt 09 isolated fixture |
| Clean empty database | Iterates current journal entries; no existing unknown row is present | Source and historical Prompt 04 fresh-install evidence; not run in Prompt 06 | Prompt 07 only |

### Compatibility classifications

- **Affected development DB:** `UPGRADE BLOCKED`. Keep the exact operational
  restriction: **DO NOT APPLY NEW MIGRATIONS TO THE AFFECTED HISTORICAL DATABASE
  UNTIL ITS MIGRATION COMPATIBILITY IS ESTABLISHED.**
- **Independent fresh database:** the unknown record does not automatically
  apply; Prompt 07 may test the canonical chain on a separate guarded
  disposable target. This is not approval of any installation or upgrade.
- **Production:** `NOT VERIFIED`; no production connection, data, credentials
  or services were accessed.

## 8. Recommended strategy (documentation only)

1. **Preserve unresolved history now.** Do not delete or replace row 67; do not
   fabricate migration 0034, add an alias for the unknown hash, or rewrite
   applied migrations. Keep the affected development DB upgrade-blocked.
2. **Proceed with independent Prompt 07.** Allocate a newly named disposable
   local database. Expect the 47 current runner hashes, including 0041's
   `67473…` digest, and no unknown record. Verify all required schema/security
   sentinels and a second run. Do not reuse or copy the affected development
   database.
3. **Keep Prompt 08 synthetic.** Test only explicitly labeled synthetic
   unknown-ledger, duplicate, missing-earlier and out-of-order states in a
   separately authorized disposable environment. Do not represent fixtures as
   recovered history or upgrade the affected DB.
4. **Use Prompt 09 for hardening.** Add explicit unknown-ledger handling,
   improve the alias test so it proves a real distinct supported historical
   hash (or clearly states no such artifact is available), and document/hash
   text-encoding behavior. Preserve recognized legitimate states and the
   ledger. Revisit 0034 only if a trusted pre-boundary journal/SQL artifact is
   supplied.
5. **If later evidence recovers SQL**, first compare exact bytes and hash
   semantics, determine effects, then use isolated fresh and historical-state
   verification. Consider only a narrowly scoped alias for byte/content
   equivalent effects or a forward-only correction for an actual schema
   difference. Neither is authorized now.

No user intervention is needed for a separate Prompt 07 fresh-install test.
Resolving the history before the shallow boundary would require a trusted
pre-import repository/history artifact or original migration SQL/journal
bundle; none is currently available in this workspace.

## 9. Evidence quality and limitations

| Conclusion | Supporting evidence | Not established |
|---|---|---|
| Unknown is present | Current explicitly local read-only ledger row id 67 | Why or when it was inserted |
| Hash format is valid-looking | 64 lowercase hex characters | Provenance, authenticity or successful SQL execution |
| Unknown is not current content | Exact runner-hash comparison for 47 current files | Content absent from inaccessible pre-shallow history |
| Unknown is not in available historical SQL | Exact raw and runner-algorithm digest over 47 reachable SQL blobs | Remote or pre-import artifacts |
| Unknown is not a declared alias | Exact string comparison with the one declared alias | Any alias never committed locally |
| 0034 relation is unresolved | Current and three historical journals omit it; local Git has no path; repository shallow | Whether 0034 existed before the shallow boundary |
| 0041 alias equals current hash | Reproducible Node hash over current and historical Git blob; source alias value | Why alias was introduced or whether a distinct external artifact existed |
| Alias test is not independent | Source shows raw-Buffer hash, unchecked update count, and alias/current equality | Runtime execution of test (intentionally not run) |
| No schema corruption conclusion | No matched SQL exists; no business records read | Actual unknown SQL effects or schema state relative to it |

## 10. Findings and status

| Finding | Current status | Severity | Production implication |
|---|---|---|---|
| DB-MIG-001 | OPEN — timestamp and 0034 gap remain; no evidence they caused this unknown hash | MEDIUM | Production timestamp/history strategy remains unverified |
| DB-MIG-002 | OPEN — primary provenance class F, unresolved; 0034 link UNVERIFIABLE | MEDIUM | Block upgrades of the affected DB; do not infer production state |
| DB-MIG-003 | OPEN — unknown ledger hashes are silently ignored | MEDIUM | Must be addressed before approving unsupported histories |
| DB-MIG-004 | OPEN — two snapshot predecessor references are absent | MEDIUM | Generation boundary/remediation remains unverified |
| DB-MIG-005 | OPEN — 0041 raw-byte/runner-hash discrepancy and vacuous alias test | LOW | Alias compatibility evidence needs correction before relying on it |
| DB-SCHEMA-001 | DOCUMENTED EXCEPTION — two SQL-owned attendance tables | LOW | Preserve ownership; later role compatibility remains unverified |
| DB-DEP-01 | OPEN — investigation complete, installation/upgrade/hardening and production gates remain | — | No production approval |

No finding was resolved during Prompt 06. DB-MIG-002 remains **MEDIUM**; the
severity was not escalated solely because provenance is unresolved. There is
no evidence of data loss, corruption, malicious SQL, or production impact.

## 11. Safety and command evidence

### Safety

- Local database: metadata-only reads in explicit `READ ONLY` transactions;
  rows and table catalog only.
- Git: read-only history/object queries; no checkout, fetch, pull, reset,
  staging, commit, or ref change.
- Migrations/tests: none executed; no fresh installation or upgrade run.
- Schema, records, roles, grants, RLS, source and dependencies: unchanged.
- Production, Supabase, remote DBs and credentials: not contacted or requested.
- Documentation: only authorized audit and tracker changes.
- Deployment: none.

### Executed verification methods

| Command/calculation | Purpose | Result |
|---|---|---|
| `pg_isready -h 127.0.0.1 -p 55432 -d education_platform_dev -U runner` | Confirm explicit local server availability | Accepting connections |
| `psql -X ...` with explicit local target and `BEGIN TRANSACTION READ ONLY` | Verify target/role/read-only state; read only migration ledger and catalog columns/constraints | PostgreSQL 16.9; `transaction_read_only=on`; 48 rows, 48 distinct hashes, no duplicate |
| Node `createHash('sha256').update(readFileSync(file,'utf8'))` | Reproduce exact runner fingerprints for 47 current files | 47 unique runner hashes; unknown matches 0 |
| Node SHA-256 over file buffers and controlled CRLF/BOM variants | Compare byte and encoding representations | Unknown matches 0; 0041 raw hash differs from runner hash |
| `git log --all --reflog`, `git rev-list --objects`, `git cat-file blob` | Inspect available local file/journal history and calculate historical fingerprints | 47 SQL blobs; no unknown match; repository shallow |
| `git log -S`, scoped `rg`, and migration artifact listing | Search 0034, exact hash/time, relevant reports and local SQL archives | No 0034 or matching historical SQL in available scope |
| `nl -ba`/`rg` on runner and test source | Confirm timestamp/hash code and alias test behavior | Source inspection only |

An optional `xxd` inspection was unavailable in the shell (exit 127); the
relevant byte window was obtained with `od` instead. No work or evidence was
lost. No root test suite, migration test, `db:check`, generation command or
mutating validation was executed during Prompt 06.

## 12. Git report

| Item | Initial | Final |
|---|---|---|
| Branch | `main` | `main` |
| HEAD | `8411f5b04f26b5b9a68695e49cba6103c6875354` | Same |
| Working tree | Clean | Documentation changes only |
| Staged changes | None | None |
| Untracked files | None | Authorized Prompt 06 documentation only |

No Git mutation performed.

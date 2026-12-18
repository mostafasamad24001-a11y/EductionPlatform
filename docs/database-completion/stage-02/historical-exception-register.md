# Historical Migration Exception Register

All exceptions below preserve the current repository history. None authorizes
editing an applied migration, changing the protected ledger, or executing a
production migration.

| Exception | Why preserved | Evidence and verification | Safety implication and remaining limit |
|---|---|---|---|
| Duplicate `when` for `0029`/`0030` | Existing journal metadata is historical input; timestamps are not rewritten to silence tooling warnings. | The canonical runner validates this exact pair and traversed it in the fresh install and reconstructed 9/31-entry prefix upgrades. `db:check` reports the known ordering warning and exits successfully. | The custom runner follows journal-array order. Compatibility with standard timestamp-based migration execution is not approved. |
| Decreasing timestamp at `0042`/`0043` | Preserve both applied identities and recorded metadata. | The runner accepts only this documented adjacent pair; the 42-entry prefix upgrade applied five pending migrations and reached the same final schema. | Keep using the validated custom runner. Do not substitute an unverified timestamp-driven runner. |
| Decreasing timestamp at `0044`/`0045` | Preserve both applied identities and recorded metadata. | The runner accepts only this documented adjacent pair; the 42-entry and 46-entry synthetic upgrade checks crossed the journal order. | The `db:check` warning remains visible; no historical timestamp rewrite is authorized. |
| Missing migration number/index `0034` | There is no source artifact proving what migration `0034` would contain or whether one ever existed. | Prompt 05/06 source and shallow-history investigation found no supporting SQL. Current canonical upgrades pass without it. | Never create a placeholder or infer a migration from the separate unknown ledger fingerprint. |
| `0041` declared alias equals current runner hash | Preserve the existing mapping until authentic historical provenance is available; it is harmless but not distinct. | Runner-text hash and declared value are both `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd`; raw-file hash differs due invalid UTF-8. Regression assertions now compare the runner's UTF-8 string hash and make no row rewrite. | No distinct historical alias-only state is established. Do not claim authentic old-SQL compatibility. |
| Unidentified historical ledger fingerprint | Its source and schema effects remain unknown; preservation takes priority over automatic progression. | Prompt 06 investigated the available local source/history. Prompt 09 adds preflight rejection for unknown fingerprints and verifies no changes on a separate synthetic target. | The affected historical database remains upgrade-blocked and was not contacted in Prompt 09. The fingerprint is not added as an alias. |
| Snapshot predecessor references | Current snapshot lineage has missing predecessor IDs, but the custom SQL runner does not consume snapshots. | Prompt 05/06 identified missing links in snapshots `0004` and `0031`. Prompt 09 preserves all snapshots; schema-generation compatibility remains unverified. | Do not fabricate or regenerate snapshots as migration evidence. Resolve generation behavior in a separately authorized scope. |
| SQL-owned attendance tables | These two objects intentionally originate in SQL migrations rather than Drizzle table declarations. | Fresh and all four upgraded schemas include `attendance_alerts` and `attendance_risk_policies`; prior P08 full schema comparisons and P09 reconstructed-prefix schema comparisons passed. | Keep SQL ownership and existing exemptions. Do not add duplicate ORM-owned DDL. |

## Disposition

These are narrowly scoped historical exceptions, not a general bypass
mechanism. The runner rejects any future timestamp anomaly, alias collision,
unknown fingerprint, duplicate identity, or unsupported prefix unless a
separate evidence-backed compatibility decision changes this register and its
tests.

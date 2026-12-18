# Migration Provenance Timeline — Prompt 06/40

This timeline records only events supported by available repository and
documentation evidence. The local Git checkout is shallow; events before its
2026-10-23 boundary are unavailable, and `created_at` in the custom ledger is
the journal's `when` value, not an application timestamp.

| Date / state | Evidence type | Confirmed event | Unknowns and limits |
|---|---|---|---|
| Before 2026-10-23 | UNAVAILABLE | No trustworthy pre-import migration files, journal, or original standalone discovery report are present in this workspace. | The shallow checkout prevents determining whether migration 0034 existed before import or where the unknown fingerprint originated. |
| 2026-10-23 | LOCAL GIT HISTORY — first available project import `ee5577dd498d7dd62ac4b7e840a931269ceb8de2` | First locally available journal has 45 entries. It already transitions from `0033_assignment_attachments` (index 33) to `0035_teacher_feedback` (index 35). The 0041 SQL file is present in this imported source. | This is the earliest available point, not proof of the project's original migration history. The checkout is shallow at this commit. |
| 2026-10-24 | LOCAL GIT HISTORY — `9c8f0a1232c693045b1aeb9e9b0664b5c22fa784` | Migration 0046 and journal index 46 were added; journal length became 46. | No 0034 entry appears in the available journal version. |
| 2026-10-24 | LOCAL GIT HISTORY — `9017d8e6a8af7180c5d54136d88de7c240a3daf8` | Migration 0047 and journal index 47 were added; journal length became 47. Snapshot 0043 was also changed. | The journal still has no 0034 entry. |
| 2026-10-29 | LOCAL GIT HISTORY — alias addition commit `84af70accaac1e9bd944789b6b458acc9f8331ab` | Adds a tag-scoped 0041 hash alias and runner alias matching. No 0041 SQL file change or hash algorithm change occurred in this commit. | Commit message does not explain the historical database/source that motivated the alias. |
| Historical audit, exact date unavailable | HISTORICAL SUMMARY | `database-discovery-baseline.md` records 48 development ledger rows versus 47 recognized migrations, with one unknown fingerprint. | The original standalone audit report is unavailable and the summary does not contain the exact fingerprint. |
| 2026-11-26 — Prompt 05 | PERSISTENT AUDIT REPORT | Prompt 05 records the exact unknown hash and read-only development ledger counts. | Its 0041 classification used the raw byte digest for the catalog, not the runner's UTF-8-string hash; this was corrected in Prompt 06. |
| 2026-11-26 — Prompt 06 | CURRENT LOCAL RUNTIME + SOURCE | Re-read ledger confirms 48 rows/48 distinct hashes. Unknown row is id 67; 47 rows match current runner hashes. Current 0041 runner hash equals the declared alias because of the file's invalid UTF-8 comment byte. | Ledger `created_at` stores the journal timestamp; it does not identify application time or the unknown migration. |

## Supported conclusions

- The missing 0034 index/tag is present at the earliest journal state available
  locally and persists through all three available journal versions.
- No 0034 file, tag, journal entry, snapshot path, or exact hash match was found
  in current sources or local Git refs/reflogs.
- The unknown fingerprint was first written exactly into the persistent
  Prompt 05 report on 2026-11-26. The historical summary establishes an earlier
  count discrepancy but not this exact digest.
- No actual application date can be inferred from the unknown row's
  `created_at=1792857426383`; runner source writes `entry.when`.
- Pre-import migration history is unavailable. The 0034 relationship therefore
  remains **UNVERIFIABLE**, with no evidence currently supporting a connection.

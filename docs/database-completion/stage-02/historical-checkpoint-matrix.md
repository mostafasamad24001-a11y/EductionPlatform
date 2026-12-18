# Prompt 08 — Checkpoint Classification

## Evidence boundary

No authentic historical database snapshot or historical migration artifact was
available for this rehearsal. The four rows below are **synthetic canonical
prefix states**, reconstructed from the checked-in journal and SQL. They are not
historical production deployments and do not establish compatibility with the
protected local database.

| Checkpoint | Classification | Starting migration state | Synthetic contents | Final state | Result |
|---|---|---:|---|---:|---|
| `campus_upgrade_p08_prefix_0008` | Synthetic canonical prefix | 9 of 47 journal entries (0–8) | Two institutions, four users/memberships, and academic-year, term, program, cohort, subject, offering, enrollment, and teaching records | 47/47 | PASS; 38 applied |
| `campus_upgrade_p08_prefix_0030` | Synthetic canonical prefix | 31 of 47 journal entries (0–30) | Three institutions and compatible synthetic demo data through assignments, attendance, grade, content, notification, and audit records | 47/47 | PASS; 16 applied |
| `campus_upgrade_p08_prefix_0042` | Synthetic canonical prefix | 42 of 47 journal entries (0–41) | Prefix 0030 coverage plus one attempt/answer, attachment metadata, delivery/reminder, and support records | 47/47 | PASS; 5 applied |
| `campus_upgrade_p08_prefix_0046` | Synthetic canonical prefix | 46 of 47 journal entries (0–45) | Prefix 0042 coverage plus the immediately preceding migration state | 47/47 | PASS; 1 applied |
| Protected historical development database | Historical provenance unresolved | Not reconstructed; includes the unknown fingerprint documented under DB-MIG-002 | Not inspected or modified in Prompt 08 | Not applicable | BLOCKED from upgrade; synthetic results do not clear the block |

## Selection and reconstruction notes

- The checkpoints were selected to exercise an early supported schema, the
  duplicate/decreasing journal timestamp transitions, the 0033-to-0035 numbering
  gap, later support/assessment/attachment objects, and the final pending
  migration.
- Each starting ledger was independently compared with the corresponding
  current canonical journal prefix: 9, 31, 42, and 46 known hashes. The four
  final ledgers contain all 47 canonical runner hashes once each, in journal
  order, with journal timestamps.
- The `0030` seed CLI could not seed an earlier schema because it references a
  column introduced later. A temporary prefix-compatible synthetic fixture
  populated only columns present at that prefix; no product seed or migration
  source was changed.
- The recognized 0041 alias equals the current runner's text hash. No distinct
  authentic historical 0041 artifact was available, so no authentic alias
  checkpoint is claimed.
- The shallow repository history does not supply the missing original
  historical artifacts. See the Prompt 06 provenance report and DB-MIG-002.

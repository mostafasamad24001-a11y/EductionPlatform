# Prompt 08 — Upgrade Data Preservation

All listed rows are synthetic. Before-upgrade manifests covered every existing
table and original column in `public` and `auth`, recording each row's stable
identity and deterministic content hash. The comparison checked original row
content and original-column values, not just aggregate row counts.

## Manifest results

| Synthetic checkpoint | Existing tables in manifest | Before-upgrade manifest SHA-256 | Missing original rows | Dropped original columns | Result |
|---|---:|---|---:|---:|---|
| Prefix 0008 | 20 | `23fc81adf09b4f58f01760cd3a92ef3dc2128d245c76557acdedc48e462cc3b4` | 0 | 0 | PASS |
| Prefix 0030 | 48 | `657cf9dca1ea90dc7ec2649e72f290be912f7e5fe34adb3f25a65d66340b1435` | 0 | 0 | PASS |
| Prefix 0042 | 63 | `6e918caf81d0bf2acb5a559f72fd9ba1f8e399aa02291d30fe90ee809866bb32` | 0 | 0 | PASS |
| Prefix 0046 | 63 | `a476d3d39679cc3bb5a7f433950087f5d63911d9c10beb2ecd00aedbb758003f` | 0 | 0 | PASS |

The manifest digest is over sorted table names, original column names, row
counts, and per-table row-content hashes. The fixture data itself was not copied
into this report.

## Business-data coverage

| Category | Prefix 0008 before → after | Prefix 0030 before → after | Prefix 0042 before → after | Prefix 0046 before → after | Result |
|---|---:|---:|---:|---:|---|
| Institutions | 2 → 2 | 3 → 3 | 3 → 3 | 3 → 3 | Original rows preserved |
| Users / memberships | 4 / 4 → 4 / 4 | 12 / 12 → 12 / 12 | 12 / 12 → 12 / 12 | 12 / 12 → 12 / 12 | Original rows preserved |
| Academic years / terms | 3 / 3 → 3 / 3 | 1 / 4 → 1 / 4 | 1 / 4 → 1 / 4 | 1 / 4 → 1 / 4 | Identity and dates preserved |
| Programs, levels, cohorts, subjects, offerings | 2 / 2 / 2 / 2 / 2 → unchanged | 1 / 1 / 4 / 4 / 4 → unchanged | Same → unchanged | Same → unchanged | Original rows preserved |
| Academic / offering enrollments | 2 / 2 → 2 / 2 | 20 / 20 → 20 / 20 | 20 / 20 → 20 / 20 | 20 / 20 → 20 / 20 | Original rows and ownership preserved |
| Teaching assignments / sessions | 2 / not yet present → 2 / 0 | 4 / 4 → 4 / 4 | 4 / 4 → 4 / 4 | 4 / 4 → 4 / 4 | Original rows preserved; later table created as expected |
| Attendance | Not yet present | 5 records → 5 | 5 → 5 | 5 → 5 | Original rows preserved |
| Assignments / submissions | Not yet present | 2 / 5 → unchanged | 2 / 5 → unchanged | 2 / 5 → unchanged | Original rows preserved |
| Assessment / attempts / answers | Not yet present | 1 / 0 / 0 → unchanged | 1 / 1 / 1 → unchanged | 1 / 1 / 1 → unchanged | Persisted attempt and answers preserved where present |
| Grade items / entries | Not yet present | 2 / 6 → unchanged | 2 / 6 → unchanged | 2 / 6 → unchanged | Grade records preserved |
| Content / attachments | Not yet present | 2 / 0 → unchanged | 2 / 1 → unchanged | 2 / 1 → unchanged | Metadata preserved; object keys were local fake values |
| Notifications / recipients | Not yet present | 2 / 10 → unchanged | 2 / 10 → unchanged | 2 / 10 → unchanged | Original rows preserved |
| Delivery / reminder / support | Not yet present | Not yet present | 1 / 1 / 1 case, 1 message, 1 attachment → unchanged | Same → unchanged | Original rows and relationships preserved |
| Audit logs | Not yet present | 4 → 4 | 4 → 4 | 4 → 4 | Original rows preserved |

“Not yet present” means the table was introduced after that starting prefix or
the category was not seeded there; it is not a preservation claim for
nonexistent source rows.

## Expected migration-created data and transformations

- At prefix 0008, later migrations added three canonical permissions and two
  role-permission links. Migration 0026 created two `institution_configs`
  records for the two synthetic institutions. These are documented additions,
  not lost or duplicated source rows.
- Migration 0029 replaced the academic-year lifecycle representation and
  derived lifecycle status using the database date. The three synthetic years
  had end dates earlier than 2026-11-27 and were backfilled as `closed`; source
  date fields and identities remained unchanged. This is the expected
  source-defined transformation, not byte-for-byte preservation of the
  replaced lifecycle field.
- No unexplained deletion, duplicate, reassignment between institutions, or
  change to original source-column values was observed in any positive path.
- The SQL-owned attendance tables were checked structurally against the fresh
  schema. No synthetic business rows were seeded in those tables, so their
  data preservation is NOT APPLICABLE.

## Invalid legacy-data rejection checks

Separate disposable prefix fixtures verified failure behavior without using
real academic records:

| Starting prefix | Synthetic incompatible record | Observed failure | State after failure |
|---|---|---|---|
| 0000 | `application_users.preferred_language = NULL` before migration 0001 | SQLSTATE `23502` | One prior ledger entry; column still nullable; row preserved; migration 0001 absent |
| 0002 | Unsupported `preferred_language = 'xx'` before migration 0003 | SQLSTATE `23514` | Three prior ledger entries; check constraint absent; invalid source row preserved |
| 0003 | Duplicate `role_permissions` pair before migration 0004 | SQLSTATE `23505` | Four prior ledger entries; primary key absent; both source rows preserved |

These cases correctly stopped before recording the failing migration. They
show that incompatible legacy data is not silently rewritten or accepted; they
do not prove every historical database is compatible.

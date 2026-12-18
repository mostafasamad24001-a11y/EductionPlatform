# Prompt 08 — Fresh and Upgraded Schema Comparison

## Comparison method

The fresh reference is the Prompt 07 disposable local database
`campus_db_fresh_prompt07_20261126`, inspected read-only. Each positive Prompt 08
target was compared by a normalized schema-only PostgreSQL dump covering
`auth`, `public`, `app_security`, and `drizzle`. Only standard dump-header
metadata was removed; object definitions, ownership statements, constraints,
policies, functions, and triggers were not normalized away.

## Whole-schema result

| Database | Normalized schema SHA-256 | Difference from fresh reference | Result |
|---|---|---|---|
| Prompt 07 fresh reference | `a0ac38da705f30b3712e803f8ef752526f29808b2b05a4f18d614395145b6b0f` | — | Reference |
| Prefix 0008 after upgrade | Same | None | PASS |
| Prefix 0030 after upgrade | Same | None | PASS |
| Prefix 0042 after upgrade | Same | None | PASS |
| Prefix 0046 after upgrade | Same | None | PASS |

## Object-category verification

Catalog counts were identical in the fresh reference and all four upgraded
databases:

| Object category | Fresh and upgraded count | Evidence |
|---|---:|---|
| Public tables and partitioned tables | 62 | Catalog count; complete schema dump matched |
| Public columns | 596 | Catalog count; complete schema dump matched |
| Primary keys | 62 | Constraint catalog |
| Foreign keys | 157 | Constraint catalog |
| CHECK constraints | 165 | Constraint catalog |
| Unique constraints | 9 | Constraint catalog |
| All constraints | 393 | No unvalidated constraints |
| Indexes | 246 | Catalog count; definitions included in dump |
| RLS-enabled public tables | 59 | Catalog count |
| RLS policies | 225 | Catalog count; policy definitions included in dump |
| Non-internal public triggers | 2 | Catalog count; definitions included in dump |
| Routines in `public`, `app_security`, and `auth` | 16 | Catalog count; definitions included in dump |

The SQL-owned `attendance_risk_policies` and `attendance_alerts` tables were
present with the canonical definitions in every final schema. Their ownership
remains SQL-based; no Drizzle conversion or schema-source change was made.

The `assignment_attachments` RLS migration was also exercised through ledger
insertion failure. A trigger rejected the ledger insert after the migration
SQL ran; the transaction rolled back the RLS change and ledger row. After the
test trigger was removed, retry produced RLS enabled, four policies, and one
canonical migration ledger row.

The application-table comparison is distinct from runtime authorization proof:
the API smoke used the local privileged test role. Restricted-role RLS and
production schema verification remain NOT VERIFIED and belong to later stages.

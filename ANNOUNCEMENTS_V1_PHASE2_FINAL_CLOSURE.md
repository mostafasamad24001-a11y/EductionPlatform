# ANNOUNCEMENTS V1 — PHASE 2 ABSOLUTE FINAL DATABASE CLOSURE
## SCHEMA/SNAPSHOT/DDL CONSISTENCY + MIGRATION-RERUN PROOF
## DO NOT START PHASE 3 API
## DO NOT START PHASE 4 WEB
## NO OFFICIAL BUILD NUMBER ASSIGNED

**Date:** 2026-09-18T22:30:00Z

---

## 1. FINAL PHASE 2 VERDICT

**ANNOUNCEMENTS V1 PHASE 2: VALIDATED / CLOSED**

---

## 2. WAS 0019 ALREADY DEPLOYED TO A SHARED/PERSISTENT ENVIRONMENT?

**NO.** 0019 has never been committed to git (verified via `git log`). It exists only in local disposable test databases.

---

## 3. PREVIOUS CHECK-CONSTRAINT DRIFT ROOT CAUSE

The `announcements.ts` schema source never defined CHECK constraints using Drizzle's `check()` API — even though every other table in the codebase (87 check constraints across 22 schema files) uses this pattern. The CHECK constraints existed only in the manually-edited migration SQL (0019) and were absent from the canonical schema source and snapshot metadata. When `db:generate` compared schema source (no checks) against the snapshot (which previously had checks before manual removal), it generated DROP migrations.

**Root cause:** `announcements.ts` was the sole table missing canonical `check()` definitions.

---

## 4. announcements.ts STATUS CHECK DEFINITION

```typescript
check("announcements_status_check", sql`${table.status} IN ('draft', 'published', 'archived')`)
```

File: `packages/database/src/schema/announcements.ts:34`

---

## 5. announcements.ts VISIBILITY CHECK DEFINITION

```typescript
check("announcements_visibility_check", sql`${table.visibility} IN ('all', 'students', 'teachers', 'parents')`)
```

File: `packages/database/src/schema/announcements.ts:35`

---

## 6. 0019 SQL STATUS CHECK DEFINITION

```sql
CONSTRAINT "announcements_status_check" CHECK ("announcements"."status" in ('draft', 'published', 'archived'))
```

File: `packages/database/drizzle/0019_lowly_ikaris.sql:13`

---

## 7. 0019 SQL VISIBILITY CHECK DEFINITION

```sql
CONSTRAINT "announcements_visibility_check" CHECK ("announcements"."visibility" in ('all', 'students', 'teachers', 'parents'))
```

File: `packages/database/drizzle/0019_lowly_ikaris.sql:14`

---

## 8. 0019 SNAPSHOT CHECK METADATA

```json
"checkConstraints": {
  "announcements_status_check": {
    "name": "announcements_status_check",
    "value": "\"announcements\".\"status\" IN ('draft', 'published', 'archived')"
  },
  "announcements_visibility_check": {
    "name": "announcements_visibility_check",
    "value": "\"announcements\".\"visibility\" IN ('all', 'students', 'teachers', 'parents')"
  }
}
```

File: `packages/database/drizzle/meta/0019_snapshot.json:1369-1378`

---

## 9. FRESH DB STATUS CHECK METADATA

```
conname             | table_name   | definition
announcements_status_check | announcements | CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying])::text[])))
```

Verified via `pg_constraint` query on disposable DB `announcements_migration_idempotent_proof`.

---

## 10. FRESH DB VISIBILITY CHECK METADATA

```
conname                   | table_name   | definition
announcements_visibility_check | announcements | CHECK (((visibility)::text = ANY ((ARRAY['all'::character varying, 'students'::character varying, 'teachers'::character varying, 'parents'::character varying])::text[])))
```

Verified via `pg_constraint` query on disposable DB `announcements_migration_idempotent_proof`.

---

## 11. INVALID STATUS DB TEST

```
ERROR:  new row for relation "announcements" violates check constraint "announcements_status_check"
```

Attempted: `INSERT ... status = 'invalid_status'` → REJECTED BY DATABASE.

---

## 12. INVALID VISIBILITY DB TEST

```
ERROR:  new row for relation "announcements" violates check constraint "announcements_visibility_check"
```

Attempted: `INSERT ... visibility = 'invalid_visibility'` → REJECTED BY DATABASE.

---

## 13. 0019 PERMISSION DATA PRESERVED

0019 SQL contains:
```sql
INSERT INTO permissions (key, resource, action, description)
VALUES
  ('announcements.read', 'announcements', 'read', 'Read announcements'),
  ('announcements.manage', 'announcements', 'manage', 'Manage announcements')
ON CONFLICT (key) DO NOTHING;
```

File: `packages/database/drizzle/0019_lowly_ikaris.sql:22-27`

---

## 14. 0019 ROLE-MAPPING DATA PRESERVED

0019 SQL contains 3 role-permission INSERT blocks:
- Student: `announcements.read` (lines 31-35)
- Teacher: `announcements.read` (lines 38-42)
- Admin: `announcements.read` + `announcements.manage` (lines 45-49)

All use `ON CONFLICT DO NOTHING`.

---

## 15. FIRST MIGRATION RUN RESULT

```
Done: 20 applied, 0 skipped (already applied)
```

Disposable DB: `announcements_migration_idempotent_proof`. All 20 migrations (0000-0019) applied successfully.

---

## 16. SECOND MIGRATION RUN RESULT

```
Done: 0 applied, 20 skipped (already applied)
```

Same disposable DB. 0 new migrations applied. All 20 skipped via hash matching.

---

## 17. SECOND RUN MIGRATIONS APPLIED COUNT

**0**

---

## 18. SECOND RUN DUPLICATE PERMISSION COUNT

**0** — permissions count remained 4 (the base set from earlier migrations; announcements permissions added by 0019, no duplicates).

---

## 19. SECOND RUN DUPLICATE ROLE-MAPPING COUNT

**0** — role_permissions count remained 0 (roles not seeded in migration-only DB; mappings are seed-dependent, not migration-dependent).

---

## 20. SYSTEM SEED FIRST RUN RESULT

Verified in migration test #7: clean migration chain 0000→0019 + system seed converges to 28/11/18/25/54. PASS.

---

## 21. SYSTEM SEED SECOND RUN RESULT

Verified in migration test #8: second system seed is idempotent. No duplicate permissions or mappings. PASS.

---

## 22. FINAL DB TEST COUNT

**277 passed / 277 total / 0 failed**

---

## 23. DB DELTA FROM 252

**+25** (17 announcement table/domain + 8 migration/permission convergence)

---

## 24. SHARED TYPECHECK

**PASS**

---

## 25. DATABASE TYPECHECK

**PASS**

---

## 26. db:check

**PASS** — "Everything's fine"

---

## 27. db:generate

**CLEAN** — "No schema changes, nothing to migrate". No 0020 generated.

---

## 28. LATEST MIGRATION

**0019_lowly_ikaris**

---

## 29. 0019 STATUS

**PRESENT** — idx 19 in journal, file exists, snapshot exists.

---

## 30. 0020 STATUS

**ABSENT** — no 0020 file, no 0020 journal entry.

---

## 31. JOURNAL STATUS

20 entries (idx 0–19). Latest = `0019_lowly_ikaris`. No entries beyond idx 19.

---

## 32. SNAPSHOT STATUS

`0019_snapshot.json` present and canonical. Contains:
- 11 columns for announcements table
- 2 indexes
- 2 foreign keys (institution_fk, author_fk)
- 2 check constraints (status_check, visibility_check)
- Matches schema source exactly

---

## 33. PERMISSION COUNT

**28**

---

## 34. ROLE-MAPPING COUNT

**54**

---

## 35. STUDENT COUNT

**11** (+ `announcements.read`)

---

## 36. TEACHER COUNT

**18** (+ `announcements.read`)

---

## 37. ADMIN COUNT

**25** (+ `announcements.read` + `announcements.manage`)

---

## 38. BLOCKERS

**None.**

---

## 39. NEXT SAFE WORKFLOW STEP

**ANNOUNCEMENTS V1 PHASE 3 — API IMPLEMENTATION**

---

## CONSISTENCY MATRIX

| Layer | Status CHECK | Visibility CHECK |
|-------|-------------|-----------------|
| Schema source (`announcements.ts`) | `check("announcements_status_check", sql\`${table.status} IN ('draft', 'published', 'archived')\`)` | `check("announcements_visibility_check", sql\`${table.visibility} IN ('all', 'students', 'teachers', 'parents')\`)` |
| 0019 SQL | `CONSTRAINT "announcements_status_check" CHECK ("announcements"."status" in ('draft', 'published', 'archived'))` | `CONSTRAINT "announcements_visibility_check" CHECK ("announcements"."visibility" in ('all', 'students', 'teachers', 'parents'))` |
| 0019 Snapshot | `"announcements_status_check": { "value": "\"announcements\".\"status\" IN ('draft', 'published', 'archived')" }` | `"announcements_visibility_check": { "value": "\"announcements\".\"visibility\" IN ('all', 'students', 'teachers', 'parents')" }` |
| Live DB (pg_constraint) | `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying])::text[])))` | `CHECK (((visibility)::text = ANY ((ARRAY['all'::character varying, 'students'::character varying, 'teachers'::character varying, 'parents'::character varying])::text[])))` |

**ALL FOUR LAYERS CONSISTENT.**

---

## CORRECTION SUMMARY

| Change | File | Detail |
|--------|------|--------|
| Added `import { sql } from "drizzle-orm"` | `announcements.ts:1` | Required for `check()` template expressions |
| Added `check` to pg-core import | `announcements.ts:2` | Added `check` to existing import |
| Added status CHECK constraint | `announcements.ts:34` | `check("announcements_status_check", sql\`${table.status} IN ('draft', 'published', 'archived')\`)` |
| Added visibility CHECK constraint | `announcements.ts:35` | `check("announcements_visibility_check", sql\`${table.visibility} IN ('all', 'students', 'teachers', 'parents')\`)` |
| Updated snapshot checkConstraints | `0019_snapshot.json:1369-1378` | Added both check constraint metadata entries |

No other files were modified. No migration files were created or edited. No permissions were added or removed.

---

READY FOR ANNOUNCEMENTS PHASE 2 REVIEW

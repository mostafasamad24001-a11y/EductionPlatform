---
name: Assessment question-version alignment
description: User-approved handling of the assessment question-version schema mismatch.
---

Keep the Drizzle mapping for `assessment_questions.question_version_id` aligned
with the canonical migration-backed column. Do not remove a migration-backed
field or weaken fresh-schema comparison just to make source counts match.

**Why:** A fresh schema comparison exposed the missing mapping, and the user
explicitly approved fixing the Drizzle definition.

**How to apply:** If the mismatch recurs, inspect the migration and ownership
boundary, align the ORM mapping, and verify on a fresh disposable database.
Obtain separate authorization before changing applied migration SQL.

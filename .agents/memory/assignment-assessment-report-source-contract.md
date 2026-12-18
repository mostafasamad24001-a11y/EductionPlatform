---
name: Assignment and assessment report source contract
description: Source-backed constraints for assignment, assessment-attempt, and academic-progress reporting.
---

- Assignment reports may use the canonical roster population and actual submission rows/timestamps, but not submission text/files or unpersisted lifecycle labels. The DB has no submission status column even though an older shared response schema declares lifecycle values.
- Assignment late display follows the existing strict comparison: `submittedAt > dueAt`; equality is on time. A missing due date is not late.
- Assessment reports should list each persisted attempt with its stored status/score. They must not select a latest/best attempt, rescore responses, or expose questions/answers. Gradebook's attempt-selection rule applies only when syncing a specific attempt into a Grade Entry.
- Result-release state is not persisted in the assessment schema. Do not create a student-facing report or claim a score is released/unreleased without a persisted source and an owning policy.
- Academic Progress has no explicit canonical composite source. Mark it N/A rather than inventing an index or aggregation.

**Why:** Reports are read-only projections; the owning domains do not persist several lifecycle and release states that older API contracts or future requests may suggest.

**How to apply:** Add new report semantics only after the owning schema/service defines the state and its access policy. Keep tenant/offering/teacher scope and avoid using report code to repair or replace domain behavior.

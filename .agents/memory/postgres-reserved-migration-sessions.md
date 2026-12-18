---
name: Reserved postgres.js migration sessions
description: Keep migration advisory locks and transactional DDL on one reserved PostgreSQL backend session.
---

When a migration runner uses `postgres.js` `reserve()` to hold a session-level advisory lock, keep `BEGIN`, migration SQL, journal insertion, `COMMIT`, and failure `ROLLBACK` on that reserved connection. Do not assume the reserved client exposes the root client's `begin()` method at runtime. The production migration endpoint must preserve session affinity; a transaction-mode pooler is not suitable for this lock strategy.

**Why:** `ReservedSql` exposed `unsafe()` and `release()` in the runtime used here, but calling `begin()` raised a `TypeError`. The advisory lock also has to remain attached to the same backend throughout the runner so concurrent instances cannot race.

**How to apply:** Before changing the runner or driver version, verify the runtime API and keep a process-level concurrent-migration test that proves only one runner applies the pending journal.

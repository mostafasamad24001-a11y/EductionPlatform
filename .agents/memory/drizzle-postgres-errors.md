---
name: Drizzle PostgreSQL error wrappers
description: Handle DrizzleQueryError while preserving safe application responses and privacy.
---

Drizzle wraps PostgreSQL driver errors in `DrizzleQueryError.cause`. Domain error mapping and database contract tests must walk a bounded, cycle-guarded `cause` chain to reach SQLSTATE and constraint metadata. Raw SQL and bound values must not appear in logs or user-facing errors.

**Why:** An ORM upgrade exposed tests and domain mapping that only inspected top-level error fields; query logging also risks disclosing sensitive values.

**How to apply:** When adding database error handling, normalize the underlying driver error at the boundary. Keep generic redacted log messages, and assert driver SQLSTATEs in integration tests without relying on Drizzle's generic query text.

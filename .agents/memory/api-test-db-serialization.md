---
name: API test database serialization
description: Why API database integration tests need isolation before parallel execution.
---

API integration test files share one disposable PostgreSQL database. Keep file execution serial unless each test file receives isolated database state.

**Why:** Parallel runs caused retry-lease deadlocks, cross-test notification counts, and HTTP setup hooks to exceed their timeouts; serial runs removed cross-file interference.

**How to apply:** Before increasing API test concurrency, isolate database state per file and preserve the separate development/test database guard. If the local app workflow exposes a loopback database but the shell-loaded `.env` target is different, only derive a test target from an explicitly verified loopback URL distinct from both development and migration targets.

**Why:** The local test-database guard correctly refused a non-loopback `.env` target; bypassing that boundary could send destructive integration tests to a remote database.

Do not restart the main application workflow while database-backed tests are running.

**Why:** The local workflow startup can restart PostgreSQL and interrupt the shared test database.

**How to apply:** Restart the app before test-database preparation or after all database-backed suites finish.

---
name: Local PostgreSQL test runs
description: Replit environment details for stable, isolated full-suite PostgreSQL runs.
---

Run a local PostgreSQL test server as a tracked persistent foreground process; a server detached from a short shell command may not survive that command. This workspace lacks `/run/postgresql`, so set the server socket directory explicitly (for example `-k /tmp`). Verify the actual port rather than assuming a standard port is free. Use a distinct, loopback-only disposable database for a fresh full test run because test preparation applies migrations and seeds but does not clear previous fixture data.

**Why:** In this workspace, short-lived shell execution did not reliably preserve a detached PostgreSQL server, the default socket directory is absent, and stale test records in a reused disposable database affected a global-concurrency test.

**How to apply:** Start the local server with a persistent tracked shell task, pass an existing socket directory, confirm its port, use separate development and test database names, and prepare a fresh local test database before a canonical full-suite run.

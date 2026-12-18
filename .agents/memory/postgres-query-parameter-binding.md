---
name: Postgres query parameter binding
description: Safer SQL patterns for array membership filters and literal LIKE searches with Drizzle/postgres.js.
---

Avoid binding a JavaScript string array as `ANY($1::uuid[])` in Drizzle/postgres.js query paths; some executor paths encode it as a record, causing PostgreSQL SQLSTATE 42846. For bounded lists, build a parameterized `IN (...)` clause with `sql.join(ids.map((id) => sql\`${id}\`), sql\`, \`)`. Never interpolate raw IDs.

For literal `LIKE`/`ILIKE` searches, escape the chosen marker and wildcard characters in the value, then use a simple SQL marker such as `!` with `ESCAPE '!'`. Avoid nested backslash literals in tagged SQL templates; they can be parsed unexpectedly and fail at runtime.

**Why:** A local restored-database API run exposed attendance-report 500s that had passed the unit and integration suite. Runtime execution revealed both array serialization and escape-literal parser failures.

**How to apply:** Verify generated query behavior against the real configured PostgreSQL driver for report, roster, and attendance paths that bind ID arrays or implement literal wildcard searches.

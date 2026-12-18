---
name: Zod 4 UUID compatibility
description: Preserve the project's existing generic UUID-string acceptance when migrating schemas from Zod 3.
---

Zod 4's `.uuid()` enforces RFC version and variant bits more strictly than the project's Zod 3 validators. Where the existing contract is a generic PostgreSQL UUID/GUID string, use `.guid()` to preserve compatibility; keep `.uuid()` only when RFC-conforming UUIDs are intentionally required.

**Why:** Existing fixtures and identifier values may be valid PostgreSQL UUID strings without RFC version/variant bits, and Zod 4 can otherwise turn valid API flows into 400 responses.

**How to apply:** During a Zod 4 migration, review every UUID schema and related fixture together. Verify API request/response tests before declaring the migration complete.

---
name: Hash-based migration compatibility
description: Preserve deployed schema compatibility when migration runners identify applied SQL by content hash.
---

Do not edit an already-applied migration in place. If a hash-based runner encounters a historical hash for schema-equivalent SQL, recognize it only through an exact migration-tag/hash alias backed by schema verification and a regression test. If the schema meaning changed, add a forward repair migration instead.

**Why:** Re-running altered historical SQL can fail partway through or leave an existing database in an uncertain state.

**How to apply:** Before changing or replaying old migration files, compare the applied history and live schema. Choose a narrowly scoped compatibility alias only for equivalent effects; otherwise write an idempotent forward migration.

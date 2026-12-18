---
name: Corepack subprocess version drift
description: Check package-manager resolution inside nested preparation commands before local database side effects.
---

In this workspace, the shell `pnpm` executable and the repository-pinned
Corepack version can differ. A top-level offline Corepack version check
succeeded, but a nested Corepack invocation with networking disabled could not
reuse the pinned package and stopped before running its child step.

**Why:** Preparation scripts spawn `pnpm` by name, and a child process may not
share the parent's package-manager resolution or cache availability.

**How to apply:** Before any command with database side effects, verify the
actual package manager used by both the parent and nested processes. Keep
network access disabled when the workflow must remain local, and report the
version that actually ran instead of changing dependency versions to mask the
mismatch.

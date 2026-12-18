---
name: pnpm store-link version mismatch
description: Recover when existing node_modules links were created under a different pnpm major than the workspace pin.
---

When package resolution reports missing or incompatible store paths even though
the workspace lockfile and pinned package manager agree, verify whether the
existing `node_modules` links were created by a different pnpm major. Rebuild
those links with the repository-pinned Corepack pnpm using a forced frozen
install before changing dependency versions; do not rewrite the lockfile to
match stale installed links.

**Why:** The installed tree can outlive a package-manager change in the
workspace environment. A store-layout mismatch is not evidence that the
lockfile needs dependency updates.

**How to apply:** Check `packageManager` and the active Corepack pnpm version,
then run `CI=1 corepack pnpm install --force --frozen-lockfile
--prefer-offline`. Confirm that installation completes and that the lockfile
remains unchanged before making intentional package updates.

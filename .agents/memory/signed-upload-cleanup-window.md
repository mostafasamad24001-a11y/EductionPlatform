---
name: Signed upload cleanup window
description: Safe deletion timing for objects protected by still-valid signed upload URLs.
---

Do not delete a pending object or its cleanup metadata until its signed upload capability has expired. Keep `cleanup_pending` state until storage deletion and the corresponding database update both succeed.

**Why:** Deleting the object while its signed upload URL is still valid can let the client recreate it after cleanup, leaving an untracked orphan.

**How to apply:** Base cleanup eligibility on the provider's recorded URL expiry. Use dry-run-first, server-only cleanup limited to expired, database-tracked pending objects; do not sweep a bucket by age.

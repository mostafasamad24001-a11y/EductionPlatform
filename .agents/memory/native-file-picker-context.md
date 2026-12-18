---
name: Native file picker context binding
description: Prevent delayed file selection and uploads from crossing account or tenant boundaries.
---

Treat a native file picker result as belonging to the account, membership, institution, and target resource that were active when the picker opened. Do not infer its owner from the context that happens to be active when the picker returns.

**Why:** a user or tenant can change while the operating system's picker is open; using the new context can attach a private file to the wrong form or resource.

**How to apply:** capture the relevant identity and resource/version at picker launch, reject results after any mismatch, abort unfinished uploads when scope changes, and clear stale file drafts and references.

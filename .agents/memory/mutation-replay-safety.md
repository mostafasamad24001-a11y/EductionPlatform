---
name: Mutation retry safety
description: Rules for handling uncertain outcomes after state-changing HTTP requests.
---

Do not automatically resend a state-changing request after session refresh, timeout, or network failure unless the operation has an explicit idempotency contract. A server may have committed the change even when the client never received the response; let the user or the feature recover by checking current state or explicitly retrying.

**Why:** An automatic retry after an ambiguous response can duplicate a committed side effect.

**How to apply:** Keep automatic session-refresh retries limited to safe reads. For mutations, surface the original failure and use operation-specific idempotency or status recovery when available.

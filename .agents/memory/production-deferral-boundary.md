---
name: Production deferral boundary
description: User-directed scope rule for production setup and external release actions in this project.
---

For this project, defer real production deployment and actions requiring provider accounts, secrets, domains, DNS, TLS, provider consoles, or signing material until the final pre-release stage. Complete source-repository and development-environment work that can be done safely, and label unavailable external steps `DEFERRED-EXTERNAL` or `NOT EXECUTABLE IN CURRENT ENVIRONMENT`.

Notification delivery uses deterministic fake providers only in development and tests. Production email now has a Resend adapter, but remains disabled until the final pre-release stage, when the provider account, server-side key, verified sender domain, and live verification can be supplied. Fake successes must never be recorded as real deliveries. The production background worker may still process persisted jobs and report the unavailable provider through the existing bounded retry policy.

**Why:** The user wants to build and verify the application before carrying out the final production/publishing steps.

**How to apply:** Do not create production resources, change production data, publish, or claim live-host verification during development prompts. Test provider adapters with injected local HTTP fakes; keep production email disabled until the final pre-release stage and separate authorization for provider setup and real-message verification.

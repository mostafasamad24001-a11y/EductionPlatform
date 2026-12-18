---
name: Restricted privileged workflows
description: Approved database access pattern for platform-wide administration and cross-tenant due work.
---

Use operation-specific, fixed SQL database functions for platform-administrator operations and cross-tenant due-work operations when the restricted runtime cannot safely use direct table access. Bind requests to transaction-local verified identity, enforce active platform-administrator authorization inside the database for administrative calls, and preserve existing transaction, locking, retry, and failure behavior. Do not grant broad table access or BYPASSRLS. Audit privileged functions before production activation.

**Why:** The user explicitly approved narrow database functions for these paths after the restricted runtime showed that platform tables were backend-only and the worker claims across tenants.

**How to apply:** Keep each function's operation set small and parameterized; prove the actual API and worker behavior under isolated restricted credentials; do not claim production readiness until the full function audit and workflow tests pass.

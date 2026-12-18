---
name: Report export source contract
description: Constraints to preserve when extending Reports V2 exports.
---

Exports must remain projections of the canonical Reports V2 services, with the same actor, tenant, report audience, offering scope, filters, and sort. Keep each synchronous export bounded and reject oversize results rather than truncating. CSV is the only enabled format until another renderer is both source-backed and safe for Arabic/RTL; student export remains self-only. Do not add export history, audit events, or background processing without an existing product contract.

**Why:** the repository has no existing export pipeline or verified XLSX/PDF renderer, and the report data sources define which fields and calculations are safe to expose.

**How to apply:** when adding a format or a later asynchronous phase, inspect current schemas/services first, reuse the canonical report contract, preserve explicit bounds and audience checks, and document any newly justified capability.

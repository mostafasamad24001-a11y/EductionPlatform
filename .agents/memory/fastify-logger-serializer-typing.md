---
name: Fastify logger serializer typing
description: Keep custom Fastify request serializers compatible with Fastify's default request contract.
---

Type custom request serializers with Fastify's request type and ensure the serialized `host` is a string, not Node's `string | string[]` header type. Looser serializer input/output types can make Fastify infer an incompatible raw-server generic and cause app-wide instance mismatches.

**Why:** A report-query redaction serializer exposed this non-obvious typing failure; matching Fastify's request contract removed errors from the changed files.

**How to apply:** When adding logger serializers, compare their types with Fastify's logger options and run API TypeScript checks, separating baseline errors from new ones.

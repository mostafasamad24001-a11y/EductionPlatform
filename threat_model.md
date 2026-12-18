# Threat Model

## Project Overview

Education platform for students, teachers, tenant administrators, and platform
administrators. The repository contains a Vite web client, a Fastify API, a
PostgreSQL/Drizzle data layer with tenant RLS, Supabase Auth verification, and
private file-storage adapters. Local authentication and filesystem storage are
development-only. The production host, domains, and provider projects are not
selected in this repository.

## Assets

- Account identities, access/refresh sessions, CSRF values, and identity links.
- Tenant-separated student records, grades, attendance, assessments, and
  assignment submissions.
- Private support threads, audit history, notification records, and report
  outputs.
- Private academic files, upload metadata, object keys, and short-lived signed
  storage capabilities.
- Database, Supabase service-role, and any future OAuth or push credentials.

## Trust Boundaries

- Browser/native client to Fastify: all client input and forwarded headers are
  untrusted; the server authenticates, authorizes, validates, and rate-limits.
- Fastify to PostgreSQL: tenant context is transaction-local and RLS is an
  additional database boundary; runtime and migration credentials are separate.
- Fastify to Supabase Auth/storage: provider responses and availability are
  external; privileged storage credentials stay server-side.
- Tenant/persona boundaries: Student, Teacher, Tenant Admin, and Platform Admin
  access are distinct. Platform administration is not implicit academic access.
- Development to production: local auth/storage and test database settings must
  not be accepted by production configuration.
- API to Realtime: current SSE fan-out is process-local. There is no production
  multi-instance guarantee or APNs/FCM delivery implementation.

## Scan Anchors

- Production entry: `apps/api/src/server.ts`; composition and route registration:
  `apps/api/src/app.ts`.
- Authentication and session boundaries: `apps/api/src/auth/` and
  `apps/api/src/authorization/`.
- Tenant/RLS enforcement: `packages/database/src/security/` and
  `apps/api/src/authorization/`.
- Highest-risk data surfaces: `apps/api/src/modules/{content,reports,support,grades,assessments,attendance}/`.
- Rate limiting and request logging: `apps/api/src/ratelimit/` and
  `apps/api/src/lib/logger-options.ts`.
- Development-only routes: local authentication and
  `apps/api/src/modules/content/local-dev-storage.routes.ts`; these must not be
  registered in production.

## Threat Categories

### Spoofing

Stolen or forged sessions, OAuth callback replay, and forged proxy headers could
impersonate a user or evade address-based limits. Protected routes must verify
the active identity, CSRF must protect cookie mutations, callback state must be
one-time where applicable, and proxy trust must match a configured hop count.
Local persona authentication remains loopback-only and must never be used in
production.

### Tampering

Untrusted filters, identifiers, upload metadata, or mutation bodies could alter
academic records or another tenant's data. DTO schemas, parameterized queries,
server-side permission checks, tenant-scoped repositories, RLS, and immutable
source-backed audit behavior must remain authoritative. File type and size are
validated server-side; database metadata must not claim an upload is ready
before storage verification succeeds.

### Repudiation

Sensitive academic and administrative changes need the existing audit trail,
while operational logs diagnose failures without becoming a second copy of
private records. Application audit records and infrastructure logs are separate;
neither should be silently discarded during an incident.

### Information Disclosure

Cross-tenant/peer IDORs, private file links, report exports, support content,
assessment answers, cookies, tokens, and connection details are high-value
disclosure paths. Every resource lookup must re-check authorization; signed
links stay short-lived and non-cacheable; API responses are private/no-store;
logs redact credentials and database query values.

### Denial of Service

Login abuse, request floods, large files, expensive reports/exports, slow
providers, and excessive Realtime connections can exhaust memory, connections,
or provider budgets. Request size, pagination, export row/cell/byte limits,
timeouts, per-route limits, and database pool size must stay bounded. The
current in-memory rate limiters and SSE hub are per-process protections, not
distributed controls; production scaling beyond one API instance requires a
separate reviewed design.

### Elevation of Privilege

Role confusion, mass assignment, untrusted sort/filter fields, cross-tenant
resource IDs, or platform-admin access to academic data could elevate
privileges. Authorization is server-side and tenant-scoped; RLS is a backstop,
and Platform Admin remains operational-only unless an explicit source-backed
policy says otherwise.

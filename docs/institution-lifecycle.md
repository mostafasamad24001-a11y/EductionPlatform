# Institution Lifecycle (Platform Admin)

Phase 3 — Prompts 3 + 4. Platform administrators create institutions and move
them through `active → suspended → archived` over the platform HTTP surface,
and browse the inventory with search, sort and URL-backed filters. Tenant
users never call these endpoints; they only experience the resulting access
cut-off.

## State machine

| From \ To  | active | suspended | archived |
|------------|--------|-----------|----------|
| active     | 409    | suspend   | archive  |
| suspended  | reactivate | 409    | archive  |
| archived   | 409    | 409       | 409      |

- Create always yields `active`. A new institution gets no eager config row —
  the tenant config aggregate bootstraps it lazily on first read.
- `archived` is terminal. Any invalid move is `409 INVALID_INSTITUTION_TRANSITION`.
- Concurrent transitions are resolved by `SELECT … FOR UPDATE` plus a
  conditional `UPDATE … WHERE status = <from>` inside one transaction; a lost
  race is reported as an invalid transition, never retried.

## API

All under `/api/v1/platform/institutions`, bearer auth, `requireIdentity` +
`requirePlatformAdmin` (401/403), MUTATION rate-limit policy.

| Endpoint | Success | Body |
|----------|---------|------|
| `POST /` | 201 | `{ name, slug, defaultLanguage?, timezone? }` |
| `POST /:institutionId/suspend` | 200 | `{ reason }` |
| `POST /:institutionId/reactivate` | 200 | `{ reason }` |
| `POST /:institutionId/archive` | 200 | `{ reason }` |

Errors: `400 VALIDATION_ERROR` (bad slug, missing/short/long/control-character
reason, invalid uuid), `404 INSTITUTION_NOT_FOUND`,
`409 INSTITUTION_SLUG_CONFLICT` (unique index `institutions_slug_idx` mapped by
`mapPgError`), `409 INVALID_INSTITUTION_TRANSITION`, `429`.

`reason` is trimmed, 1–500 chars, newlines/tabs allowed, other control
characters rejected. It is stored **only** in the audit row metadata
(`{ reason, previousStatus, newStatus }`) and never appears in institution
responses.

## Audit

Migration `0028_audit_platform_actor` added `actor_platform_administrator_id`
(nullable FK) and made `actor_membership_id` nullable, with a CHECK requiring
exactly one actor. Lifecycle rows use actions `institution.create`,
`institution.suspended`, `institution.reactivated`, `institution.archived`
(target entity `institution`).

- Status update + audit append commit in **one transaction** — a failed audit
  write rolls the transition back.
- Tenant audit reads (`listAuditLogs` / `getAuditLogById`) filter
  `actor_platform_administrator_id IS NULL`, so platform rows are invisible to
  tenants at the application layer; RLS additionally fails closed for
  suspended/archived institutions because `validated_membership_institution()`
  requires `institutions.status = 'active'`.

## Realtime revocation

After the transaction commits (never before), suspend and archive call
`revokeInstitutionSubscriptions(institutionId)` and
`revokeInstitutionStreams(institutionId)`: live SSE subscriptions are marked
inactive and open streams are ended. Reactivation revokes nothing. A revoked
client's reconnect fails tenant resolution against the non-active institution.

## List & detail query contract (Prompt 4)

`GET /` and `GET /:institutionId` carry OpenAPI schemas (operationIds
`listPlatformInstitutions` / `getPlatformInstitution`); the mutations keep
their MUTATION rate-limit policy, the reads stay rate-limit free.

| Parameter | Contract |
|-----------|----------|
| `limit` / `offset` | shared pagination (default 20 / 0, `limit` 1–100) |
| `status` | optional `active \| suspended \| archived` |
| `search` | optional, trimmed, ≤100 chars; case-insensitive substring over **name and slug** (ILIKE with `% _ \` escaped), empty → no filter |
| `sortBy` | `name \| slug \| status \| createdAt \| updatedAt`, default `createdAt` |
| `sortDirection` | `asc \| desc`, default `desc`; `id` breaks ties in the same direction |

- `list` and `count` share one predicate, so `total`/`hasMore` always match the
  filtered set.
- Every item (list, detail, create, transition) carries `configReady: boolean`
  — a `LEFT JOIN institution_configs` on reads, `hasConfig(tx, id)` inside the
  mutation transaction (the config row is bootstrapped lazily, so a fresh
  institution reports `false`).
- Invalid `sortBy`/`sortDirection`/`search` length → `400 VALIDATION_ERROR`
  (Fastify AJV via the route schema, same envelope as the in-handler Zod
  parse). Unknown query keys are stripped by AJV, not echoed back.
- No new migration: the query contract is read-side only.

## Web

- `CreateInstitutionDialog` / `LifecycleInstitutionDialog`
  (`apps/web/src/features/platform-admin/`), reason textarea with the archive
  warning (`data-testid="lifecycle-archive-warning"`).
- Hooks `use-create-institution` / `use-institution-lifecycle` invalidate the
  `platformAdminKeys` institution list (and detail key for lifecycle moves).
- Error codes `INSTITUTION_SLUG_CONFLICT`, `INVALID_INSTITUTION_TRANSITION`,
  `RATE_LIMITED` are localized in en/ar.
- Prompt 4: `PlatformInstitutionsPage` keeps `status`, `search`, `sortBy`,
  `sortDirection` and `offset` in the URL (`useSearchParams`, `replace: true`);
  invalid values normalize to the defaults, filter changes reset `offset`, and
  the search input debounces through the dependency-free
  `useDebouncedValue` (`apps/web/src/lib/use-debounced-value.ts`, 300 ms).
  `PlatformInstitutionDetailPage` renders the config readiness badge
  (`data-testid="institution-config-ready"`).

## Verification

- API: `platform-admin.routes.http.integration.test.ts` (create + transition
  contract, search/sort tests 58–63), `platform-institution-lifecycle.test.ts`
  (state matrix, audit in-tx, post-commit revoke, read-model tests 15–19),
  `platform-institution-list.live-db.integration.test.ts` (real ILIKE escaping,
  ordering, configReady), `map-pg-error.test.ts` (slug index),
  `audit-log.platform-actor.live-db.integration.test.ts` (tenant invisibility),
  `realtime-revoke.test.ts`, `openapi-contract.test.ts` (list/detail
  operations).
- DB: `audit-schema.db.test.ts` (platform-actor CHECK/FK) and the archived
  cases in the three RLS suites.
- Web: dialog, hook, and stale-selection suites under `features/platform-admin`
  and `features/institutions`; URL-filter tests 31–38 in
  `platform-admin.test.tsx`; `use-debounced-value.test.ts`.
- `pnpm local:verify` phase 7 walks the full lifecycle over real HTTP against
  a throwaway tenant (slug `lifecycle-smoke-target`), asserts the audit rows
  and the `institution-list-query` check (search hits with boolean
  `configReady`, `sortBy=bogus` → 400), then sweeps it via
  `pnpm --filter @education-template/database exec tsx scripts/lifecycle-smoke.ts cleanup-demo-state`
  (`count-audit <slug>` prints the platform/tenant audit split).

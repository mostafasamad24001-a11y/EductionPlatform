# Documentation Index

Navigation and authority map for the documentation in this directory (and the
plan/report records in the repository root). This file is an index only — it
does not duplicate content from the documents it points to.

## Operator documentation (start here)

| Document | Authority |
|---|---|
| [`deployment.md`](deployment.md) | Topology, environment contract (key table), prerequisites, deployment workflow, migration ownership/failure contract, post-migration verification, health/logging, edge headers + CSP target set, source-map policy, smoke usage, seeds and dangerous commands |
| [`database-backup-restore.md`](database-backup-restore.md) | Backup format, schedule/storage/retention as operator decisions, restore drill, verification sentinels |
| [`rollback.md`](rollback.md) | Application rollback, database forward-fix rules, restore-and-repoint, smoke re-gate |
| [`release-checklist.md`](release-checklist.md) | Ordered release gates, dependency-audit disposition policy, version/build-number policy |
| [`release-process.md`](release-process.md) | Release flow from gates to a release candidate, failure handling, current release-candidate status |

The repository root [`README.md`](../README.md) is the project map: stack,
structure, quickstart, command catalog, health endpoints, and links.

## Architecture notes

| Document | Authority |
|---|---|
| [`web-routing-resilience.md`](web-routing-resilience.md) | Frontend routing: lazy route strategy, eager allowlist, error-boundary placement, chunk-load recovery, how to add a route |
| [`web-form-architecture.md`](web-form-architecture.md) | Frontend forms: shared-schema parity (`.pipe`), `lib/forms` canonical stack, submit/dirty/error semantics, a11y field contract, when not to use RHF |
| [`web-query-architecture.md`](web-query-architecture.md) | Frontend data access: query-client policy and retry classes, key-factory isolation rules, AbortSignal cancellation, identity/tenant cache isolation, polling and realtime invalidation, documented fetch exceptions |
| [`institution-lifecycle.md`](institution-lifecycle.md) | Platform institution lifecycle: state machine, API contract, reason handling, platform-actor audit model, realtime revocation, verification gates |

## Plan and closure records (repository root)

| Record | Role |
|---|---|
| [`RELEASE-HARDENING-PLAN.md`](../RELEASE-HARDENING-PLAN.md) | Approved plan — phase contracts, decisions, hard stops (authoritative) |
| `RELEASE_HARDENING_V1_PHASE1_CONFIG_CLOSURE_REPORT.md` … `PHASE5_DOCUMENTATION_CLOSURE_REPORT.md` | Per-phase closure evidence (historical) |
| `RELEASE_HARDENING_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | Integrated closure record (historical; its blockers are reconciled in later reports) |
| `POST-RELEASE-HARDENING-ROADMAP-RELEASE-AUDIT.md` | Blocked audit-gate record (historical; never rewritten) |
| [`database-completion/README.md`](database-completion/README.md) | Database Completion Program V1 — approved 40-prompt plan, baselines, findings, progress, production verification, and completion reports |

## Rules

- Link only to files that exist; a broken relative link is a documentation defect (checked by the release checklist).
- The environment key table in `deployment.md` mirrors `apps/api/src/config/env.ts` — never create a second, divergent source of environment logic.
- Never embed volatile metrics (test totals, run counts) in documentation; state how to run the gates instead, and keep recorded baselines in closure reports.
- Provider-dependent capabilities (hosting, TLS, backup cadence, monitoring) are operator decisions recorded in the documents above — never described as configured.

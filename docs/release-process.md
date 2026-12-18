# Release Process

How a release moves from a validated tree to a release candidate, what happens
when a gate fails, and which decisions are operator-owned. The ordered gates
themselves live in [`release-checklist.md`](release-checklist.md); this
document is the flow around them.

## Flow

```
1. Validate the tree
     pnpm install --frozen-lockfile
     pnpm run typecheck · pnpm run lint · pnpm run build
     pnpm test                       (API -> database -> web, in that order)
     pnpm run db:check · pnpm run db:generate
        │
        ▼ any failure ──► fix the cause, re-run the failed gate and then the
        │                full sequence; never weaken a gate to get green
        ▼
2. Collect remote CI evidence
     two consecutive green runs of .github/workflows/ci.yml (both jobs)
        │
        ▼ missing ──► NOT READY; obtain the runs (commit + push of the
        │             validated tree is an operator action)
        ▼
3. Prepare the target environment
     env-contract review (deployment.md §2) · backup taken (backup doc §2)
        │
        ▼ any check fails ──► stop; no deployment proceeds
        ▼
4. Deploy per docs/deployment.md (migration as a single one-off step before
   rolling the API, health then readiness verified)
        │
        ▼ non-zero migration exit or failed health ──► docs/rollback.md
        ▼
5. Smoke gate
     node scripts/smoke.mjs  (exit 0 required)
        │
        ▼ exit 1 ──► docs/rollback.md, then re-run smoke after the fix
        ▼
6. Record the entry
     checklist run entry: revision, CI run ids, audit dispositions,
     backup drill date, artifact version, operator
        │
        ▼
7. RELEASE CANDIDATE — only if every checklist gate is checked,
   including the two-run remote CI gate
```

## Failure handling (summary)

| Failure point | Action |
|---|---|
| Any local gate (tests, static, schema) fails | Fix the cause; re-run the failed gate, then the full sequence. No gate skipping, no test deletion, no assertion weakening. |
| Remote CI red | The run is the evidence — investigate the named job/step. Local green is not a substitute. |
| Migration runner exits non-zero | Rollout stops at that step; the runner names the failing tag and applies nothing after it. Fix-forward migration or restore per [`rollback.md`](rollback.md). |
| Health/readiness not 200 after deploy | Stop the rollout; roll back the application artifact per [`rollback.md`](rollback.md). |
| Smoke exits 1 | Deployment is not accepted; roll back per [`rollback.md`](rollback.md), re-gate with smoke after the fix. |
| Critical dependency advisory appears | Blocks the release until dispositioned (checklist gate 7). |

## Version, build number, and tagging (plan §62)

- Workspace packages and API health/OpenAPI metadata use `0.1.0`. Phase 13 Prompt 3 aligns iOS `MARKETING_VERSION` and Android `versionName` to that source-backed candidate.
- Repository build-number candidates are iOS `CURRENT_PROJECT_VERSION=1` and Android `versionCode=1`. Their store histories have not been verified, so confirm each is unused and increase it if the relevant store requires before upload.
- **No git tag is created here.** The candidate is identified by the validated HEAD plus worktree delta and candidate metadata; store records, signing, deployment, and publication remain separate operator actions.

## Phase 13 Prompt 3 repository candidate

Prompt 3 prepares a repository-side candidate, not a deployed or formally
store-ready release. The product label is `Education Template` and the native
app identifier is `com.educationtemplate.mobile`. Production URLs and provider
credentials remain unassigned; release builds must fail closed if required
configuration is absent, and may not use development endpoints. The exact
version, build, identifier, and external-verification status are recorded in
[`release-checklist.md`](release-checklist.md); manual execution steps are in
[`manual-qa-plan.md`](manual-qa-plan.md).

## Terminology (plan §63)

- This repository's records state that hardening gates and operations documentation are in place. They do not claim the system is production-ready; such a claim becomes permissible only after every checklist gate passes, as decided by reviewers.
- Hosting, TLS, backup schedule/retention, and monitoring vendor are operator decisions (`PLAN INPUT`) and are never described as configured — see the `PLAN INPUT` slots in `docs/deployment.md` and `docs/database-backup-restore.md`.

## Current release-candidate status

```
RELEASE CANDIDATE STATUS: NOT READY — MANDATORY REMOTE CI EVIDENCE OUTSTANDING
```

Local validation is green, but no remote CI run exists (checklist gate 12
unchecked). Deployment of the current tree is not authorized until that gate
is satisfied — `docs/deployment.md` preflight item 1 records the same fact.

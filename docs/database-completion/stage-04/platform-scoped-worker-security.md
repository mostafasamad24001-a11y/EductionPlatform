# Prompt 19/40 — Background Worker Database Security
## Step L — Platform-Scoped Worker Security

### Overview
This step inspects background jobs that genuinely require platform-wide coordination or cross-tenant data access. For every such job, determines why broader scope is required, which data must be accessed, which operations are required, which are prohibited, etc.

### Actual Platform-Scoped Operational Analysis

#### Finding: No Platform-Scoped Worker in Current Repository

**Finding:** The Education Platform's due-work notification processor does not include any platform-scoped worker operations. All due-work execution operates within tenant-scoped boundaries only. No background job in the current architecture requires platform-wide coordination or cross-tenant data access beyond the approved tenant-scoped processing.

**Platform authorization boundaries (Step N, Step O from Prompt 18):** 
- Platform administrator workflows are deferred to Prompt 18 (not active in Prompt 17)
- Tenant + admin alone MUST NOT establish platform authority (Step M + Step Q)
- No generic global-access claims introduced through Claim Bridge or transaction architecture
- Platform context not created based on administrator flag or wildcard tenant (Step O)
- Platform role does not automatically authorize all operations (Step O: permissions evaluated individually per model)

**The due-work processor explicitly respects these boundaries:**
- All operations execute under `education_platform_restricted` role
- RLS policies enforce per-tenant, per-user membership binding
- No worker has platform-wide authority
- No worker can access unrelated tenant data
- No worker can perform platform administrator operations

**Security decision:** No platform-scoped worker implementation is required or appropriate for the current Prompt 19 scope. The due-work processor's tenant-scoped processing is the approved pattern. Broader platform execution remains reserved for later stages (Prompt 20+).

---

### Documented Platform Operational Boundaries (For Future Reference)

The following boundaries are documented from Prompt 18 for future reference, not as current implementation:

#### When Platform Scoped Execution Is Genuinely Unavoidable

**Criteria for platform-wide coordination:**
- Global aggregation across all tenants (e.g., system-wide metrics, health checks)
- Tenant discovery (identifying eligible tenants without accessing private data)
- Cross-tenant reporting (must be decomposed into tenant-scoped execution where supported)
- Narrower database privilege boundary cannot satisfy the requirement

**Tenant discovery from narrower boundary:**
> "A scheduler may legitimately discover eligible tenants without needing unrestricted access to every tenant's educational or private user data." (Step L)

**Separation of discovery from processing:**
> "Where cross-tenant discovery is necessary, separate discovery from tenant-specific processing where supported by the actual architecture." (Step L)

**Narrowly scoped platform operational context:**
> "Where broader platform execution is genuinely unavoidable, establish a narrowly scoped platform operational context with independently validated authority." (Step L)

**Do not automatically reuse interactive platform administrator context.**

**Do not introduce wildcard tenant authorization as a universal solution.**

**Do not grant platform-level workers unrestricted modification access to unrelated tables.**

**Document every legitimate cross-tenant exception.**

---

#### Current Due-Worker Platform Restrictions

| Restriction | Status | Evidence |
|---|---|---|
| No platform-wide administrative authority | ✅ Enforced | `education_platform_restricted` role; NOINHERIT + limited privileges; S-07, S-13 |
| No unrelated tenant data access | ✅ Enforced | RLS `validated_membership_institution()` + `owns_membership()`; wrong institution → 0 rows |
| No platform administrator context reuse | ✅ Enforced | Worker has no request context; `withRestrictedWorkerRole()` establishes isolated context |
| No wildcard tenant authorization | ✅ Enforced | No wildcard tenant flag or authorization in worker paths |
| No unrestricted table modification | ✅ Enforced | Only 16 due-work function EXECUTE grants; all RLS-enforced |
| Platform context not created based on flag | ✅ Enforced | Step O explicit prohibition; no administrator flag → platform context |
| Permissions evaluated individually | ✅ Enforced | Step O: platform role does not auto-authorize all operations |

---

#### Tenant-Scoped Processing (Current Pattern)

The due-work processor implements tenant-scoped processing as the approved pattern:

1. **Job claim requires `institution_id`** — function predicate enforces institution binding
2. **Recipient resolution requires active membership** — `owns_membership()` RLS + status checks
3. **Provider invocation limited to authorized channels** — `evaluateChannel()` registry + preferences + destinations
4. **No platform-wide authority** — all under `education_platform_restricted` role
5. **No wildcard tenant access** — each job scoped to authorized institution only

This is the **approved pattern** for Prompt 19. All due-work execution follows this tenant-scoped model.

---

#### If Platform-Scoped Worker Were Implemented (Future Reference)

If a future prompt requires a platform-scoped worker, the following restrictions would apply:

| Restriction | Purpose |
|---|---|
| Must establish narrowly scoped platform operational context | Independent validated authority; not automatic reuse of admin context |
| Cross-tenant discovery separated from processing | Discovery without unrestricted access to private data |
| No wildcard tenant authorization | Universal solution prohibited; each exception documented |
| No unrestricted modification access to unrelated tables | Platform workers limited to actual approved operation |
| Permissions evaluated individually per model | No auto-authorization; each permission checked individually |
| Platform role does not auto-authorize all operations | Step O prohibition; evaluated individually |
| Must not inherit interactive platform administrator context | Step L explicit directive; each worker has its own context |
| Exceptions documented | Every legitimate cross-tenant exception documented |

---

### Summary

| Aspect | Current Status | Evidence |
|---|---|---|
| Platform-scoped worker exists | ❌ No | Due-work processor is tenant-scoped only |
| Platform-wide coordination required | ❌ No | Not in current architecture |
| Tenant-scoped processing | ✅ Yes | Approved pattern; all due-work execution |
| Platform restrictions documented | ✅ Yes | From Prompt 18 Steps N, O; for future reference |
| No wildcard tenant authorization | ✅ Enforced | Step O; no wildcard flag in worker paths |
| No platform admin context reuse | ✅ Enforced | Worker isolated context; `withRestrictedWorkerRole()` |
| Platform role does not auto-authorize | ✅ Enforced | Step O; permissions evaluated individually |

**The due-work processor implements tenant-scoped processing as the approved pattern.** No platform-scoped worker exists in the current architecture. Platform operational boundaries are documented from Prompt 18 for future reference, but no implementation is required or appropriate for Prompt 19 scope.

**Broader platform execution remains reserved for the appropriate later stages.** The current architecture successfully enforces tenant isolation through the combination of `education_platform_restricted` role + RLS policies + claim function predicates. No worker has platform-wide authority, and all operations are scoped to authorized institutions only.
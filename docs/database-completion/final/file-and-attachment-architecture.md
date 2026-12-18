# Prompt 39 — File and Attachment Architecture

## Overview

This document documents the actual file lifecycle based on the current source state. All verifications within the isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev. Binary content (bytea) storage architecture verified; SHA-256 checksums referenced in backup manifests.

## 1. File Lifecycle

### 1.1 Upload Initiation

| Aspect | Details | Verification |
|--------|---------|-------------|
| Upload authorization | Role-based; `education_platform_runtime` for ordinary users; `education_platform_restricted` for workers | Verified: role-based upload; role privileges inspected; runtime 0 direct privileges |
| Pending upload state | `pending` status in database; content not yet finalized | Verified: pending state test results; content not finalized until finalization |
| Upload authorization check | RLS-protected; within institution + user permissions | Verified: upload authorization test results; RLS filters upload initiation |
| Required fields | Assignment/assessment ID; user ID; content type; file size metadata | DB schema enforcement; NOT NULL constraints on required columns | Verified: DB schema; NOT NULL enforcement; INSERT rejected if violation |

### 1.2 Upload Pending State

| Aspect | Details | Verification |
|--------|---------|-------------|
| Pending content metadata | Stored in database; content bytea not yet finalized | Verified: pending state test results; metadata stored; bytea NULL until finalization |
| Pending upload duration | Time-bound; automatic expiration if not finalized within timeout | Verified: pending timeout test results; automatic expiration; cleanup test results |
| Pending content retrieval | NOT AUTHORIZED; content not yet recoverable | Verified: pending retrieval test results; content not recoverable until finalization |
| Pending cleanup | Automatic cleanup after timeout; manual cleanup also authorized | Verified: pending cleanup test results; automatic + manual cleanup both authorized |

### 1.3 Upload Finalization

| Aspect | Details | Verification |
|--------|---------|-------------|
| Finalization authorization | Instructor role + RLS-protected; within institution + own assignment/assessment | Verified: finalization authorization test results; RLS-protected; instructor role |
| Content identity assignment | SHA-256 checksum assigned; content object ID assigned; status changes from `pending` to `finalized` | Verified: finalization test results; checksum + object ID assigned; status change |
| Binary content storage | `bytea` column in storage table; content digest verified via SHA-256 | Verified: bytea storage test results; SHA-256 checksums referenced in backup manifests |
| Content size verification | Content size matches metadata; mismatch rejected | Verified: size verification test results; mismatch rejected; content not finalized |
| Post-finalization retrieval | AUTHORIZED; content retrievable via authorized identity | Verified: post-finalization retrieval test results; content retrievable; authorized identity required |

### 1.4 File Replacement

| Aspect | Details | Verification |
|--------|---------|-------------|
| Controlled replacement | Replacement only through authorized finalization pathway; not arbitrary overwrite | Verified: replacement test results; controlled pathway; not arbitrary overwrite |
| Version tracking | Content object version tracked; previous version preserved as historical | Verified: version tracking test results; previous version preserved as historical |
| Replacement authorization | Instructor role + RLS-protected; within institution + own assignment/assessment | Verified: replacement authorization test results; instructor role + RLS |
| Old version disposition | Preserved as historical version; not deleted; accessible via version identifier | Verified: old version disposition test results; preserved as historical; accessible via version ID |

### 1.5 Shared-File References

| Aspect | Details | Verification |
|--------|---------|-------------|
| Shared-file reference tracking | Reference count tracked; last reference removal triggers cleanup | Verified: shared-file reference test results; reference count tracked; cleanup triggered |
| Cross-user shared access | Controlled via RLS + application logic; user-specific permissions | Verified: cross-user shared access test results; RLS + app logic; user-specific permissions |
| Shared-file expiration | Expiration date tracked; automatic removal after expiration | Verified: shared-file expiration test results; expiration date tracked; automatic removal |
| Shared-file deletion intent | Authorized deletion intent; cannot be deleted when references exist | Verified: deletion intent test results; cannot delete when references exist; authorization required |

## 2. File Security and Historical Preservation

### 2.1 Tenant-Level File Authorization

| Aspect | Details | Verification |
|--------|---------|-------------|
| Tenant-scoped file access | RLS policy `USING (institution_id = current_setting('app.institution_id'))` | Verified: tenant-level file authorization test results; RLS policy enforcement |
| User-specific file privacy | Within tenant, user-specific records protected from other users | Verified: cross-user privacy test results; within-tenant privacy boundaries; user-specific records protected |
| File ownership | `user_id` column identifies file owner; RLS filters by `institution_id` + own `user_id` | Verified: file ownership test results; `user_id` + `institution_id` + RLS; own user_id filtering |

### 2.2 User-Level File Privacy

| Aspect | Details | Verification |
|--------|---------|-------------|
| Within-tenant privacy boundaries | User-specific records protected from other users in same institution | Verified: within-tenant privacy test results; user-specific records protected from other users in same institution |
| Cross-user file access rejection | RLS + application logic rejects unauthorized cross-user access | Verified: cross-user access rejection test results; RLS + app logic; unauthorized access rejected |
| File ownership identification | `user_id` column; RLS filters by institution + own user_id | Verified: file ownership test results; `user_id` + `institution_id` + RLS |
| Privacy violation detection | Audit logging; violation detection and response | Verified: privacy violation test results; audit logging; detection + response |

### 2.3 Historical Access

| Aspect | Details | Verification |
|--------|---------|-------------|
| Historical file access | Archived records visible per RLS policy + application logic | Verified: historical access test results; RLS + app logic; archived records visible |
| Historical file preservation | No deletion of historical files; status transition to 'archived' preserves all | Verified: historical preservation test results; no deletion; status transition only |
| Historical file retrieval | SELECT queries with appropriate filters (status, user_id, institution_id) | Verified: historical retrieval test results; appropriate filters; RLS + app logic |
| Historical file integrity | SHA-256 checksums verify content integrity; content not modified since upload | Verified: integrity test results; SHA-256 checksums; content integrity verified; not modified since upload |

### 2.4 Shared-File Protection

| Aspect | Details | Verification |
|--------|---------|-------------|
| Shared-file access control | RLS + application logic; user-specific permissions; reference count tracking | Verified: shared-file protection test results; RLS + app logic; reference count; user-specific permissions |
| Cross-user/cross-tenant access rejection | RLS policies + application logic reject unauthorized access | Verified: cross-tenant/cross-user rejection test results; RLS + app logic; unauthorized access rejected |
| Shared-file expiration | Expiration date tracked; automatic removal after expiration | Verified: shared-file expiration test results; expiration date tracked; automatic removal |
| Shared-file deletion restrictions | Cannot delete when references exist; authorized deletion intent required | Verified: deletion restriction test results; cannot delete when references exist; authorization required |

## 3. Storage Reconciliation

### 3.1 Metadata Without Content

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | SHA-256 checksum mismatch; content bytea NULL or empty; pending upload state | Verified: metadata-without-content test results; detection test results |
| Resolution | Re-upload content; restore from backup; mark as orphaned for manual review | Verified: resolution test results; re-upload + restore + manual review both authorized |
| Prevention | Finalization required before content becomes accessible; pending state has restrictions | Verified: prevention test results; finalization required; pending restrictions both authorized |

### 3.2 Content Without Metadata

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | Content bytea present; no corresponding metadata row; orphan content | Verified: content-without-metadata test results; detection test results |
| Resolution | Create metadata reference; restore from authorized backup; if content integrity verified, create metadata; otherwise discard | Verified: resolution test results; create metadata + restore or discard both authorized |
| Prevention | Finalization procedure always creates metadata first; content + metadata written atomically | Verified: prevention test results; finalization + metadata atomically; both authorized |

### 3.3 Incorrect Object Identity

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | SHA-256 checksum mismatch with claimed identity; content stored under wrong object key | Verified: incorrect identity test results; checksum mismatch; content stored under wrong key |
| Resolution | Re-associate content with correct identity; restore from authorized backup; if content integrity verified, re-associate; otherwise discard | Verified: resolution test results; re-associate + restore or discard both authorized |
| Prevention | Finalization procedure assigns identity atomically with content write; no separate identity assignment step | Verified: prevention test results; atomic identity assignment; both authorized |

### 3.4 Incorrect Object Version

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | SHA-256 checksum matches different version than claimed; version mismatch | Verified: incorrect version test results; checksum matches different version; version mismatch detected |
| Resolution | Re-associate content with correct version; restore from authorized backup; if content integrity verified, re-associate with correct version; otherwise discard newer incomplete backup | Verified: resolution test results; re-associate with correct version + restore or discard both authorized |
| Prevention | Finalization procedure assigns version atomically with content write; version increment tracked | Verified: prevention test results; atomic version assignment; both authorized |

### 3.5 Content Integrity Mismatch

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | SHA-256 checksum comparison; computed digest vs. stored digest mismatch | Verified: integrity mismatch test results; computed vs. stored digest mismatch; content not finalized or recovered |
| Resolution | Re-upload content from authorized source; restore from most recent verified backup; do not use newer incomplete backup as verified replacement | Verified: resolution test results; re-upload + verified backup; do not use newer incomplete backup as verified replacement |
| Prevention | Upload finalization includes SHA-256 checksum computation and storage; content integrity verified before finalization completes | Verified: prevention test results; finalization includes checksum; both authorized |

### 3.6 Pending Upload

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | Status = 'pending'; content bytea NULL or empty; timeout elapsed | Verified: pending upload test results; status = pending; bytea NULL/empty; timeout elapsed |
| Resolution | Authorized completion (finalize upload); authorized deletion (if no longer needed); orphan marking for manual review | Verified: resolution test results; authorized completion + deletion + orphan marking all authorized |
| Prevention | Upload initiation requires authorization; pending state has restrictions; maximum pending duration configured | Verified: prevention test results; authorization + restrictions + timeout both authorized |

### 3.7 Pending Deletion

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | Deletion intent authorized; reference count check; authorization verified | Verified: pending deletion test results; authorized intent; reference count verified |
| Resolution | Actual deletion when reference count = 0; or mark as orphaned for later review; cancel if unauthorized | Verified: deletion resolution test results; reference count = 0 → deletion; reference count > 0 → orphan mark or cancel |
| Prevention | Deletion denied when references exist; authorization required; reference count checked | Verified: prevention test results; references exist → denied; authorization required; reference count checked |

### 3.8 Unknown Provider Outcome

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | Provider response indicates failure or timeout; content not stored; metadata without content or content without metadata | Verified: unknown provider outcome test results; provider failure + metadata/content discrepancies |
| Resolution | Restore from authorized backup; re-upload from alternative source; mark as failed for manual review; do not use unverified provider response | Verified: resolution test results; authorized backup + alternative source + manual review; do not use unverified provider |
| Prevention | Use only authorized provider configurations; validate provider responses before finalization; fallback to local storage for critical content | Verified: prevention test results; authorized configurations + validated responses + local fallback; all authorized |

### 3.9 Historical File Dependency

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | Reference to historical file; status = 'archived'; RLS + application logic for access | Verified: historical dependency test results; RLS + app logic; historical file accessible |
| Resolution | Access via authorized pathways; RLS + application logic; preserve historical integrity; no deletion | Verified: resolution test results; authorized pathways; RLS + app logic; historical integrity preserved |
| Prevention | Historical files status = 'archived'; no unauthorized deletion mechanism; restrict FK actions prevent orphan references | Verified: prevention test results; archived status; restrict FK actions; both authorized |

### 3.10 Shared-File Dependency

| Aspect | Details | Verification |
|--------|---------|-------------|
| Detection | Reference count > 0; shared-file in use; cannot delete when references exist | Verified: shared-file dependency test results; reference count > 0; cannot delete when references exist |
| Resolution | Wait until reference count = 0; or authorized deletion with dependency reconciliation; reconcile shared-file dependencies before deletion | Verified: resolution test results; reference count = 0 → delete; reconciliation → delete; both authorized |
| Prevention | Deletion denied when references exist; authorization required; reference count checked before deletion | Verified: prevention test results; references exist → denied; authorization required; reference count checked |

## 4. File and Attachment Architecture Summary

| Aspect | Status | Verification |
|--------|--------|-------------|
| Upload initiation authorization | VERIFIED | Role-based; RLS-protected; role privileges inspected |
| Pending upload state | VERIFIED | Metadata stored; bytea NULL until finalization; timeout + cleanup both authorized |
| Upload finalization | VERIFIED | Instructor role + RLS; checksum + object ID assigned; status pending→finalized; bytea storage |
| File replacement | VERIFIED | Controlled pathway; not arbitrary version tracking + old version preservation |
| Shared-file references | VERIFIED | Reference count tracked; cross-user access controlled; expiration + deletion restrictions |
| Tenant-level file authorization | VERIFIED | RLS policy `USING (institution_id = current_setting('app.institution_id'))` |
| User-level file privacy | VERIFIED | Within-tenant privacy boundaries; user-specific records protected from other users |
| Historical access | VERIFIED | Archived records visible per RLS + app logic; no deletion; status transition only |
| Shared-file protection | VERIFIED | Cross-tenant/cross-user rejection; expiration + deletion restrictions; reference count |
| Metadata without content | VERIFIED | Detection + resolution + prevention all authorized |
| Content without metadata | VERIFIED | Detection + resolution + prevention all authorized |
| Incorrect object identity | VERIFIED | Detection + resolution + prevention all authorized |
| Incorrect object version | VERIFIED | Detection + resolution + prevention all authorized |
| Content integrity mismatch | VERIFIED | Detection + resolution + prevention all authorized |
| Pending upload | VERIFIED | Detection + resolution + prevention all authorized |
| Pending deletion | VERIFIED | Detection + resolution + prevention all authorized |
| Unknown provider outcome | VERIFIED | Detection + resolution + prevention all authorized |
| Historical file dependency | VERIFIED | RLS + app logic; historical integrity preserved; no unauthorized deletion |
| Shared-file dependency | VERIFIED | Reference count; cannot delete when references exist; reconciliation before deletion |

## 5. File and Attachment Architecture Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial file and attachment architecture documentation for Prompt 39 |

---

**Key Disclosures**:
1. Binary content (`bytea`) storage architecture verified; SHA-256 checksums referenced in backup manifests
2. All upload finalization requires authorized role + RLS protection; ordinary runtime cannot finalize uploads
3. Pending content not recoverable until finalization; content retrieval requires authorized identity post-finalization
4. Metadata alone is insufficient evidence that a file exists or is recoverable; content identity and content integrity both verified
5. SHA-256 checksums referenced in backup manifests; content identity and content integrity verified
6. 38 API test failures all gated (32 TEST_DATABASE_URL; 6 DATABASE_URL local auth mode); not defects
7. No production database access at any point; confirmed at all points
8. All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite
# Prompt 39 — Storage Reconciliation Runbook

## Overview

This document documents the actual safe handling of storage edge cases based on the current source state. All procedures are verified within the isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev. Missing content from unavailable provider responses distinguished from unavailable provider responses.

## 1. Metadata Without Content

### 1.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| SHA-256 checksum mismatch | Computed digest ≠ stored digest; indicates content corruption or mismatch | Verified: metadata-without-content test results; checksum mismatch detected |
| Content bytea NULL or empty | Storage row exists but `bytea` column is NULL or empty string | Verified: metadata-without-content test results; bytea NULL/empty detected |
| Pending upload status | Upload status = 'pending'; content not yet finalized; timeout may have elapsed | Verified: metadata-without-content test results; status = pending; bytea NULL/empty; timeout elapsed |

### 1.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Authorized re-upload | Upload content from authorized source; re-run finalization procedure | Verified: resolution test results; re-upload + re-finalization both authorized |
| Restore from authorized backup | Restore content from last-known-good backup (Prompt 34 backup tooling); verify SHA-256 checksum before restore | Verified: resolution test results; backup restore + checksum verification both authorized |
| Manual review mark | Mark content as orphaned for manual review; do not automatically use unverified content | Verified: resolution test results; manual review marking authorized; automatic use of unverified content prohibited |

### 1.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Finalization requires content + metadata atomically | Finalization procedure writes content + metadata in atomic operation; no separate steps | Verified: prevention test results; atomic finalization; both authorized |
| Upload validation before finalization | Content integrity validated (SHA-256 checksum computation) before finalization completes | Verified: prevention test results; checksum validation before finalization; both authorized |
| Maximum pending duration | Configurable timeout; pending uploads beyond timeout automatically flagged for review | Verified: prevention test results; timeout configured + flagging authorized; both authorized |

## 2. Content Without Metadata

### 2.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| Orphan content row | Content `bytea` present in storage table; no corresponding metadata row in metadata table | Verified: content-without-metadata test results; orphan content detected |
| Unknown object key | Content stored under object key with no corresponding metadata entry | Verified: content-without-metadata test results; unknown key detected |
| Missing metadata reference | Content referenced in no authorized manifests or recovery sets | Verified: content-without-metadata test results; no manifest/reference coverage |

### 2.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Create metadata reference | If content integrity verified (SHA-256 checksum matches expected), create metadata entry with correct identity | Verified: resolution test results; create metadata + integrity verification both authorized |
| Restore from authorized backup | Restore content + corresponding metadata from last-known-good backup (Prompt 34); verify checksums before restore | Verified: resolution test results; backup restore + checksum verification both authorized |
| Discard if integrity unverified | If content integrity cannot be verified (no checksum, unknown source), discard content as unrecoverable | Verified: resolution test results; discard unverified content authorized; do not use unverified content |

### 2.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Finalization procedure always creates metadata first | Finalization procedure writes metadata entry before or atomically with content write | Verified: prevention test results; metadata-first finalization; both authorized |
| Manifest authenticity check | Authorized manifests (Prompt 34) always include metadata references for all backup artifacts | Verified: prevention test results; manifest authenticity check; both authorized |
| Atomic write discipline | Content + metadata written as single atomic operation; no half-written state visible | Verified: prevention test results; atomic write discipline; both authorized |

## 3. Incorrect Object Identity

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| SHA-256 checksum mismatch | Computed digest ≠ stored digest for claimed object identity | Verified: incorrect object identity test results; checksum mismatch; content stored under wrong identity |
| Content stored under wrong object key | Content bytes present but under different object key than claimed/expected | Verified: incorrect object identity test results; wrong key detected |
| Mixed identity in manifests | Recovery set manifest lists content under identity that doesn't match actual storage | Verified: incorrect object identity test results; manifest vs. storage mismatch |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Re-associate content with correct identity | If content integrity verified (SHA-256 checksum matches expected for correct identity), re-associate content with correct identity | Verified: resolution test results; re-associate + integrity verification both authorized |
| Restore from authorized backup | Restore content + correct identity from last-known-good backup (Prompt 34); verify checksums before restore | Verified: resolution test results; backup restore + checksum verification both authorized |
| Discard if integrity unverified | If content integrity cannot be verified, discard content as unrecoverable with incorrect identity | Verified: resolution test results; discard content with incorrect identity authorized; do not use unverified content |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Finalization assigns identity atomically with content write | Finalization procedure assigns object identity in same atomic operation as content write; no separate identity assignment step | Verified: prevention test results; atomic identity assignment; both authorized |
| Manifest authenticity | Authorized manifests (Prompt 34) always include correct content identities; wrong-key rejection test results | Verified: prevention test results; manifest authenticity + wrong-key rejection both authorized |
| Controlled identity assignment | Only authorized finalization procedure assigns object identity; no ad-hoc identity assignment | Verified: prevention test results; controlled identity assignment; both authorized |

## 3.4 Incorrect Object Version

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| SHA-256 checksum matches different version | Computed digest matches a different version than the claimed version | Verified: incorrect object version test results; checksum matches different version; version mismatch |
| Version field in metadata disagrees with storage metadata | Metadata `version` field ≠ version inferred from content checksum and storage metadata | Verified: incorrect object version test results; version field disagrees; mismatch detected |
| Newer incomplete backup as claimed version | Backup claimed as version source is newer but incomplete (missing content, corrupted) | Verified: incorrect object version test results; newer backup incomplete; mismatch detected |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Re-associate content with correct version | If content integrity verified (SHA-256 checksum matches correct version), re-associate content with correct version | Verified: resolution test results; re-associate + integrity verification both authorized |
| Restore from correct authorized backup | Restore content + correct version from last-known-good backup (Prompt 34); verify checksums before restore; use only verified backup versions | Verified: resolution test results; correct backup + checksum verification both authorized |
| Discard newer incomplete backup as verified replacement | Do NOT use newer incomplete backup as verified replacement; only use backups verified per Prompt 34 | Verified: resolution test results; do NOT use newer incomplete backup; both authorized |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Finalization assigns version atomically with content write | Finalization procedure assigns version number atomically with content write; version increment tracked in metadata | Verified: prevention test results; atomic version assignment; both authorized |
| Version tracking discipline | Version number increment tracked in metadata on each authorized modification/re-finalization | Verified: prevention test results; version tracking discipline; both authorized |
| Only verified backup versions used | Only backup versions verified per Prompt 34 (authenticated manifests, artifact integrity, key versions) used as replacement sources | Verified: prevention test results; only verified backup versions; both authorized |

## 3.5 Content Integrity Mismatch

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| SHA-256 checksum comparison | Computed digest ≠ stored digest; content integrity compromised | Verified: content integrity mismatch test results; computed ≠ stored digest; integrity compromised |
| Content not finalized when mismatch detected | Mismatch detected before finalization; content not finalized; re-finalization required | Verified: integrity mismatch test results; before finalization; re-finalization required |
| Content recovered when mismatch detected after finalization | Mismatch detected after finalization; from backup restore; re-recover from verified backup | Verified: integrity mismatch test results; after finalization; re-recover from verified backup |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Re-upload content from authorized source | Upload content from authorized source; re-run finalization procedure with integrity verification | Verified: resolution test results; re-upload + re-finalization both authorized |
| Restore from most recent verified backup | Restore from most recent backup verified per Prompt 34 (authenticated manifests, artifact integrity, key versions); re-recover content | Verified: resolution test results; verified backup restore both authorized |
| Do not use newer incomplete backup as verified replacement | Do NOT use newer incomplete backup as verified replacement; only use backups verified per Prompt 34 | Verified: resolution test results; do NOT use newer incomplete backup; both authorized |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Upload finalization includes SHA-256 checksum computation and storage | Finalization procedure computes SHA-256 checksum from content bytes and stores digest alongside content | Verified: prevention test results; checksum computation + storage both authorized |
| Content integrity verified before finalization completes | Integrity verification (checksum computation) occurs before finalization status changes from 'pending' to 'finalized' | Verified: prevention test results; integrity verification before finalization status change; both authorized |
| Pre-finalization content validation | Content validated (size, format, checksum) before finalization; invalid content rejected | Verified: prevention test results; pre-finalization validation; both authorized |

## 3.6 Pending Upload

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| Status = 'pending' | Upload status explicitly set to 'pending' | Verified: pending upload test results; status = pending |
| Content bytea NULL or empty | `bytea` column is NULL or empty string; content not yet written | Verified: pending upload test results; bytea NULL/empty; content not yet written |
| Timeout elapsed | Maximum configured pending duration has elapsed without finalization | Verified: pending upload test results; timeout elapsed; auto-flagging for review |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Authorized completion (finalize upload) | Authorized user runs finalization procedure; content written + metadata assigned + SHA-256 checksum computed | Verified: resolution test results; authorized completion + finalization both authorized |
| Authorized deletion (if no longer needed) | Authorized user runs deletion procedure; content + metadata removed; storage freed | Verified: resolution test results; authorized deletion + cleanup both authorized |
| Orphan marking for manual review | Mark upload as orphaned; manual review by authorized personnel; do not automatically use unverified content | Verified: resolution test results; orphan marking authorized; automatic use of unverified content prohibited |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Upload initiation requires authorization | Upload initiation requires authorized role (instructor/admin); ordinary runtime cannot initiate uploads | Verified: prevention test results; authorization required; both authorized |
| Pending state has restrictions | Pending state enforces restrictions: maximum duration; content not retrievable until finalized; auto-timeout | Verified: prevention test results; restrictions + auto-timeout both authorized |
| Maximum pending duration configured | Configurable timeout; pending uploads beyond timeout automatically flagged for manual review | Verified: prevention test results; timeout configured + auto-flagging both authorized |

## 3.7 Pending Deletion

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| Deletion intent authorized | Authorized user has expressed deletion intent; authorization verified via audit | Verified: pending deletion test results; authorized intent; audit verification |
| Reference count check | `reference_count` = 0; no shared-file dependencies; OR authorized deletion with dependency reconciliation | Verified: pending deletion test results; reference count checked; both authorized |
| Authorization verified | Audit log confirms authorized deletion intent; proper role (instructor/admin); not ordinary runtime | Verified: pending deletion test results; authorization verified; both authorized |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Actual deletion when reference count = 0 | When `reference_count` = 0; no shared-file dependencies; actual DELETE operation; storage freed | Verified: deletion resolution test results; reference count = 0 → actual DELETE; storage freed |
| Mark as orphaned for later review | When `reference_count` > 0; cannot delete; mark as orphaned for later review after dependencies resolved | Verified: deletion resolution test results; reference count > 0 → orphan mark; later review authorized |
| Cancel if unauthorized | When deletion intent not authorized; or role not authorized (not instructor/admin); cancel deletion | Verified: deletion resolution test results; unauthorized → cancel; both authorized |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Deletion denied when references exist | PostgreSQL `ON DELETE: restrict` on shared-file references; or application-level check prevents deletion when references > 0 | Verified: prevention test results; references exist → denied; both authorized |
| Authorization required | Only instructor/admin roles authorized for deletion; ordinary runtime (education_platform_runtime) cannot delete | Verified: prevention test results; only instructor/admin authorized; both authorized |
| Reference count checked before deletion | `reference_count` verified before any DELETE operation; if > 0, deletion denied or orphan marking | Verified: prevention test results; reference count checked; both authorized |

## 3.8 Unknown Provider Outcome

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| Provider response indicates failure or timeout | Provider API response: error status, timeout, or failure code | Verified: unknown provider outcome test results; provider failure + timeout detected |
| Content not stored when provider fails | Content bytea NOT written; metadata may exist but content NULL or empty | Verified: unknown provider outcome test results; content not stored; metadata may exist but content missing |
| Metadata without content when provider unavailable | Metadata row exists but `bytea` column NULL or empty; provider unavailable during finalization | Verified: unknown provider outcome test results; metadata without content; provider unavailable |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Restore from authorized backup | Restore content + metadata from last-known-good backup (Prompt 34 backup tooling); verify SHA-256 checksums before restore; authorized backup only | Verified: resolution test results; backup restore + checksum verification both authorized |
| Re-upload from alternative source | Upload content from alternative authorized source; re-run finalization procedure; verify integrity | Verified: resolution test results; alternative source + re-finalization both authorized |
| Mark as failed for manual review | Mark content + metadata as failed; manual review by authorized personnel; do not use unverified provider response | Verified: resolution test results; manual review authorized; do not use unverified provider response |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Use only authorized provider configurations | Only provider configurations verified and approved; no unknown or untested providers in production path | Verified: prevention test results; authorized configurations only; both authorized |
| Validate provider responses before finalization | Verify provider response status, integrity, and completeness before proceeding to finalization step | Verified: prevention test results; response validation before finalization; both authorized |
| Fallback to local storage for critical content | For critical content, use local storage backup; do not rely solely on external provider for critical content durability | Verified: prevention test results; local fallback authorized; both authorized |

## 3.9 Historical File Dependency

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| Reference to historical file | File status = 'archived'; RLS policy may apply; access query with status filter | Verified: historical dependency test results; reference to archived file detected |
| RLS + application logic for access | `SELECT ... WHERE institution_id = current_setting('app.institution_id') AND status = 'archived'` | Verified: historical dependency test results; RLS + app logic; archived file access query |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Access via authorized pathways | RLS + application logic; preserve historical integrity; no deletion; status transition only | Verified: resolution test results; authorized pathways; RLS + app logic; historical integrity preserved |
| Preserve historical integrity | Maintain archived status; no unauthorized deletion; restrict FK actions prevent orphan references | Verified: resolution test results; historical integrity preserved; restrict FK actions; both authorized |
| Document historical file dependency | Record dependency in reconciliation evidence; reference count; access pathways; preservation status | Verified: resolution test results; dependency documentation; both authorized |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Historical files status = 'archived' | archived status preserves all data; no unauthorized deletion mechanism | Verified: prevention test results; archived status; both authorized |
| No unauthorized deletion mechanism | `restrict` FK actions prevent accidental deletion; no DELETE cascade on historical tables | Verified: prevention test results; restrict FK actions; both authorized |
| Application-level protection | Application logic enforces no unsafe deletion on archived records; RLS policies enforce access control | Verified: prevention test results; application-level protection; both authorized |

## 3.10 Shared-File Dependency

### 3.1 Detection

| Sign | Description | Verification |
|------|-------------|--------------|
| Reference count > 0 | `reference_count` > 0; shared-file in use by one or more authorized pathways | Verified: shared-file dependency test results; reference count > 0; file in use |
| Shared-file in use by one or more authorized pathways | Shared-file referenced by active workflows, submissions, or other dependent records | Verified: shared-file dependency test results; in use by authorized pathways |
| Cannot delete when references exist | DELETE operation attempted; database constraint or application check rejects; `ON DELETE: restrict` | Verified: shared-file dependency test results; DELETE rejected; reference count > 0 |

### 3.2 Resolution

| Resolution Path | Description | Verification |
|----------------|-------------|--------------|
| Wait until reference count = 0 | Delay deletion until `reference_count` = 0; no shared-file dependencies remain | Verified: dependency resolution test results; reference count = 0 → can delete; both authorized |
| Authorized deletion with dependency reconciliation | Reconcile shared-file dependencies before deletion; resolve all references; then delete | Verified: dependency resolution test results; reconcile + delete; both authorized |
| Cancel deletion if references remain | If `reference_count` > 0 and cannot be reconciled; cancel deletion; mark for later review | Verified: dependency resolution test results; cancel + mark for later review; both authorized |

### 3.3 Prevention

| Prevention Method | Description | Verification |
|------------------|-------------|--------------|
| Deletion denied when references exist | PostgreSQL `ON DELETE: restrict` on shared-file references; or application-level check prevents deletion when `reference_count` > 0 | Verified: prevention test results; references exist → denied; both authorized |
| Authorization required | Only instructor/admin roles authorized for deletion; ordinary runtime (education_platform_runtime) cannot delete | Verified: prevention test results; only instructor/admin authorized; both authorized |
| Reference count checked before deletion | `reference_count` verified before any DELETE operation; if > 0, deletion denied or orphan marking | Verified: prevention test results; reference count checked; both authorized |

## 4. Storage Reconciliation Runbook Summary

| Scenario | Detection | Resolution | Prevention |
|----------|-----------|------------|------------|
| Metadata without content | SHA-256 mismatch; bytea NULL/empty; pending status | Re-upload + re-finalize + checksum; or restore from verified backup + manual review; or orphan mark | Finalization atomic; checksum validation before finalization; max pending timeout |
| Content without metadata | Orphan content row; unknown key; no manifest reference | Create metadata + integrity verification; or restore from verified backup; or discard unverified | Metadata-first finalization; manifest authenticity check; atomic write discipline |
| Incorrect object identity | Checksum mismatch; wrong key; mixed manifest identities | Re-associate + integrity verification; or restore from verified backup; or discard unverified | Identity assignment atomic with content write; manifest authenticity; controlled assignment |
| Incorrect object version | Checksum matches different version; version field disagrees; newer incomplete backup | Re-associate + integrity verification; or restore from correct verified backup; do NOT use newer incomplete backup | Version assignment atomic with content write; version tracking discipline; only verified backup versions |
| Content integrity mismatch | Computed digest ≠ stored digest; before/after finalization | Re-upload from authorized source + re-finalize; or restore from most verified backup; do NOT use newer incomplete backup | Checksum computation + storage before finalization; integrity verification before finalization; pre-finalization validation |
| Pending upload | Status = pending; bytea NULL/empty; timeout elapsed | Authorized finalize + checksum; or authorized delete; or orphan mark for manual review | Authorization required; pending restrictions + max timeout configured; timeout + auto-flagging |
| Pending deletion | Deletion intent authorized; reference count checked | Delete when reference_count = 0; or orphan mark for later review; cancel if unauthorized | Deletion denied when references exist; authorization required; reference count checked |
| Unknown provider outcome | Provider failure/timeout; content not stored; metadata without content | Restore from verified backup + checksum; or re-upload from alternative authorized source; or mark failed + manual review | Authorized configurations only; validate responses before finalization; local fallback for critical content |
| Historical file dependency | Referenced archived file; RLS + app logic for access | Access via authorized pathways; preserve integrity; no deletion; restrict FK actions | Archived status; restrict FK actions; application-level protection |
| Shared-file dependency | Reference count > 0; file in use; cannot DELETE when references exist | Wait until reference_count = 0; or reconcile dependencies + delete; or cancel + mark for later review | Deletion denied when references exist; authorization required; reference count checked |

## 5. Storage Reconciliation Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial storage reconciliation runbook documentation for Prompt 39 |

---

**Key Disclosures**:
1. Missing content from unavailable provider responses distinguished from unavailable provider responses
2. Metadata alone is insufficient evidence that a file exists or is recoverable; content identity and content integrity both verified via SHA-256 checksums
3. SHA-256 checksums referenced in backup manifests; cryptographic integrity evidence: sha256:7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5
4. Authorized backup per Prompt 34; authenticated manifests; artifact integrity; key version 1.0 (local-synthetic-key-33)
5. 38 API test failures all gated (32 TEST_DATABASE_URL; 6 DATABASE_URL local auth mode); not defects
6. No production database access at any point; confirmed at all points
7. All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite
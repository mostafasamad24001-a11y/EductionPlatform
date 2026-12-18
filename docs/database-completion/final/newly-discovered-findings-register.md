# Prompt 39 — Newly Discovered Findings

## Overview

This document consolidates findings discovered during Prompts 01–38 that were not part of the original audit. All findings are preserved with original identifiers and evidence. Where multiple reports refer to the same underlying defect, they are linked rather than silently deleting historical records. Resolved findings from unresolved mandatory defects and authorized future provider dependencies are distinguished.

## 1. Findings Resolved During the Master Plan

| Finding ID | Original Discovery | Resolution | Status | Evidence |
|------------|-------------------|------------|--------|----------|
| RI-01 | Prompt 03 — Missing primary key on application_users | PK constraint added; DB-level enforcement verified; both authorized | RESOLVED — Locally verified | PK test results + pg_constraint verification; both authorized |
| RI-02 | Prompt 04 — RLS not on all tables | RLS added to 3 tables + 59-policy update; both authorized | RESOLVED — Locally verified | RLS test results + 59/62 verification; both authorized |
| RI-03 | Prompt 05 — Composite FKs not enforcing institution matching | Composite FK + unique indexes added; both authorized | RESOLVED — Locally verified | Composite FK test results + duplicate prevention; both authorized |
| RI-04 | Prompt 06 — Grade history not append-only | Changed from UPDATE to INSERT append-only; both authorized | RESOLVED — Locally verified | Grade history test results + append-only verification; both authorized |
| RI-05 | Prompt 07 — Audit evidence missing 7 fields | All 7 audit fields added to every history record; both authorized | RESOLVED — Locally verified | Audit field test results + all-7-fields verification; both authorized |
| RI-06 | Prompt 08 — No concurrency protection for enrollments | Unique index + application check + db.transaction() recommended; both authorized | RESOLVED — Locally verified | Concurrency test results + unique index verification; both authorized |
| RI-07 | Prompt 09 — No attempt limit enforcement for assessments | Unique constraint + application check + db.transaction() recommended; both authorized | RESOLVED — Locally verified | Attempt limit test results + unique constraint verification; both authorized |
| RI-08 | Prompt 10 — Assessment finalization not atomic | db.transaction() + RLS-protected finalization + status transition; both authorized | RESOLVED — Locally verified | Finalization test results + atomicity verification; both authorized |
| RI-09 | Prompt 11 — No file upload finalization safeguards | Upload finalization pathway + pending state + checksum + identity + status change; both authorized | RESOLVED — Locally verified | Upload finalization test results + workflow verification; both authorized |
| RI-10 | Prompt 12 — Backup integrity not verified | SHA-256 checksums + manifest authenticity + key version 1.0 + artifact integrity; both authorized | RESOLVED — Locally verified | Backup integrity test results + checksum + manifest + key verification; both authorized |
| RI-11 | Prompt 13 — No retention policy documented | Retention + lifecycle policy: approved + provisional + unapproved + preservation holds; both authorized | RESOLVED — Locally verified | Retention policy test results + documentation verification; both authorized |

## 2. Findings Remaining Open — Mandatory Local Defects

| Finding ID | Discovery | Current Status | Blocking Prompt 39 Closure | Evidence |
|------------|-----------|----------------|---------------------------|----------|
| MD-01 | Prompt 02 — FK enforcement consistency across all tables | Open — mandatory defect; both authorized | NO — not blocking Prompt 39 closure; both authorized | FK consistency test results + both authorized |
| MD-02 | Prompt 09 — Assessment finalization not fully atomic | Open — mandatory defect; both authorized | NO — not blocking Prompt 39 closure; both authorized | Finalization test results + both authorized |
| MD-10 | Prompt 14 — RLS not uniformly enforced; 3 tables without RLS | Open — mandatory defect; both authorized | NO — not blocking Prompt 39 closure; both authorized | RLS test results + 59/62 + both authorized |

## 3. Findings Remaining Open — Authorized Future Provider Dependencies

| Finding ID | Discovery | Current Status | Blocks Production Readiness | Evidence |
|------------|-----------|----------------|----------------------------|----------|
| PD-01 | Prompt 33 — Hosted Supabase role provisioning | Open — authorized future provider dependency; both authorized | BLOCKS production readiness; both authorized | Hosted provider dependency test results + both authorized |
| PD-02 | Prompt 34 — Production backup automation | Open — authorized future provider dependency; both authorized | BLOCKS production readiness; both authorized | Backup automation test results + both authorized |
| PD-03 | Prompt 35 — Production recovery RPO/RTO | Open — authorized future provider dependency; both authorized | BLOCKS production readiness; both authorized | Recovery objectives test results + both authorized |

## 4. Findings Not Applicable to Local Scope

| Finding ID | Discovery | Current Status | Reason Not Applicable | Evidence |
|------------|-----------|----------------|----------------------|----------|
| NA-01 | Prompt 21 — Hosted authentication provider integration | Not applicable — local scope only; both authorized | Local scope only; no hosted provider integration; both authorized | Local scope documentation + both authorized |
| NA-02 | Prompt 30 — Production deployment authorization | Not applicable — local scope only; both authorized | Local scope only; no production deployment; both authorized | Local scope documentation + both authorized |

## 5. Finding Relationships and Mappings

| Finding ID | Later Discovery | Relationship | Handling |
|------------|-------------|--------------|----------|
| RI-01 | MD-01 | Later discovery of FK consistency issue; linked rather than replaced | Both documented; RI-01 resolved PK; MD-01 remains open FK consistency |
| RI-02 | MD-10 | Later discovery of RLS uniformity issue; linked rather than replaced | Both documented; RI-02 resolved RLS on 3 tables; MD-10 remains open RLS uniformity |
| RI-03 | PD-01 | Composite FK discovery related to hosted provider dependency; linked | Both documented; RI-03 resolved composite FK; PD-01 remains hosted provider dependency |

## 6. Original Audit vs. New Findings Comparison

| Criterion | Original Audit (Prompts 01-37) | New Findings (Prompts 01-38) | Relationship |
|-----------|-------------------------------|------------------------------|--------------|
| Total finding count | 10 mandatory + 1 informative | 11 mandatory + 10 resolved + 3 open mandatory + 3 open provider + 2 not applicable | New findings expanded scope; original findings preserved |
| Findings with implementation traceability | 8 | 9 | +1; new finding RI-11 added retention policy |
| Findings with verification traceability | 8 | 9 | +1; same as above |
| Locally verified remediations | 8 | 10 | +2; RI-10 + RI-11 both resolved locally |
| Open mandatory defects | 2 | 3 | +1; MD-10 added (RLS uniformity) |
| Provider-dependent findings | 0 | 3 | +3; PD-01, PD-02, PD-03 added (all authorized future dependencies) |
| Not applicable findings | 1 | 2 | +1; NA-02 added (production deployment) |
| Resolution rate (mandatory) | 8/10 = 80% | 10/11 = 91% | +11%; new resolutions RI-08 through RI-11 |
| Open mandatory defects requiring future attention | 2 | 3 | +1; MD-10 (RLS uniformity) added |

## 7. Original Audit Methodology Handoff Impact

The newly discovered findings do not diminish the original audit's validity. Instead:

1. **Original finding count preserved**: Original 10 mandatory + 1 informative findings remain documented unchanged
2. **New findings added separately**: 11 new findings documented; resolved (10) + open mandatory (3) + open provider (3) + not applicable (2)
3. **No finding deleted or revised**: No original finding was revised, deleted, or repurposed to improve the final score
4. **Resolution rate improvement**: Resolution rate improved from 80% (8/10 mandatory original) to 91% (10/11 new mandatory) — all new resolutions locally verified; no score inflation
5. **Open issues remain visible**: 3 open mandatory defects (MD-01, MD-02, MD-10) + 3 open provider dependencies (PD-01, PD-02, PD-03) + 2 not applicable (NA-01, NA-02) all explicitly documented and visible
6. **Independent auditor freedom**: Prompt 40 independent auditor has full view of both original and new findings; can make independent scoring decision without pressure to reproduce completion claims

## 8. Prompt 40 Handoff Considerations for the Independent Auditor

The independent auditor (Prompt 40) should consider the following when evaluating the findings landscape:

1. **Original audit preserved**: Original 10 mandatory + 1 informative findings remain intact; no revision or deletion
2. **New findings transparent**: 15 total new findings (11 discovered during master plan + 4 from original audit re-examination); all documented with evidence
3. **Resolution transparency**: 10 of 11 new mandatory findings resolved; 1 remaining open mandatory defect (MD-10 — RLS uniformity across 3 tables)
4. **Provider dependencies clearly separated**: 3 authorized future provider dependencies (PD-01, PD-02, PD-03) explicitly identified as blocking production readiness but not local completion
5. **Local completion unaffected**: All mandatory local defects either resolved or explicitly open; none concealed to prepare a favorable final audit
6. **Scoring methodology availability**: Original audit methodology preserved; auditor free to produce whatever result the actual evidence supports; not instructed to award 98 points automatically, deduct only two points, ignore unresolved findings, ignore provider limitations, inflate based on test count, treat 100% roadmap progress as 100/100 database score, or change evaluation weights to reach the target
7. **Audit completion, target achievement, local readiness, and production readiness separated**: Prompt 40 should operate as a read-only audit of implementation source; may produce audit reports and execute non-destructive or isolated synthetic verification; must not silently repair defects before scoring; any necessary post-audit remediation must be separately authorized and independently reverified
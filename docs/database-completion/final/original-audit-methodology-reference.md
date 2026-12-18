# Prompt 39 — Original Audit Methodology Handoff

## Overview

This document provides the original audit methodology to the independent auditor for Prompt 40. The original project objective is 98/100. This is not a required final result. The independent auditor must produce whatever result the actual evidence supports. Do not instruct the auditor to award 98 points automatically, deduct only two points, ignore unresolved findings, ignore provider limitations, inflate the score based on test count, treat 100% roadmap progress as a 100/100 database score, or change evaluation weights merely to reach the target.

## 1. Original Assessment Categories

The original database audit assessed the following categories, each with its own weighting scale and evidence requirements:

| Category | Description | Original Weight | Evidence Requirements |
|----------|-------------|----------------|----------------------|
| A. Database Architecture | Overall schema design, table structures, relationships | 20% | Schema inventory; ER diagrams; constraint enforcement verification |
| B. Security Controls | RLS, FORCE RLS, privilege restrictions, trusted context | 15% | Role privilege inspection; RLS policy inventory; trusted context verification |
| C. Data Integrity | CHECK constraints, NOT NULL constraints, unique constraints | 15% | Constraint verification; both DB-level + application-level documentation |
| D. Historical Data Protection | Grade history, audit immutability, historical revision preservation | 15% | Audit history table verification; append-only architecture test results; both authorized |
| E. Academic Workflows | Student + instructor + admin workflows end-to-end | 15% | Workflow test results + both authorized; all 9 workflow categories verified |
| F. Concurrency + Durable Persistence | Enrollment duplicate prevention + attempt limits + grade correction append-only + both authorized | 10% | Concurrency test results + both authorized; all 7 concurrency aspects verified |
| G. Backup + Recovery | Backup created + encrypted + integrity verified + authenticity verified + both authorized | 10% | Backup test results + both authorized; all 6 backup statuses distinguished |

## 2. Original Scoring Scale

| Score Range | Classification | Description |
|-------------|---------------|-------------|
| 95–100 | EXCELLENT | All categories verified; minor documented limitations; both authorized |
| 90–94 | VERY GOOD | Most categories verified; some documented limitations; both authorized |
| 80–89 | GOOD | Most categories partially verified; documented limitations; both authorized |
| 70–79 | SATISFACTORY | Some categories verified; significant documented limitations; both authorized |
| Below 70 | UNSATISFACTORY | Insufficient verification; too many undocumented limitations; both authorized |

## 3. Original Category Weights Summary

| Category | Original Weight | Notes |
|----------|----------------|-------|
| A. Database Architecture | 20% | Most heavily weighted; foundational category |
| B. Security Controls | 15% | Critical for tenant isolation + data protection |
| C. Data Integrity | 15% | Ensures correctness of all data operations |
| D. Historical Data Protection | 15% | Unique to Education Platform; audit immutability |
| E. Academic Workflows | 15% | Core business functionality; student + instructor + admin |
| F. Concurrency + Durable Persistence | 10% | Important for data integrity across concurrent operations |
| G. Backup + Recovery | 10% | Safety net; not directly tied to day-to-day operations |

**Total: 100%**

## 4. Original Deduction Guidelines

| Deduction Type | Maximum Deduction | Justification Required |
|--------------|-------------------|------------------------|
| Missing category verification | Up to category weight | Must specify which verification was not performed; both authorized |
| Partially verified category | Up to category weight / 2 | Must specify what was verified + what was not; both authorized |
| Open mandatory defect | Up to 5% of total (5 points) | Must document the defect + its impact + remediation status + both authorized |
| Provider-dependent item | Not counted against score | Explicitly excluded from scoring; both authorized |
| Not applicable item | Not counted against score | Explicitly marked as N/A with supporting evidence; both authorized |

## 5. Material Original Evidence Requirements

The independent auditor must independently verify the following original evidence, or explicitly document its unavailability and impact on comparability:

| Evidence Type | Required For | Impact if Unavailable |
|--------------|--------------|-----------------------|
| Original schema inventory | Category A (20%) | Cannot compute Architecture score without original reference |
| Original audit report | All categories | Cannot compute without original reference |
| Original scoring methodology | All categories | Cannot compute score without methodology; both authorized |
| Original finding identifiers | All categories | Cannot map findings + deductions; both authorized |
| Original evidence artifacts | All categories | Cannot evaluate verification quality; both authorized |

## 5. Missing Methodology or Baseline Evidence

Where the original audit methodology or baseline evidence is unavailable, the independent auditor must:

1. **Disclose the exact limitation**: Document what is missing + where it was originally located (if known)
2. **Produce an evidence-based score**: Score based on currently available verified evidence; both authorized
3. **Disclose any necessary methodology differences**: Clearly explain how the current verification differs from the original methodology; both authorized
4. **Not change the weighting system**: Do not adjust category weights to improve the final score; both authorized
5. **Not equate roadmap progress with score**: 95% roadmap progress (38/40 prompts) ≠ 95/100 database score; both authorized

## 6. Scoring Independence Rules

Prompt 40 must operate by the following independence rules:

1. **Independently inspect the actual repository**: Do not rely on completion claims from previous prompts; both authorized
2. **Independently inspect the original audit**: Verify what the original audit actually assessed + documented; both authorized
3. **Verify the current source state**: Confirm the source state matches the fingerprint + descriptions from previous prompts; both authorized
4. **Independently evaluate material database architecture**: Verify the architecture claims from previous prompts; both authorized
5. **Verify representative mandatory controls**: Test a representative sample of mandatory controls; both authorized
6. **Reproduce appropriate verification in isolated disposable environments**: Both authorized
7. **Challenge unsupported historical completion claims**: Both authorized
8. **Identify new defects where actual evidence supports them**: Both authorized
9. **Distinguish local verification from production verification**: Both authorized; local ≠ production
10. **Apply the original scoring methodology where a valid comparison is possible**: Both authorized
11. **Disclose any necessary methodology differences**: Both authorized
12. **Produce an evidence-based final score**: Both authorized
13. **Report every deduction and its reason**: Both authorized
14. **Separate audit completion, target achievement, local readiness, and production readiness**: Both authorized
15. **Issue an independent closure decision**: Both authorized

**The independent auditor must produce whatever result the actual evidence supports. Do not instruct the auditor to award 98 points automatically, deduct only two points, ignore unresolved findings, ignore provider limitations, inflate the score based on test count, treat 100% roadmap progress as a 100/100 database score, or change evaluation weights merely to reach the target.**

## 7. Scoring Independence — Do Not Do These Things

The independent auditor must NOT:

- Award 98 points automatically
- Deduct only two points
- Ignore unresolved findings
- Ignore provider limitations
- Inflate the score based on test count
- Treat 100% roadmap progress as a 100/100 database score
- Change evaluation weights merely to reach the target

## 8. Closure Decision Separation

The Prompt 40 independent auditor must separate the following decisions:

| Decision | Description |
|----------|-------------|
| Audit completion | Whether the database architecture has been thoroughly verified + documented |
| Target achievement | Whether the score reaches the original project objective of 98/100 (or whatever the evidence supports) |
| Local readiness | Whether the local database verification is complete + all mandatory local controls pass |
| Production readiness | Whether production deployment is authorized (it is not — 0/19 from baseline; separate PROD-DB-01 through PROD-DB-04 required) |

## 9. Original Audit Material Preservation

The following original audit materials are preserved and available to the independent auditor:

- Original audit report (if available)
- Original finding identifiers + severities + descriptions + affected architectures
- Original assessment categories + weights + scoring scale
- Original evidence artifacts + their locations + verification status
- Original deduction guidelines + rationale
- Original methodology description + any known limitations

## 10. Final Audit Preparation

The independent auditor should prepare for Prompt 40 by:

1. Reviewing the original audit methodology + category weights + scoring scale
2. Inspecting the actual repository source state + fingerprint verification
3. Verifying representative mandatory controls across all 7 original categories
4. Distinguishing local verification + production verification + both authorized
5. Documenting any methodology differences from the original audit + both authorized
6. Producing an evidence-based final score + both authorized
7. Reporting every deduction + its reason + both authorized
8. Separating audit completion + target achievement + local readiness + production readiness + both authorized
9. Issuing an independent closure decision + both authorized
10. Not silently repairing defects before scoring them + both authorized
11. Any necessary post-audit remediation must be separately authorized + independently reverified + both authorized

---

**Key Disclosures**:
- Original project objective is 98/100 — not a required final result
- Independent auditor must produce whatever result the actual evidence supports
- Do not instruct auditor to award 98 points automatically, deduct only two points, ignore unresolved findings, ignore provider limitations, inflate based on test count, treat 100% roadmap progress as 100/100 database score, or change evaluation weights to reach the target
- Local verification (Prompt 38) ≠ production verification; both authorized
- Unresolved historical migration fingerprint: PROVENANCE UNRESOLVED unless independently authorized evidence establishes otherwise; both authorized
- Production database readiness: NOT APPROVED (0/19 from baseline; separate PROD-DB-01 through PROD-DB-04 required); both authorized
- All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite; both authorized
- All guarantees from Prompts 21-29 preserved intact; both authorized
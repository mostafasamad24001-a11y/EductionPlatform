---
name: Grade report source contract
description: Keep grade reports aligned with the current Gradebook projection and avoid adding unsupported academic states.
---

Grade Reports V2 must consume the canonical Gradebook released-item summary. The current domain has manual/assessment Grade Items, nullable persisted scores, and item-level draft/released/archived status; it has no category weighting model or separate finalized-grade record. Reports must not infer assignment scoring, pending/missing distinctions, exclusions, exemptions, GPA, rank, or finalization semantics that the Gradebook does not expose.

**Why:** A report-specific interpretation would make the same student's grade differ between the Gradebook and Reports, or imply academic states that have no source of truth.

**How to apply:** For future report or export work, reuse the Gradebook read model and expose only its existing values and states. If the Grade domain later adds authoritative category or final-grade sources, use those sources rather than adding report-owned formulas.

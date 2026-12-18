---
name: Attendance report source contract
description: Keep attendance reports aligned with the existing operational attendance and risk behavior.
---

Attendance Reports V2 is a read-only projection of the existing Phase 8 attendance and risk paths. Do not independently reinterpret session countability, student eligibility, risk dates, or rate formulas in a report-only helper. If those semantics need correction, change the owning attendance path explicitly and add parity coverage rather than silently changing existing behavior through a report.

**Why:** Reports are expected to agree with the operational attendance views; a report-specific eligibility or date rule can make the same student and session produce conflicting totals.

**How to apply:** Trace each report metric back to its owning attendance calculation first. Let report filters narrow the authorized dataset, but do not invent new denominator rules or risk thresholds.

Attendance reports also have explicit resource limits: at most 1,000 eligible students and 100,000 source records per read. Read one record beyond the cap and reject the report with an explicit 413 response; never calculate from a silently truncated result.

**Why:** A partial attendance or risk calculation can look valid while materially misreporting students, so overload must fail clearly rather than return incomplete totals.

**How to apply:** Enforce limits in the source reader before materializing the full result, preserve canonical eligibility and formulas within the limits, and keep the route response explicit when the source exceeds them.

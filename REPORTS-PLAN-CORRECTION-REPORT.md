# REPORTS-PLAN CORRECTION REPORT

> **Date**: 2026-09-15
> **Baseline**: Previous REPORTS-PLAN.md
> **Corrected**: Current REPORTS-PLAN.md (42 sections, final)

---

## CORRECTIONS APPLIED

### 1. FREEZE ATTENDANCE ROSTER ELIGIBILITY

**Evidence**: `attendance.repository.ts:70-76` — CTE `current_enrollment_ids` requires:
- `oe.status = 'active'`
- `ae.status = 'active'` (JOIN to `academic_enrollments`)
- `im.status = 'active'`

**Fix**: Reports query now JOINs `academic_enrollments` and applies all three active-status predicates. No role filter (matches canonical behavior).

**New tests**: #32 (inactive academic enrollment excluded), #33 (inactive membership excluded).

---

### 2. ATTENDANCE SEARCH ADDED TO SQL

**Problem**: SQL had no search predicate despite test #28 testing it.

**Fix**: Added `[AND u.display_name ILIKE :searchPattern ESCAPE '\']` to the aggregate query. Search contract: omitted/empty → no predicate, max 100 chars, case-insensitive, parameterized.

**Frozen in §6** (filter contract) and §4 (exact SQL).

---

### 3. ATTENDANCE ELIGIBILITY TESTS ADDED

**New tests**: #32 (inactive academic enrollment), #33 (inactive membership). These cover the two additional predicates from the canonical Attendance roster that were not previously tested.

---

### 4. GRADE SEARCH STRATEGY FROZEN

**Choice**: A — Backward-compatible Grades repository extension.

`listRosterRows` gains optional `search?: string`. Existing callers pass no argument → default `undefined` → no predicate → identical behavior.

**Modified file**: `grade-roster.repository.ts` (+8 lines).

**New tests**: #44 (search), #45 (search with limit+1 pagination).

---

### 5. GRADE PER-ITEM MAPPING INSPECTED

**Evidence**: `getStudentGradebook` at line 189 uses `percentageOf(points, i.max_points)` for per-item percentage. `computeReleasedStudentSummary` uses the SAME function. No second formula.

---

### 6. GRADE CANONICAL OWNERSHIP TABLE FROZEN

Seven concerns, seven canonical owners. Reports = DTO projection only.

---

### 7. EXISTING GRADES PATH SHARES OWNERS

`computeStudentOverall` delegates to `computeReleasedStudentSummary`. Same helper, same rules.

---

### 8. maxPoints TYPE FROZEN

Schema: `numeric(...).notNull()` with check `>= 0.01`. Type: `string`. Reports DTO: `string`. Consistent.

---

### 9. PER-ITEM PERCENTAGE EDGE CASES FROZEN

`percentageOf(points, maxPoints)`:
- `points = null` → `null`
- `maxPoints` never null (schema), never zero (check `>= 0.01`)
- `percentage > 100` → clamped to 100
- Half-up BigInt bips
- Same function as student view

---

### 10. GRADE PARITY TESTS UPDATED

8 parity tests (#57-64) now verify Reports uses same Grade-domain mapping: released visible, draft/archived excluded, missing entry null, percentage identical, decimal precision identical, overall identical, cross-path parity.

---

### 11. V1/V2 WORDING CORRECTED

"DEFERRED TO V2" / "OUT OF SCOPE FOR V1".

---

### 12. QUERY KEY STRUCTURE FROZEN

Gate-scoped 3-tuple: `[applicationUserId, institutionMembershipId, institutionId]`. Same pattern as Grades/Notifications.

---

### 13. FILTER NORMALIZATION FROZEN

Undefined search → `''`. Undefined limit → default. Offset 0 → 0. Deterministic property ordering.

---

### 14. CACHE BEHAVIOR FROZEN

Read-only. No polling. No mutations. Refetch on focus (default).

---

### 15. OFFERING SELECTOR PAGING FROZEN

`useQuery` per page. Search resets offset. Load more increments offset. No `useInfiniteQuery`.

---

### 16. CACHE-ISOLATION WEB TESTS ADDED

5 tests (#25-29): membershipId, institutionId, attendance filter, grade offering, selector keying.

---

### 17. FINAL FILTER CONTRACTS TABLE

Three endpoints, all parameters frozen with defaults and max values.

---

### 18. FILE INVENTORY RECOMPUTED

New: 13. Modified: 7 (3 Grades + 4 Reports).

---

### 19. TEST COUNTS RECOMPUTED

API: 64. Web: 29.

---

## REQUIRED PROOF

1. **ATTENDANCE ELIGIBILITY**: 3 active statuses (oe, ae, im). No role.
2. **ATTENDANCE SEARCH**: `ILIKE :searchPattern ESCAPE '\'`
3. **ATTENDANCE PARAMS**: subjectOfferingId (REQ), dateFrom?, dateTo?, search? (100), limit (20/100), offset (0)
4. **GRADE SEARCH**: `listRosterRows` optional `search?` — backward compatible
5. **GRADE ROSTER OWNER**: `listRosterRepository.ts`
6. **GRADE OWNERSHIP**: 7 canonical owners listed
7. **maxPoints**: `string` (NOT NULL)
8. **PERCENTAGE**: `percentageOf` — same as student view
9. **GRADES PATH**: `computeStudentOverall` → `computeReleasedStudentSummary`
10. **REPORTS PATH**: `computeReleasedStudentSummary` → DTO mapping
11. **QUERY KEYS**: 3-tuple gate-scoped
12. **NORMALIZATION**: undefined → default, deterministic order
13. **SELECTOR PAGING**: `useQuery` per page
14. **CACHE**: read-only, no polling
15. **FILES**: 13 new, 7 modified
16. **API**: 64
17. **WEB**: 29
18. **0019**: NO
19. **DELTAS**: +0 / +0 / +0 / +0
20. **UNRESOLVED**: NONE
21. **BLOCKERS**: NONE

---

READY FOR REPORTS PLAN REVIEW

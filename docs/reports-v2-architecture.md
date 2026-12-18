# Reports V2 foundation

## Evidence and scope

The repository does not contain a standalone Master Architecture document. This foundation was checked against the current source, the existing reports plan and implementation notes, and the post-reports roadmap audit; it is not presented as an audit of a missing document.

Reports remain read-only consumers of the owning academic domains. They may select, filter, aggregate, and format existing facts; they do not own grade calculations, attendance lifecycle rules, enrollment eligibility, or academic-year selection.

## Versioning and discovery

- Existing `/api/v1/reports/*` routes and response shapes remain available.
- `/api/v2/reports/catalog`, `/offerings`, `/attendance`, `/grades`, `/assignments`, and `/assessments` expose the read-only report families and explicit academic context.
- The V2 catalog is a static, typed registry. It is not a database-backed report builder and contains no SQL or domain formula.
- Registered families are Attendance, Grades, Assignments, and Assessments. Academic Progress and cross-offering aggregation remain deferred; bounded synchronous CSV exports are supported as described below.
- V2 routes use the existing identity, tenant, permission, feature, security-header, and global rate-limit paths.

## Authorization and data scope

`reports.read` is required before discovery or report reads. Tenant identity comes from the authenticated tenant context, never from a report filter. The current permission policy grants broad institutional reads only to members with `academics.manage`; teachers are scoped to current teaching assignments.

Offering discovery applies a teacher's assignment predicate in SQL before stable ordering and pagination. A single-offering read resolves the tenant and assignment scope before report rows are queried. A requested ID is only a selector, not authorization. Platform admins receive no implicit academic tenant access; students retain no direct report permission.

## Context, filters, and limits

V2 derives Academic Year and Term from the selected offering and returns the institution-owned timezone. It does not guess a current year or add a semester hierarchy. Date filters are civil-date values, inclusive at both ends, and remain scoped to one offering; the attendance source is date-based.

V2 limits page size to 100 and offset to 10,000. Sort fields and directions are allow-listed; results use a stable ID tie-breaker. Grade detail reads pass only the selected enrollment page to the canonical gradebook loader and canonical released-grade summary. Responses are typed, metadata-bearing values rather than ORM entities.

Report reads are live and do not persist snapshots. Bounded synchronous CSV export is supported below. XLSX/PDF, queued jobs, background processing, report-row storage, dashboards, charting, and broad localization are outside this foundation.

## Web behavior

The Reports screen uses authorized catalog discovery, retains offering-level report access, and presents academic context. Filters and sorting are draft values applied explicitly, with reset, retry/error, loading, empty, and bounded pagination states. Table headers and controls are labeled; text uses automatic direction and numeric values use left-to-right direction. Query keys include user, membership, institution, persona, report, filters, sorting, and pagination.

## Attendance Reports V2 (Phase 9, Prompt 2)

- Attendance V2 reads the Phase 8 attendance and risk services rather than defining a second attendance formula. The shared countable-session rule remains: scheduled sessions only, inclusive date bounds, capped at `CURRENT_DATE`, excluding `institution_closure` and `academic_break`; `instructional_exception` remains countable.
- Canonical status semantics remain `present`, `absent`, `late`, and `excused`. Missing marks are counted separately and are never converted to absences. Zero-denominator results remain non-evaluable/null as defined by the owning Phase 8 calculation.
- Offering/date/search filters define the complete authorized roster before aggregation. Summary values cover that full filtered roster; stable sorting and pagination apply to detail rows only. Risk is explicitly labeled current and reports only the existing risk state, not thresholds, rules, or alert records.
- Staff access remains tenant-scoped: teachers are limited to assigned offerings; members with `academics.manage` may read institution offerings. Platform administrators do not receive implicit academic access. The student endpoint is a separate self-only audience using `attendance.read`; it does not require the student's absent `reports.read` permission and never returns peer fields.
- Student report offerings follow the existing active offering-enrollment scope. The repository has no effective enrollment dates to reconstruct historical eligibility safely, so former/withdrawn offerings do not receive invented denominator values.
- Dates stay civil-date filters and responses retain the offering's institution timezone. The `CURRENT_DATE` cutoff is intentionally the same as the operational Phase 8 predicate; it is not independently reinterpreted in Reports V2.
- V1 report endpoints and response contracts remain available. This phase adds no exports, snapshots, report storage, dashboards, alerts, or background jobs. No schema migration or report side effect is introduced.

## Grades / Gradebook Reports V2 (Phase 9, Prompt 3)

- There is no standalone Master Architecture document in this repository. Grade-report behavior is audited against the current Gradebook schemas/services and the Reports V2 foundation; this is not represented as an audit of a missing source.
- The V2 `grades` family is a staff/offering report. `reports.read` and the reports feature are required; `academics.manage` permits tenant-wide offering reads, while other staff are limited to current teaching assignments. Platform admins receive no implicit academic scope. The selected offering provides its Academic Year, Term, and timezone context.
- The report loads only the selected enrollment page and calls `computeReleasedStudentSummary`, the same canonical calculation used by both manager Gradebook roster rows and the student's own Gradebook view. It does not calculate grades from source submissions or assessment attempts.
- Canonical grade items have `source_type` `manual` or `assessment` and lifecycle `draft`, `released`, or `archived`. Grade entries store nullable numeric scores at two-decimal precision. The report returns only released items; archived and draft values are not included. The overall is the canonical released-item earned-points/max-points calculation, using only persisted non-null scores.
- Zero is a real score and remains `0`; a missing entry or null score remains null and is excluded from the overall denominator by the canonical Gradebook function. The domain does not distinguish missing, not-submitted, submitted-ungraded, grading-pending, excluded, exempt, or incomplete states, so Reports does not invent those labels.
- The grade domain has no Grade Category/weight configuration, separate finalized-grade record, GPA/rank/pass threshold, or independent aggregate release lifecycle. A released Grade Item is not described as a finalized grade. Assignment is not a Grade Item source type; assessment synchronization persists the selected source attempt on the Grade Entry, while Reports projects that persisted entry without reselecting attempts or rescoring.
- The catalog intentionally marks Grades as details-only with no summary metrics. No class average, distribution, category contribution, pass/fail, or other aggregate is introduced without a canonical source definition. V1 report response contracts are unchanged.
- The web report now displays raw points/max points and the canonical percentage using the same two-decimal formatting as the student Gradebook. It labels the overall as a live calculation over released items, not as a separately finalized grade. Existing self-only `/me/grades` and offering Gradebook views remain the student-facing Grade projection; no duplicate student calculator is added.

## Assignment and Assessment Reports V2 (Phase 9, Prompt 4)

- Both families are staff-only offering reads behind `reports.read` and the reports feature. `academics.manage` permits institution-wide offering access; other staff must still have the selected teaching assignment. Tenant and offering predicates are repeated in the data queries after the authorized academic context is resolved.
- Assignment rows reuse the assignment roster's eligibility: active offering enrollment, academic enrollment, and membership, plus former enrollment records that have an actual submission. Draft assignments are excluded; published and archived assignments are represented. A row with no submission is labeled only as having no submission record, not as missing work, ungraded, or overdue.
- `assignment_submissions` persists a submission row and timestamp but does not persist the lifecycle statuses declared by an older shared response schema. The report returns no submission text or file references and adds no grade state. Late display reuses the assignment response's canonical strict `submittedAt > dueAt` rule; equality is on time, and no due date is not labeled late.
- Assessment rows list every persisted attempt. The report uses only `in_progress` and `submitted`, the two database attempt states, and projects stored score/max-score values. Percentage formatting reuses the owning assessment helper; it does not rescore answers, choose a best/latest attempt, or duplicate the Gradebook's attempt-selection rule.
- Assessment questions, choices, correct answers, response bodies, and student-facing result visibility are not queried. The current schema has no persisted result-release state, so the staff report does not invent one and no student-facing assessment report is added. Existing self-service assignment and assessment views remain in place rather than being duplicated.
- Summary values are explicit row counts: assignment rows/records and assessment/attempt counts by stored attempt status. There is no average, denominator, completion rate, pass/fail threshold, custom progress score, or academic-progress composite. The repository contains no explicit canonical source for such a composite, so Academic Progress is N/A for this phase.
- V1 routes remain unchanged. No migrations, exports, snapshots, background jobs, or report-side effects were added.
- The web screen exposes the two families with offering selection, search, persisted-state filters, stable sorting, bounded pagination, and clear loading/error/empty states. Assignment content and assessment answers are intentionally absent from the UI.

## Export Foundation (Phase 9, Prompt 5)

- The repository has no standalone Master Architecture document, existing report-export pipeline, export audit/history source, or installed XLSX/PDF renderer. The capability decision is therefore CSV-only for source-backed tabular Reports V2 data; XLSX and PDF remain N/A rather than adding unverified rendering dependencies. Academic Progress remains N/A because it has no canonical source.
- Capability matrix:

  | Report key | CSV | XLSX | PDF |
  | --- | --- | --- | --- |
  | Attendance (staff) | Supported | N/A | N/A |
  | Grades (staff) | Supported | N/A | N/A |
  | Assignments (staff) | Supported | N/A | N/A |
  | Assessments (staff) | Supported | N/A | N/A |
  | Attendance (student, self only) | Supported | N/A | N/A |
  | Academic Progress | N/A | N/A | N/A |

- Staff exports resolve through the same report registry and call the existing report services with the same tenant, membership, permission, offering, applied filters, and stable sort. The student route calls the separate self-only attendance service. No export-specific SQL, formulas, audience selector, client-selected columns, or unbounded pagination path was added.
- Exports include all matching rows only when they fit the synchronous bound: at most 1,000 rows, 128 columns, 100,000 cells, 4 KiB per cell, and 5 MiB total. Grade reports use only released Gradebook item rows already returned by the canonical service. If the canonical service reports more rows or any size bound is exceeded, the request returns 413 without a partial file; users can narrow the same report filters.
- CSV is UTF-8 with BOM for Arabic/Excel compatibility, comma-delimited, CRLF-separated, and RFC-style quoted. Text values are formula-safe, numeric cells remain numeric (including genuine negative numbers), null remains blank, and unsafe control characters fail explicitly. English/Arabic headers are selected from a validated locale; instants are displayed in the offering timezone and civil dates are not shifted.
- The file contains the allowlisted detail projection only (no internal row/resource IDs, submitted text/files, assessment questions/answers, or unreleased grade values). Summary metadata is not duplicated into CSV rows; the response carries the static report key, generated time, and validated timezone headers. Filenames are generated from the report key and date, never user input.
- Downloads use the existing authenticated API client and refresh behavior, private/no-store response headers, the existing EXPENSIVE per-principal rate policy, and a temporary browser object URL that is revoked. No blobs are cached or persisted. No cloud storage, queue, Redis, background jobs, export history, retries, retention, or new audit events were introduced; the current source has no export-audit contract to reuse.

## Export hardening and async capability decision (Phase 9, Prompt 6)

- **Decision: `ASYNC_EXPORTS_NOT_SOURCE_BACKED`.** No standalone Master Architecture document exists. The reports plan defers saved/scheduled exports without defining a job lifecycle, and Prompt 5 introduced immediate authenticated downloads only. No source specifies export jobs, history, retention, cancellation, retry, notification, or file-access behavior.
- The notification due-work processor is specific to notification delivery intents and reminder schedules; it is not a generic work queue. The private storage provider serves domain attachments, not report artifacts. Neither is reused for exports.
- Async-only scope is N/A: no ExportJob/ExportFile tables, migrations, queues, schedulers, polling/cancellation endpoints, “My Exports” UI, job notifications, persistent files, retention, or export-specific audit events are added. There are no export temp files or export disk writes.
- Synchronous CSV remains request-time and live. It calls the same authorized report service and applies the same tenant, offering, filters, sort, and audience. The export-only `rejectWhenMore` path stops oversized results before expensive detail/summary work: attendance checks at most the row cap plus one authorized roster entry; own attendance checks the bounded detail query; grades stop before loading grade details; assignments and assessments stop before their full summary aggregation. The existing post-service completeness check remains as a second guard.
- Projected CSV rows are generator-backed, so export code does not build a second full array of output rows. A preflight pass checks each cell and calculates the exact content length before a response stream is returned; a second pass streams rows with bounded stream buffering. Row count, columns, cells, per-cell bytes, and total bytes are checked, and oversize output returns 413 rather than truncating or sending a partial file. Grade columns are bounded before header/row projection using both the registry column cap and the total-cell cap.
- The response pipeline holds the canonical report's bounded page, at most one projected row at a time, and the stream's bounded chunks; it writes no temporary or persistent files. Attendance's canonical summary still reads the complete filtered roster and matching records when within its explicit limits, because those calculations are shared with interactive Reports V2 and must not be reimplemented in the export path. Its date range remains term-scoped and limited to 366 days.
- Renderer-only stress check: a synthetic 1,000-row × 10-column CSV of 4,809,955 bytes streamed with `Content-Length` exactly matching bytes consumed. Sampled RSS was 95,268,864 bytes at baseline and 102,871,040 bytes peak (7,602,176-byte delta). This measures the CSV renderer, not database query memory or the entire application. Disk is N/A/zero export files: the synchronous renderer has no filesystem/storage dependency. The suite also tests a >5 MiB rejection and that a closed consumer stops the row producer before all 10,000 test rows are generated.

## Adversarial hardening and closure (Phase 9, Prompt 7)

- Attendance reports preserve the complete filtered-roster summary and canonical Phase 8 rates/risk semantics, but bound materialized inputs: at most 1,000 eligible students and 100,000 matching source attendance records per read model. Source queries request at most the limit plus one; oversize reads return 413 and never calculate from truncated rows. Staff and self-only reports use the same source-record ceiling, and exports retain their stricter complete-row and CSV byte limits.
- The report source caps are resource-safety limits, not new eligibility or attendance rules. Narrowing the offering, search, or civil-date range remains the supported way to reduce a report; date ranges remain bounded to 366 days.
- Tenant ownership coverage identified three tenant-owned tables without RLS: `holidays`, `questions`, and `question_versions`. Their policies now bind direct ownership to the validated tenant context or, for question versions, resolve ownership through the parent question. Integration checks cover tenant visibility, missing context, cross-tenant inserts/reassignments, and deletes; catalog and restricted-role checks include the added policies and grants.
- Calendar list invalidation uses the shared query-key factory, and academic-context reads forward TanStack Query's `AbortSignal`. This prevents stale tenant/range cache updates and lets superseded reads cancel.
- The test database is provisioned independently from the development database, receives system seed data and the restricted RLS role, and runs the complete database suite without the Replit development-env preload.

## Final source reconciliation and closure (Phase 9, Prompt 8)

- The final inventory remains source-backed: four staff report families (Attendance, Grades, Assignments, Assessments) and one separate student self-only Attendance report. CSV is the only supported export. Academic Progress, XLSX, PDF, cross-offering aggregation, and asynchronous exports remain N/A/deferred because no canonical source or lifecycle supports them.
- The supplied `Education_Platform_explore.csv` contains filesystem inventory columns (`FullName`, `DirectoryName`), not academic report rows or authoritative domain definitions; it was not used to infer product behavior.
- The unused file-metadata result schemas had no repository call sites and were removed after approval. This did not change file attachment behavior or add an upload flow.
- Final regression: 352 test files and 5,608 tests passed across API, database unit/integration, and web suites. Focused repeatability checks also passed twice: report/API security 133 tests per run, database security/RLS 100 per run, and report UI 39 per run. The two all-day calendar projection regression tests passed.
- Fresh installation applied all 47 migrations. A separate isolated upgrade test applied migrations 0046–0047 to a database at 0045, preserved sentinel institution/holiday/question data, and confirmed four RLS policies on each affected tenant table. No schema drift or new migration resulted from the closure audit.
- Local bootstrap passed twice against explicit loopback development and test databases. Local verification passed twice (42 checks per run) on an isolated scratch database; the verifier now honors explicit process environment overrides while still checking the root `.env` and process for hosted/cloud credentials. The scratch database was removed afterward.
- Lint, typecheck, build, database schema check, and whitespace validation passed. The build reports a non-blocking initial JavaScript chunk warning (827.23 KB minified, 228.10 KB gzip); it did not fail the build or a source-backed Phase 9 gate.
- The configured Replit workflow starts on the local demo database, the API health check returns 200, and the unauthenticated `/login` page renders. No sign-in bypass, production database, cloud service, deployment, or Phase 10 work was used.

**Phase 9 status: CLOSED.** No source-backed closure blocker remains.

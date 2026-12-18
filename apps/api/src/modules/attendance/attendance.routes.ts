import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  attendanceRosterResponseSchema, attendanceSessionParamsSchema, listAttendanceRosterQuerySchema,
  listMyAttendanceQuerySchema, myAttendanceResponseSchema, updateAttendanceRequestSchema,
  updateAttendanceResponseSchema,
} from "@education-template/shared";
import type { AttendanceStatus } from "@education-template/shared";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { toJsonSchema, toJsonSchemaForValidation, errorSchemas } from "../../openapi/index.js";
import { getDb } from "../../lib/db/database.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  ForbiddenError,
  NotFoundError,
  RequestValidationError,
} from "../../lib/errors/app-errors.js";
import { resolveAttendanceAccessPolicy } from "./attendance.policy.js";
import { attendanceService } from "./attendance.service.js";
import {
  computeAbsenceRate,
  computeAttendanceRate,
  computeClassSummary,
  computeStudentSummary,
} from "./attendance-intelligence.service.js";
import type { StudentAttendanceSummary } from "./attendance-intelligence.service.js";
import {
  buildOfferingAttendanceSummary,
  countableSessionPredicate,
} from "./attendance-intelligence.read-model.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import {
  attendanceClassAggregateQuerySchema,
  attendanceIntelligenceQuerySchema,
  attendanceStudentSummaryQuerySchema,
  classAttendanceSummarySchema,
  studentAttendanceSummarySchema,
  teacherAttendanceSummarySchema,
} from "./attendance-intelligence-schemas.js";
import {
  attendanceRiskPolicyInputSchema,
  attendanceRiskPolicySchema,
  riskEvaluationSchema,
  riskQuerySchema,
  riskRosterQuerySchema,
  riskRosterResponseSchema,
} from "./attendance-risk-schemas.js";
import {
  evaluateStudentRiskRoster,
  evaluateStudentRisk,
  listOfferingStudents,
  resolveAttendanceRiskPolicy,
  upsertAttendanceRiskPolicy,
} from "./attendance-risk.service.js";
import {
  listAttendanceAlertsQuerySchema,
  listAttendanceAlertsResponseSchema,
} from "./attendance-alert-schemas.js";
import { InvalidAlertCursorError, listAttendanceAlerts } from "./attendance-alert.service.js";
import type { AlertReadScope } from "./attendance-alert.service.js";

const base = [requireIdentity, requireTenant, requireAuthorization] as const;

/** Wraps a data schema as the canonical `{ success: true, data }` 200 body. */
function okResponse<T extends z.ZodTypeAny>(data: T) {
  return toJsonSchema(z.object({ success: z.literal(true), data }));
}

const READ_ERRORS = {
  400: errorSchemas.ApiError,
  401: errorSchemas.ApiError,
  403: errorSchemas.ApiError,
  404: errorSchemas.ApiError,
  429: errorSchemas.RateLimitedError,
} as const;

type ActorRole = "student" | "teacher" | "admin" | "platform_admin";
const KNOWN_ROLES: ReadonlySet<string> = new Set<ActorRole>([
  "student", "teacher", "admin", "platform_admin",
]);

/**
 * Resolves the caller's tenant role from the authorization context.
 * Unknown/absent roles resolve to `null` and are denied at every call site —
 * defaulting an unknown caller to "teacher" (the previous behaviour) would
 * be an authorization hole.
 */
function resolveActorRole(roles: readonly string[] | undefined): ActorRole | null {
  for (const role of roles ?? []) {
    if (KNOWN_ROLES.has(role)) return role as ActorRole;
  }
  return null;
}

/** Teacher scope check: the caller must hold a teaching assignment for the offering. */
async function teacherCoversOffering(
  db: DbExecutor,
  institutionId: string,
  teacherMembershipId: string,
  offeringId: string,
): Promise<boolean> {
  const rows = await db.execute<{ ok: number }>(sql`
    SELECT 1 AS ok
    FROM teaching_assignments ta
    WHERE ta.institution_id = ${institutionId}
      AND ta.institution_membership_id = ${teacherMembershipId}
      AND ta.subject_offering_id = ${offeringId}
    LIMIT 1
  `);
  return rows.length > 0;
}

/** Teacher scope check: the caller must teach an offering the student is enrolled in. */
async function teacherCoversStudent(
  db: DbExecutor,
  institutionId: string,
  teacherMembershipId: string,
  studentMembershipId: string,
): Promise<boolean> {
  const rows = await db.execute<{ ok: number }>(sql`
    SELECT 1 AS ok
    FROM teaching_assignments ta
    JOIN offering_enrollments oe
      ON oe.subject_offering_id = ta.subject_offering_id
     AND oe.institution_membership_id = ${studentMembershipId}
     AND oe.status = 'active'
    WHERE ta.institution_id = ${institutionId}
      AND ta.institution_membership_id = ${teacherMembershipId}
    LIMIT 1
  `);
  return rows.length > 0;
}

/** Resolves the source-backed date range of an academic year (+ optional term) by name. */
async function resolveAcademicYearRange(
  db: DbExecutor,
  institutionId: string,
  academicYearName: string,
  termName: string | undefined,
): Promise<{ from: string; to: string; academicYearId: string; termLabel: string | null } | null> {
  const yearRows = await db.execute<{ id: string; start_date: string; end_date: string }>(sql`
    SELECT id, start_date, end_date
    FROM academic_years
    WHERE institution_id = ${institutionId}
      AND name = ${academicYearName}
      AND status = 'active'
    ORDER BY start_date DESC
    LIMIT 1
  `);
  const year = yearRows[0];
  if (!year) return null;

  if (!termName) {
    return {
      from: String(year.start_date).slice(0, 10),
      to: String(year.end_date).slice(0, 10),
      academicYearId: year.id,
      termLabel: null,
    };
  }

  const termRows = await db.execute<{ start_date: string; end_date: string }>(sql`
    SELECT start_date, end_date
    FROM academic_terms
    WHERE institution_id = ${institutionId}
      AND academic_year_id = ${year.id}
      AND name = ${termName}
      AND status = 'active'
    LIMIT 1
  `);
  const term = termRows[0];
  if (!term) return null;
  return {
    from: String(term.start_date).slice(0, 10),
    to: String(term.end_date).slice(0, 10),
    academicYearId: year.id,
    termLabel: termName,
  };
}

export async function attendanceRoutes(app: FastifyInstance): Promise<void> {
  // =========================================================================
  // Attendance V1 (unchanged behaviour, unchanged permissions)
  // =========================================================================

  app.get("/api/v1/scheduled-sessions/:sessionId/attendance", {
    preHandler: [...base, requirePermission("attendance.record")],
  }, async (request, reply) => {
    const { sessionId } = attendanceSessionParamsSchema.parse(request.params);
    const query = listAttendanceRosterQuerySchema.parse(request.query);
    const policy = resolveAttendanceAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const response = await attendanceService.roster(request.tenant.institution.id, sessionId, policy, query);
    attendanceRosterResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.patch("/api/v1/scheduled-sessions/:sessionId/attendance", {
    preHandler: [...base, requirePermission("attendance.record")],
  }, async (request, reply) => {
    const { sessionId } = attendanceSessionParamsSchema.parse(request.params);
    const input = updateAttendanceRequestSchema.parse(request.body);
    const policy = resolveAttendanceAccessPolicy(request.tenant.membership.id, request.authorization.permissions);
    const actor: ActorContext = {
      institutionId: request.tenant.institution.id,
      actorMembershipId: request.tenant.membership.id,
      actorDisplayName: request.auth?.user?.displayName ?? null,
      actorRoles: request.authorization.roles,
    };
    const response = await attendanceService.update(request.tenant.institution.id, sessionId, policy, input, actor);
    updateAttendanceResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  app.get("/api/v1/me/attendance", {
    preHandler: [...base, requirePermission("attendance.read")],
  }, async (request, reply) => {
    const query = listMyAttendanceQuerySchema.parse(request.query);
    const response = await attendanceService.ownHistory(request.tenant.institution.id,
      request.tenant.membership.id, query);
    myAttendanceResponseSchema.parse(response);
    return reply.status(200).send({ success: true, data: response });
  });

  // =========================================================================
  // Phase 8 Prompt 1 (repaired): Attendance Intelligence Foundation
  // Metrics ONLY — no risk labels, no thresholds, no alerts (absolute rule).
  // =========================================================================

  // Teacher attendance summary for an offering (real countable sessions,
  // session-date scoping, weighted class rates).
  app.get("/api/v1/attendance/teacher/summary", {
    preHandler: [...base, requirePermission("attendance.read")],
    schema: {
      tags: ["attendance"],
      summary: "Teacher attendance summary for an offering",
      description: "Offering-scoped metrics only. Risk labels are served by GET /api/v1/attendance/risk-roster.",
      querystring: toJsonSchemaForValidation(attendanceIntelligenceQuerySchema),
      response: { 200: okResponse(teacherAttendanceSummarySchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const query = attendanceIntelligenceQuerySchema.parse(request.query);
    const role = resolveActorRole(request.authorization.roles);
    if (!role || role === "platform_admin" || role === "student") {
      throw new ForbiddenError("Offering summary requires teacher or admin role", "PERMISSION_DENIED");
    }
    const db = getDb();
    const institutionId = request.tenant.institution.id;
    if (role === "teacher" && !(await teacherCoversOffering(db, institutionId, request.tenant.membership.id, query.offeringId))) {
      throw new ForbiddenError("Teacher is not assigned to this offering", "PERMISSION_DENIED");
    }

    const range = { from: query.dateFrom, to: query.dateTo };
    const students = await listOfferingStudents(db, institutionId, query.offeringId);
    const offeringSummary = await buildOfferingAttendanceSummary(
      db,
      institutionId,
      query.offeringId,
      range,
      "custom_range",
      query.absenceIncludesLate,
      students,
    );
    const { summaries, allRecords, totalStudentSessions } = offeringSummary;
    const countableSessions = offeringSummary.countableOfferingSessionCount;

    const statusCounts = { present: 0, absent: 0, late: 0, excused: 0, missing: 0 };
    for (const record of allRecords) {
      if (record.status === "present") statusCounts.present++;
      else if (record.status === "absent") statusCounts.absent++;
      else if (record.status === "late") statusCounts.late++;
      else if (record.status === "excused") statusCounts.excused++;
    }
    statusCounts.missing = summaries.reduce((sum, summary) => sum + summary.missingCount, 0);

    const calculationState = countableSessions === 0 || totalStudentSessions === 0
      ? "NO_COUNTABLE_SESSIONS"
      : allRecords.length === 0
        ? "INCOMPLETE_DATA"
        : "VALID";

    const data = teacherAttendanceSummarySchema.parse({
      offeringId: query.offeringId,
      dateRange: range,
      countableSessions,
      studentCount: summaries.length,
      statusCounts,
      // Weighted: record credits over TOTAL student-sessions (never an
      // average of per-student percentages).
      attendanceRate: computeAttendanceRate(allRecords, totalStudentSessions),
      absenceRate: computeAbsenceRate(allRecords, totalStudentSessions, query.absenceIncludesLate),
      calculationState,
    });
    return reply.status(200).send({ success: true, data });
  });

  // Student own attendance summary — target identity is server-derived and
  // always scoped to one student (never the whole institution roster).
  app.get("/api/v1/attendance/student/summary", {
    preHandler: [...base, requirePermission("attendance.read")],
    schema: {
      tags: ["attendance"],
      summary: "Single-student attendance summary",
      description: "Metrics only. Students read their own summary; teachers read students they teach; admins read any.",
      querystring: toJsonSchemaForValidation(attendanceStudentSummaryQuerySchema),
      response: { 200: okResponse(studentAttendanceSummarySchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const query = attendanceStudentSummaryQuerySchema.parse(request.query);
    const role = resolveActorRole(request.authorization.roles);
    if (!role || role === "platform_admin") {
      throw new ForbiddenError("Attendance summary requires a tenant role", "PERMISSION_DENIED");
    }
    const institutionId = request.tenant.institution.id;
    const callerMembershipId = request.tenant.membership.id;
    const db = getDb();

    let targetStudentId: string;
    if (role === "student") {
      if (query.studentId && query.studentId !== callerMembershipId) {
        throw new ForbiddenError("Students may only read their own summary", "PERMISSION_DENIED");
      }
      targetStudentId = callerMembershipId;
    } else {
      if (!query.studentId) {
        throw new RequestValidationError([
          { path: "studentId", message: "studentId is required for this role" },
        ]);
      }
      targetStudentId = query.studentId;
      if (role === "teacher" && !(await teacherCoversStudent(db, institutionId, callerMembershipId, targetStudentId))) {
        throw new ForbiddenError("Teacher does not teach this student", "PERMISSION_DENIED");
      }
    }

    const range = { from: query.dateFrom, to: query.dateTo };

    const countRows = await db.execute<{ countableSessions: number }>(sql`
      SELECT count(*)::int AS "countableSessions"
      FROM scheduled_sessions ss
      JOIN offering_enrollments oe
        ON oe.institution_id = ss.institution_id
       AND oe.subject_offering_id = ss.subject_offering_id
       AND oe.institution_membership_id = ${targetStudentId}
       AND oe.status = 'active'
      WHERE ss.institution_id = ${institutionId}
      ${countableSessionPredicate(institutionId, range.from, range.to)}
    `);
    const countableSessions = countRows[0]?.countableSessions ?? 0;

    const recordRows = countableSessions > 0
      ? await db.execute<{ status: AttendanceStatus }>(sql`
          SELECT ar.status
          FROM attendance_records ar
          JOIN scheduled_sessions ss
            ON ss.institution_id = ar.institution_id
           AND ss.id = ar.scheduled_session_id
          JOIN offering_enrollments oe
            ON oe.institution_id = ar.institution_id
           AND oe.id = ar.offering_enrollment_id
          WHERE ar.institution_id = ${institutionId}
            AND oe.institution_membership_id = ${targetStudentId}
            AND oe.status = 'active'
            ${countableSessionPredicate(institutionId, range.from, range.to)}
        `)
      : [];

    const summary = computeStudentSummary(
      targetStudentId,
      recordRows.map((row) => ({ status: row.status })),
      countableSessions,
      range,
      query.absenceIncludesLate,
    );

    const data = studentAttendanceSummarySchema.parse({
      ...summary,
      scope: "custom_range",
    });
    return reply.status(200).send({ success: true, data });
  });

  // Class aggregate summary — academicYear/term are source NAMES, resolved
  // server-side to date ranges (no client-supplied totals or rates).
  app.get("/api/v1/attendance/class/aggregate", {
    preHandler: [...base, requirePermission("attendance.read")],
    schema: {
      tags: ["attendance"],
      summary: "Class aggregate attendance summary (weighted formula)",
      querystring: toJsonSchemaForValidation(attendanceClassAggregateQuerySchema),
      response: { 200: okResponse(classAttendanceSummarySchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const query = attendanceClassAggregateQuerySchema.parse(request.query);
    const role = resolveActorRole(request.authorization.roles);
    if (!role || role === "platform_admin" || role === "student") {
      throw new ForbiddenError("Class aggregate requires teacher or admin role", "PERMISSION_DENIED");
    }
    const institutionId = request.tenant.institution.id;
    const db = getDb();
    if (role === "teacher" && !(await teacherCoversOffering(db, institutionId, request.tenant.membership.id, query.offeringId))) {
      throw new ForbiddenError("Teacher is not assigned to this offering", "PERMISSION_DENIED");
    }

    const resolved = await resolveAcademicYearRange(db, institutionId, query.academicYear, query.term);
    if (!resolved) {
      throw new NotFoundError(
        "Academic year (or term) not found for this institution",
        "NOT_FOUND",
      );
    }
    const range = { from: resolved.from, to: resolved.to };
    const scope: StudentAttendanceSummary["scope"] = resolved.termLabel ? "term" : "academic_year";

    const students = await listOfferingStudents(db, institutionId, query.offeringId);
    const { summaries } = await buildOfferingAttendanceSummary(
      db, institutionId, query.offeringId, range, scope, false, students,
    );

    const data = classAttendanceSummarySchema.parse(
      computeClassSummary(query.offeringId, query.academicYear, resolved.termLabel, summaries),
    );
    return reply.status(200).send({ success: true, data });
  });

  // =========================================================================
  // Phase 8 Prompt 2: Attendance Risk / Threshold Engine V2
  // =========================================================================

  // Institution attendance risk policy (configuration — never a default).
  app.get("/api/v1/attendance/risk-policy", {
    preHandler: [...base, requirePermission("institutions.manage")],
    schema: {
      tags: ["attendance"],
      summary: "Read the institution attendance risk policy",
      description: "Returns null when no policy row exists — risk is not_evaluable until the institution configures thresholds.",
      response: { 200: okResponse(attendanceRiskPolicySchema.nullable()), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const policy = await resolveAttendanceRiskPolicy(getDb(), request.tenant.institution.id);
    return reply.status(200).send({ success: true, data: policy });
  });

  app.put("/api/v1/attendance/risk-policy", {
    preHandler: [...base, requirePermission("institutions.manage")],
    schema: {
      tags: ["attendance"],
      summary: "Create or replace the institution attendance risk policy",
      description: "Thresholds are configured by the institution — this API never applies default values. null = dimension unconfigured.",
      body: toJsonSchemaForValidation(attendanceRiskPolicyInputSchema),
      response: { 200: okResponse(attendanceRiskPolicySchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const input = attendanceRiskPolicyInputSchema.parse(request.body);
    const policy = await upsertAttendanceRiskPolicy(
      getDb(),
      request.tenant.institution.id,
      input,
      request.tenant.membership.id,
    );
    const data = attendanceRiskPolicySchema.parse(policy);
    return reply.status(200).send({ success: true, data });
  });

  // Canonical risk evaluation — READ ONLY: computes and returns an
  // evaluation without ever persisting an alert (GET never mutates).
  app.get("/api/v1/attendance/risk", {
    preHandler: [...base, requirePermission("attendance.read")],
    schema: {
      tags: ["attendance"],
      summary: "Evaluate current attendance risk for one student",
      description: "Pure read: no alert is created or resolved here. Alerts are written only by attendance mutations.",
      querystring: toJsonSchemaForValidation(riskQuerySchema),
      response: { 200: okResponse(riskEvaluationSchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const query = riskQuerySchema.parse(request.query);
    const role = resolveActorRole(request.authorization.roles);
    if (!role || role === "platform_admin") {
      throw new ForbiddenError("Risk evaluation requires a tenant role", "PERMISSION_DENIED");
    }
    const institutionId = request.tenant.institution.id;
    const callerMembershipId = request.tenant.membership.id;
    const db = getDb();

    let targetStudentId: string;
    if (role === "student") {
      if (query.studentId && query.studentId !== callerMembershipId) {
        throw new ForbiddenError("Students may only read their own risk", "PERMISSION_DENIED");
      }
      targetStudentId = callerMembershipId;
    } else {
      if (!query.studentId) {
        throw new RequestValidationError([
          { path: "studentId", message: "studentId is required for this role" },
        ]);
      }
      targetStudentId = query.studentId;
      if (role === "teacher" && !(await teacherCoversStudent(db, institutionId, callerMembershipId, targetStudentId))) {
        throw new ForbiddenError("Teacher does not teach this student", "PERMISSION_DENIED");
      }
    }

    const evaluation = await evaluateStudentRisk(db, institutionId, targetStudentId);
    const data = riskEvaluationSchema.parse(evaluation);
    return reply.status(200).send({ success: true, data });
  });

  // Teacher at-risk roster: one evaluation per enrolled student, computed
  // on read — no persistence, no alerts, no cache rows.
  app.get("/api/v1/attendance/risk-roster", {
    preHandler: [...base, requirePermission("attendance.read")],
    schema: {
      tags: ["attendance"],
      summary: "Risk evaluation roster for an offering",
      description: "Read-only evaluations for every active student in the offering.",
      querystring: toJsonSchemaForValidation(riskRosterQuerySchema),
      response: { 200: okResponse(riskRosterResponseSchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const query = riskRosterQuerySchema.parse(request.query);
    const role = resolveActorRole(request.authorization.roles);
    if (!role || role === "platform_admin" || role === "student") {
      throw new ForbiddenError("Risk roster requires teacher or admin role", "PERMISSION_DENIED");
    }
    const institutionId = request.tenant.institution.id;
    const db = getDb();
    if (role === "teacher" && !(await teacherCoversOffering(db, institutionId, request.tenant.membership.id, query.offeringId))) {
      throw new ForbiddenError("Teacher is not assigned to this offering", "PERMISSION_DENIED");
    }

    const evaluatedAt = new Date();
    const students = await listOfferingStudents(db, institutionId, query.offeringId);
    const riskByStudent = await evaluateStudentRiskRoster(
      db,
      institutionId,
      students.map((student) => student.studentMembershipId),
      evaluatedAt,
    );
    const items = students.map((student) => ({
      studentMembershipId: student.studentMembershipId,
      displayName: student.displayName,
      risk: riskByStudent.get(student.studentMembershipId),
    }));

    const data = riskRosterResponseSchema.parse({
      offeringId: query.offeringId,
      items,
      evaluatedAt: evaluatedAt.toISOString(),
    });
    return reply.status(200).send({ success: true, data });
  });

  // =========================================================================
  // Phase 8 Prompt 3: Attendance Alert Lifecycle V2 (read side only)
  //
  // Creation/resolution happens exclusively inside the attendance mutation
  // transaction (attendance.service.ts -> attendance-alert.service.ts).
  // This endpoint is a pure SELECT — repeated calls create zero alerts.
  // =========================================================================
  app.get("/api/v1/attendance/alerts", {
    preHandler: [...base, requirePermission("attendance.read")],
    schema: {
      tags: ["attendance"],
      summary: "List attendance alerts (RBAC-scoped, keyset paginated)",
      description: "Students see their own alerts, teachers see students they teach, admins see the institution. Read-only.",
      querystring: toJsonSchemaForValidation(listAttendanceAlertsQuerySchema),
      response: { 200: okResponse(listAttendanceAlertsResponseSchema), ...READ_ERRORS },
    },
  }, async (request, reply) => {
    const query = listAttendanceAlertsQuerySchema.parse(request.query);
    const role = resolveActorRole(request.authorization.roles);
    if (!role || role === "platform_admin") {
      throw new ForbiddenError("Alert listing requires a tenant role", "PERMISSION_DENIED");
    }
    const institutionId = request.tenant.institution.id;
    const callerMembershipId = request.tenant.membership.id;

    let scope: AlertReadScope;
    if (role === "student") {
      if (query.studentId && query.studentId !== callerMembershipId) {
        throw new ForbiddenError("Students may only read their own alerts", "PERMISSION_DENIED");
      }
      scope = { kind: "student", studentMembershipId: callerMembershipId };
    } else if (role === "teacher") {
      scope = { kind: "teacher", teacherMembershipId: callerMembershipId };
    } else {
      scope = { kind: "institution" };
    }

    try {
      const result = await listAttendanceAlerts(getDb(), institutionId, query, scope);
      const data = listAttendanceAlertsResponseSchema.parse(result);
      return reply.status(200).send({ success: true, data });
    } catch (error) {
      if (error instanceof InvalidAlertCursorError) {
        throw new RequestValidationError([
          { path: "cursor", message: "Invalid alert pagination cursor" },
        ]);
      }
      throw error;
    }
  });
}

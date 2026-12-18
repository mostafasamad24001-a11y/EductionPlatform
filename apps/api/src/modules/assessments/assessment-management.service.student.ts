import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import {
  assessments,
  assessment_attempts,
  offering_enrollments,
  academic_enrollments,
  institution_memberships,
  subject_offerings,
  subjects,
  academic_cohorts,
  academic_terms,
  academic_years,
} from "@education-template/database/schema";
import { AssessmentNotFoundError } from "./assessment-errors.js";
import { managerAssessmentAvailability } from "./assessment-time.js";
import { attemptRepository } from "./assessment-attempt.repository.js";
import { toOfferingSummary, toSubmittedAttemptSummary } from "./assessment-response.js";
import {
  findOfferingSummary,
  getAssessmentRow,
} from "./assessment.repository.js";

function currentStudentEnrollment(
  institutionId: string,
  callerMembershipId: string,
  offeringId: SQL,
) {
  return sql`EXISTS (
    SELECT 1
    FROM ${offering_enrollments} oe
    INNER JOIN ${academic_enrollments} ae
      ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
    INNER JOIN ${institution_memberships} im
      ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
    INNER JOIN ${subject_offerings} so
      ON so.institution_id = oe.institution_id AND so.id = oe.subject_offering_id
    INNER JOIN ${subjects} subj
      ON subj.institution_id = so.institution_id AND subj.id = so.subject_id
    INNER JOIN ${academic_cohorts} coh
      ON coh.institution_id = so.institution_id AND coh.id = so.academic_cohort_id
    INNER JOIN ${academic_terms} term
      ON term.institution_id = so.institution_id AND term.id = so.academic_term_id
    INNER JOIN ${academic_years} yr
      ON yr.institution_id = term.institution_id AND yr.id = term.academic_year_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${offeringId}
      AND oe.institution_membership_id = ${callerMembershipId}
      AND oe.status = 'active'
      AND ae.status = 'active'
      AND im.status = 'active'
      AND so.status = 'active'
      AND subj.status = 'active'
      AND coh.status = 'active'
      AND term.status = 'active'
      AND yr.status = 'active'
  )`;
}

function ownAssessmentAttempt(
  institutionId: string,
  callerMembershipId: string,
  assessmentId: SQL,
) {
  return sql`EXISTS (
    SELECT 1
    FROM ${assessment_attempts} aa
    INNER JOIN ${offering_enrollments} oe
      ON oe.institution_id = aa.institution_id
     AND oe.subject_offering_id = aa.subject_offering_id
     AND oe.id = aa.offering_enrollment_id
    WHERE aa.institution_id = ${institutionId}
      AND aa.assessment_id = ${assessmentId}
      AND oe.institution_membership_id = ${callerMembershipId}
  )`;
}

export const studentHandlers = {
  async listStudentAssessments(
    institutionId: string,
    callerMembershipId: string,
    query: { subjectOfferingId?: string; status?: string; limit: number; offset: number },
  ) {
    const db = getDb();
    const status = query.status ?? "published";
    const conditions = [
      eq(assessments.institution_id, institutionId),
      eq(assessments.status, status as "published" | "archived"),
      status === "published"
        ? currentStudentEnrollment(institutionId, callerMembershipId, sql`${assessments.subject_offering_id}`)
        : ownAssessmentAttempt(institutionId, callerMembershipId, sql`${assessments.id}`),
    ];
    if (query.subjectOfferingId) {
      conditions.push(eq(assessments.subject_offering_id, query.subjectOfferingId));
    }
    const rows = await db
      .select({
        id: assessments.id,
        subject_offering_id: assessments.subject_offering_id,
        title: assessments.title,
        status: assessments.status,
        opens_at: assessments.opens_at,
        due_at: assessments.due_at,
        closes_at: assessments.closes_at,
        time_limit_minutes: assessments.time_limit_minutes,
        max_attempts: assessments.max_attempts,
        created_at: assessments.created_at,
        updated_at: assessments.updated_at,
        attempts_used: sql<number>`(
          SELECT count(*)::int
          FROM ${assessment_attempts} aa
          INNER JOIN ${offering_enrollments} oe
            ON oe.institution_id = aa.institution_id
           AND oe.subject_offering_id = aa.subject_offering_id
           AND oe.id = aa.offering_enrollment_id
          WHERE aa.institution_id = ${institutionId}
            AND aa.assessment_id = ${sql.raw('"assessments"."id"')}
            AND oe.institution_membership_id = ${callerMembershipId}
        )`.as("attempts_used"),
        has_in_progress_attempt: sql<boolean>`EXISTS (
          SELECT 1
          FROM ${assessment_attempts} aa
          INNER JOIN ${offering_enrollments} oe
            ON oe.institution_id = aa.institution_id
           AND oe.subject_offering_id = aa.subject_offering_id
           AND oe.id = aa.offering_enrollment_id
          WHERE aa.institution_id = ${institutionId}
            AND aa.assessment_id = ${sql.raw('"assessments"."id"')}
            AND oe.institution_membership_id = ${callerMembershipId}
            AND aa.status = 'in_progress'
        )`.as("has_in_progress_attempt"),
      })
      .from(assessments)
      .where(and(...conditions))
      .orderBy(assessments.created_at)
      .limit(query.limit + 1)
      .offset(query.offset);
    const hasMore = rows.length > query.limit;
    const trimmed = hasMore ? rows.slice(0, query.limit) : rows;
    const offeringIds = [...new Set(trimmed.map((r) => r.subject_offering_id))];
    const offerings = offeringIds.length
      ? await db
          .select()
          .from(subject_offerings)
          .where(and(eq(subject_offerings.institution_id, institutionId), inArray(subject_offerings.id, offeringIds)))
      : [];
    const subjectIds = [...new Set(offerings.map((o) => o.subject_id))];
    const cohortIds = [...new Set(offerings.map((o) => o.academic_cohort_id))];
    const termIds = [...new Set(offerings.map((o) => o.academic_term_id))];
    const [subjectsList, cohortsList, termsList] = await Promise.all([
      subjectIds.length
        ? db.select().from(subjects).where(and(eq(subjects.institution_id, institutionId), inArray(subjects.id, subjectIds)))
        : Promise.resolve([]),
      cohortIds.length
        ? db.select().from(academic_cohorts).where(and(eq(academic_cohorts.institution_id, institutionId), inArray(academic_cohorts.id, cohortIds)))
        : Promise.resolve([]),
      termIds.length
        ? db.select().from(academic_terms).where(and(eq(academic_terms.institution_id, institutionId), inArray(academic_terms.id, termIds)))
        : Promise.resolve([]),
    ]);
    const yearIds = [...new Set(termsList.map((t) => t.academic_year_id))];
    const yearsList = yearIds.length
      ? await db.select().from(academic_years).where(and(eq(academic_years.institution_id, institutionId), inArray(academic_years.id, yearIds)))
      : [];
    const subjectMap = new Map(subjectsList.map((s) => [s.id, s]));
    const cohortMap = new Map(cohortsList.map((c) => [c.id, c]));
    const termMap = new Map(termsList.map((t) => [t.id, t]));
    const yearMap = new Map(yearsList.map((y) => [y.id, y]));
    const offeringMap = new Map(offerings.map((o) => [o.id, o]));
    const now = new Date();
    return {
      assessments: trimmed.map((row) => {
        const offering = offeringMap.get(row.subject_offering_id)!;
        const subject = subjectMap.get(offering.subject_id)!;
        const cohort = cohortMap.get(offering.academic_cohort_id)!;
        const term = termMap.get(offering.academic_term_id)!;
        const year = yearMap.get(term.academic_year_id)!;
        const availability = managerAssessmentAvailability(row.status, row.opens_at, row.closes_at, now);
        return {
          id: row.id,
          subjectOffering: {
            id: offering.id,
            subject: { id: subject.id, name: subject.name, code: subject.code },
            cohort: { id: cohort.id, name: cohort.name },
            term: { id: term.id, name: term.name },
            academicYear: { id: year.id, name: year.name },
          },
          title: row.title,
          status: row.status,
          availability,
          opensAt: row.opens_at?.toISOString?.() ?? null,
          dueAt: row.due_at?.toISOString?.() ?? null,
          closesAt: row.closes_at?.toISOString?.() ?? null,
          timeLimitMinutes: row.time_limit_minutes,
          maxAttempts: row.max_attempts,
          attemptsUsed: Number(row.attempts_used ?? 0),
          attemptsRemaining: Math.max(0, row.max_attempts - Number(row.attempts_used ?? 0)),
          canStart:
            row.status === "published" &&
            availability === "open" &&
            !row.has_in_progress_attempt &&
            Number(row.attempts_used ?? 0) < row.max_attempts,
          hasInProgressAttempt: Boolean(row.has_in_progress_attempt),
          createdAt: row.created_at.toISOString(),
          updatedAt: row.updated_at.toISOString(),
        };
      }),
      institutionTimezone: "UTC",
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  },

  async getStudentDetail(
    institutionId: string,
    callerMembershipId: string,
    assessmentId: string,
  ) {
    const db = getDb();
    const row = await getAssessmentRow(db, institutionId, assessmentId, { callerMembershipId, broad: true });
    if (!row) throw new AssessmentNotFoundError();
    if (row.status === "draft") throw new AssessmentNotFoundError();

    if (row.status === "published") {
      const eligibility = await db.execute<{ eligible: boolean }>(sql`
        SELECT ${currentStudentEnrollment(
          institutionId,
          callerMembershipId,
          sql`${row.subject_offering_id}`,
        )} AS eligible
      `);
      if (!eligibility[0]?.eligible) throw new AssessmentNotFoundError();
    }

    const ownAttempts = await attemptRepository.listForStudentAssessment(
      db,
      institutionId,
      assessmentId,
      callerMembershipId,
    );
    if (row.status === "archived" && ownAttempts.length === 0) {
      throw new AssessmentNotFoundError();
    }

    const offeringRow = await findOfferingSummary(db, institutionId, row.subject_offering_id);
    if (!offeringRow) throw new AssessmentNotFoundError();
    const offering = toOfferingSummary(offeringRow);
    const now = new Date();
    const attemptsUsed = ownAttempts.length;
    const inProgressAttempt = ownAttempts.find((attempt) => attempt.status === "in_progress");
    const ownSubmittedAttempts = ownAttempts
      .filter((attempt) => attempt.status === "submitted")
      .map(toSubmittedAttemptSummary);

    if (row.status === "archived") {
      const availability = "archived" as const;
      return {
        assessment: {
          id: row.id,
          subjectOffering: offering,
          title: row.title,
          instructions: row.instructions,
          status: row.status,
          availability,
          opensAt: row.opens_at?.toISOString?.() ?? null,
          dueAt: row.due_at?.toISOString?.() ?? null,
          closesAt: row.closes_at?.toISOString?.() ?? null,
          timeLimitMinutes: row.time_limit_minutes,
          maxAttempts: row.max_attempts,
          attemptsUsed,
          attemptsRemaining: Math.max(0, row.max_attempts - attemptsUsed),
          canStart: false,
          ownInProgressAttemptId: inProgressAttempt?.id ?? null,
          createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at as string).toISOString(),
          updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at as string).toISOString(),
        },
        ownSubmittedAttempts,
        institutionTimezone: "UTC",
      };
    }

    const availability = managerAssessmentAvailability(row.status, row.opens_at, row.closes_at, now);
    return {
      assessment: {
        id: row.id,
        subjectOffering: offering,
        title: row.title,
        instructions: row.instructions,
        status: row.status,
        availability,
        opensAt: row.opens_at?.toISOString?.() ?? null,
        dueAt: row.due_at?.toISOString?.() ?? null,
        closesAt: row.closes_at?.toISOString?.() ?? null,
        timeLimitMinutes: row.time_limit_minutes,
        maxAttempts: row.max_attempts,
        attemptsUsed,
        attemptsRemaining: Math.max(0, row.max_attempts - attemptsUsed),
        canStart:
          availability === "open" &&
          !inProgressAttempt &&
          attemptsUsed < row.max_attempts,
        ownInProgressAttemptId: inProgressAttempt?.id ?? null,
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at as string).toISOString(),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at as string).toISOString(),
      },
      ownSubmittedAttempts,
      institutionTimezone: "UTC",
    };
  },
};
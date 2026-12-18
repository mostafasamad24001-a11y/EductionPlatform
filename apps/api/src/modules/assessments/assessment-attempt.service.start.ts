import { and, eq, sql } from "drizzle-orm";
import { randomInt as cryptoRandomInt } from "node:crypto";
import { getDb } from "../../lib/db/database.js";
import {
  assessment_attempts,
  offering_enrollments,
  academic_enrollments,
  institution_memberships,
} from "@education-template/database/schema";
import type { StudentInProgressAttemptResponse } from "@education-template/shared";
import {
  AssessmentAttemptInProgressError,
  AssessmentClosedError,
  AssessmentMaxAttemptsReachedError,
  AssessmentNotEligibleError,
  AssessmentNotFoundError,
  AssessmentNotOpenError,
} from "./assessment-errors.js";
import { lockAssessmentForShare } from "./assessment.repository.js";
import { choiceRepository, questionRepository } from "./assessment-question.repository.js";
import type { AttemptRowFull } from "./assessment-attempt.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assessmentAttemptMetadata } from "../audit-logs/audit-log.metadata.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";

function secureShuffle<T>(input: T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const r = randomInt(0, i + 1);
    [arr[i], arr[r]] = [arr[r]!, arr[i]!];
  }
  return arr;
}

function randomInt(min: number, max: number): number {
  return cryptoRandomInt(min, max);
}

function computeExpiresAt(
  startedAt: Date,
  timeLimitMinutes: number | null,
  closesAt: Date | string | null,
): Date | null {
  if (!timeLimitMinutes && !closesAt) return null;
  const candidates: Date[] = [];
  if (timeLimitMinutes) {
    candidates.push(new Date(startedAt.getTime() + timeLimitMinutes * 60_000));
  }
  if (closesAt) {
    candidates.push(closesAt instanceof Date ? closesAt : new Date(closesAt));
  }
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;
  return new Date(Math.min(...candidates.map((c) => c.getTime())));
}

export const startHandlers = {
  async start(
    institutionId: string,
    callerMembershipId: string,
    assessmentId: string,
    now: Date,
    actor: ActorContext,
  ): Promise<StudentInProgressAttemptResponse> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const lockedAssessment = await lockAssessmentForShare(tx, institutionId, assessmentId);
      if (!lockedAssessment) throw new AssessmentNotFoundError();
      if (lockedAssessment.status !== "published") {
        if (lockedAssessment.status === "draft") throw new AssessmentNotFoundError();
        throw new AssessmentNotFoundError();
      }
      if (lockedAssessment.opens_at && now < lockedAssessment.opens_at) throw new AssessmentNotOpenError();
      if (lockedAssessment.closes_at && now >= lockedAssessment.closes_at) throw new AssessmentClosedError();

      const oeRows = await tx
        .select({ id: offering_enrollments.id })
        .from(offering_enrollments)
        .innerJoin(
          academic_enrollments,
          and(
            eq(academic_enrollments.institution_id, offering_enrollments.institution_id),
            eq(academic_enrollments.id, offering_enrollments.academic_enrollment_id),
          ),
        )
        .innerJoin(
          institution_memberships,
          and(
            eq(institution_memberships.institution_id, offering_enrollments.institution_id),
            eq(institution_memberships.id, offering_enrollments.institution_membership_id),
          ),
        )
        .where(
          and(
            eq(offering_enrollments.institution_id, institutionId),
            eq(offering_enrollments.subject_offering_id, lockedAssessment.subject_offering_id),
            eq(offering_enrollments.institution_membership_id, callerMembershipId),
            eq(offering_enrollments.status, "active"),
            eq(academic_enrollments.status, "active"),
            eq(institution_memberships.status, "active"),
          ),
        )
        .for("update")
        .limit(1);
      if (oeRows.length === 0) throw new AssessmentNotEligibleError();
      const oeId = oeRows[0]!.id;

      // Eligibility: lock prior attempts for this student/assessment so concurrent starts
      // cannot both observe the same count and allocate the same attempt_number.
      const priorRows = await tx.execute<{ id: string; status: string }>(sql`
        SELECT id, status FROM ${assessment_attempts}
        WHERE institution_id = ${institutionId}
          AND assessment_id = ${assessmentId}
          AND offering_enrollment_id = ${oeId}
        ORDER BY attempt_number ASC
        FOR UPDATE
      `);
      if (priorRows.some((r) => r.status === "in_progress")) {
        throw new AssessmentAttemptInProgressError();
      }
      const priorCount = priorRows.filter((r) => r.status !== "archived").length;
      const nextAttemptNumber = priorCount + 1;
      if (nextAttemptNumber > lockedAssessment.max_attempts) {
        throw new AssessmentMaxAttemptsReachedError();
      }

      const questions = await questionRepository.list(tx, institutionId, assessmentId);
      const allQuestionIds = questions.map((q) => q.id);
      const allChoices = questions.length
        ? await choiceRepository.listForQuestions(tx, institutionId, allQuestionIds)
        : [];
      const choicesByQuestion = new Map<string, typeof allChoices>();
      for (const c of allChoices) {
        const list = choicesByQuestion.get(c.question_id) ?? [];
        list.push(c);
        choicesByQuestion.set(c.question_id, list);
      }
      let orderedQuestionIds: string[];
      if (lockedAssessment.shuffle_questions) {
        orderedQuestionIds = secureShuffle(allQuestionIds);
      } else {
        orderedQuestionIds = [...allQuestionIds].sort(
          (a, b) =>
            (questions.find((q) => q.id === a)!.sequence) -
            (questions.find((q) => q.id === b)!.sequence),
        );
      }
      const expiresAt = computeExpiresAt(now, lockedAssessment.time_limit_minutes, lockedAssessment.closes_at);
      let created: AttemptRowFull;
      try {
        const inserted = await tx
          .insert(assessment_attempts)
          .values({
            institution_id: institutionId,
            subject_offering_id: lockedAssessment.subject_offering_id,
            assessment_id: assessmentId,
            offering_enrollment_id: oeId,
            attempt_number: nextAttemptNumber,
            status: "in_progress",
            started_at: now instanceof Date ? now : new Date(now),
            expires_at: expiresAt ? new Date(expiresAt) : null,
            submitted_at: null,
            question_order: orderedQuestionIds,
            score: null,
            max_score: null,
          })
          .returning();
        created = inserted[0] as unknown as AttemptRowFull;
      } catch (error) {
        mapPgError(error);
      }
      const studentQuestions = orderedQuestionIds
        .map((id) => questions.find((q) => q.id === id)!)
        .map((q) => ({
          id: q.id,
          sequence: orderedQuestionIds.indexOf(q.id) + 1,
          questionType: q.question_type,
          text: q.text,
          choices: q.question_type === "true_false"
            ? undefined
            : (choicesByQuestion.get(q.id) ?? []).map((c) => ({
                id: c.id,
                sequence: c.sequence,
                text: c.text,
              })),
        }));
      const timeRemainingSeconds = expiresAt
        ? Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000))
        : null;

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_attempt.start",
          targetEntity: "assessment_attempt",
          targetEntityId: created.id,
          targetLabel: lockedAssessment.title ?? null,
          metadata: assessmentAttemptMetadata(assessmentId),
        });
      }

      return {
        attempt: {
          id: created.id,
          attemptNumber: created.attempt_number,
          status: "in_progress" as const,
          startedAt: created.started_at.toISOString(),
          expiresAt: created.expires_at ? created.expires_at.toISOString() : null,
          submittedAt: null,
          score: null,
          maxScore: null,
          timeRemainingSeconds,
        },
        questions: studentQuestions,
        currentAnswers: [],
      };
    });
  },
};
import { sql } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import { teaching_assignments } from "@education-template/database/schema";
import type { StudentAttemptAnswer } from "@education-template/shared";
import { AssessmentAttemptNotFoundError } from "./assessment-errors.js";
import { choiceRepository, questionRepository } from "./assessment-question.repository.js";
import { answerRepository, attemptRepository } from "./assessment-attempt.repository.js";
import { percentage } from "./assessment-scoring.js";
import {
  toInProgressAttemptSummary,
  toSubmittedAttemptSummary,
} from "./assessment-response.js";

export interface ManagerAttemptRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  assessment_id: string;
  offering_enrollment_id: string;
  attempt_number: number;
  status: "in_progress" | "submitted";
  started_at: Date;
  expires_at: Date | null;
  submitted_at: Date | null;
  score: string | null;
  max_score: string | null;
  membership_id: string;
  display_name: string | null;
  avatar_url: string | null;
}

function resolveAssessmentPolicyForRoster(
  permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
  callerMembershipId: string,
) {
  return {
    callerMembershipId,
    broad: permissions.has("academics.manage"),
  };
}

export const historyHandlers = {
  async listOwnHistory(
    institutionId: string,
    callerMembershipId: string,
    assessmentId: string,
  ) {
    const db = getDb();
    const rows = await attemptRepository.listForStudentAssessment(
      db,
      institutionId,
      assessmentId,
      callerMembershipId,
    );
    return rows.map((row) =>
      row.status === "submitted"
        ? toSubmittedAttemptSummary(row)
        : toInProgressAttemptSummary(row),
    );
  },

  async listRoster(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    limit: number,
    offset: number,
  ) {
    const db = getDb();
    const policy = resolveAssessmentPolicyForRoster(permissions, callerMembershipId);
    const rows = await db.execute<ManagerAttemptRow>(sql`
      SELECT
        a.*,
        oe.institution_membership_id as membership_id,
        au.display_name as display_name,
        au.avatar_url as avatar_url
      FROM assessment_attempts a
      INNER JOIN offering_enrollments oe
        ON oe.institution_id = a.institution_id
       AND oe.subject_offering_id = a.subject_offering_id
       AND oe.id = a.offering_enrollment_id
      INNER JOIN institution_memberships im
        ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
      INNER JOIN application_users au ON au.id = im.user_id
      ${policy.broad ? sql`` : sql`INNER JOIN ${teaching_assignments} ta
          ON ta.institution_id = a.institution_id
         AND ta.subject_offering_id = a.subject_offering_id
         AND ta.institution_membership_id = ${callerMembershipId}`}
      WHERE a.institution_id = ${institutionId}
        AND a.assessment_id = ${assessmentId}
      ORDER BY au.display_name ASC NULLS LAST, oe.institution_membership_id ASC, a.attempt_number DESC
      LIMIT ${limit + 1} OFFSET ${offset}
    `);
    const hasMore = rows.length > limit;
    const trimmed = hasMore ? rows.slice(0, limit) : rows;
    return { rows: trimmed, hasMore };
  },

  async getManagerAttemptDetail(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    attemptId: string,
  ) {
    const db = getDb();
    const policy = resolveAssessmentPolicyForRoster(permissions, callerMembershipId);
    const rows = await db.execute<ManagerAttemptRow>(sql`
      SELECT
        a.*,
        oe.institution_membership_id as membership_id,
        au.display_name as display_name,
        au.avatar_url as avatar_url
      FROM assessment_attempts a
      INNER JOIN offering_enrollments oe
        ON oe.institution_id = a.institution_id
       AND oe.subject_offering_id = a.subject_offering_id
       AND oe.id = a.offering_enrollment_id
      INNER JOIN institution_memberships im
        ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
      INNER JOIN application_users au ON au.id = im.user_id
      ${policy.broad ? sql`` : sql`INNER JOIN ${teaching_assignments} ta
          ON ta.institution_id = a.institution_id
         AND ta.subject_offering_id = a.subject_offering_id
         AND ta.institution_membership_id = ${callerMembershipId}`}
      WHERE a.institution_id = ${institutionId}
        AND a.assessment_id = ${assessmentId}
        AND a.id = ${attemptId}
      LIMIT 1
    `);
    const row = rows[0];
    if (!row) throw new AssessmentAttemptNotFoundError();
    const questions = await questionRepository.list(db, institutionId, assessmentId);
    const allChoices = questions.length
      ? await choiceRepository.listForQuestions(db, institutionId, questions.map((q) => q.id))
      : [];
    const choicesByQuestion = new Map<string, typeof allChoices>();
    for (const c of allChoices) {
      const list = choicesByQuestion.get(c.question_id) ?? [];
      list.push(c);
      choicesByQuestion.set(c.question_id, list);
    }
    const correctChoices = new Map<string, string[]>();
    for (const q of questions) {
      if (q.question_type === "true_false") continue;
      const correct = (choicesByQuestion.get(q.id) ?? []).filter((c) => c.is_correct).map((c) => c.id);
      correctChoices.set(q.id, correct);
    }
    const answerRows = await answerRepository.listForAttempt(db, institutionId, attemptId);
    const choiceMap = await answerRepository.listSelectedChoiceIds(
      db,
      institutionId,
      answerRows.map((r) => r.id),
    );
    const isSubmitted = row.status === "submitted";
    const detailedQuestions = questions.map((q) => {
      const ar = answerRows.find((a) => a.question_id === q.id);
      const selected = ar ? (choiceMap.get(ar.id) ?? []) : [];
      const correct = correctChoices.get(q.id) ?? [];
      let isCorrect: boolean | null = null;
      let earnedPoints: number | null = null;
      let correctAnswer:
        | { type: "single_choice" | "multiple_choice"; correctChoiceIds: string[] }
        | { type: "true_false"; correctBoolean: boolean | null };
      if (q.question_type === "true_false") {
        correctAnswer = { type: "true_false", correctBoolean: q.correct_boolean };
        if (isSubmitted && ar) {
          isCorrect = ar.boolean_answer === q.correct_boolean;
          earnedPoints = isCorrect ? Number(q.points) : 0;
        }
      } else {
        correctAnswer = { type: q.question_type, correctChoiceIds: correct };
        if (isSubmitted) {
          const sorted = [...selected].sort();
          const sortedCorrect = [...correct].sort();
          isCorrect = sorted.length === sortedCorrect.length && sorted.every((v, i) => v === sortedCorrect[i]);
          earnedPoints = isCorrect ? Number(q.points) : 0;
        }
      }
      const studentAnswer: StudentAttemptAnswer | null = ar
        ? q.question_type === "true_false"
          ? { questionId: q.id, booleanAnswer: ar.boolean_answer }
          : { questionId: q.id, selectedChoiceIds: selected.length ? selected.sort() : null }
        : null;
      return {
        question: {
          id: q.id,
          sequence: q.sequence,
          questionType: q.question_type,
          text: q.text,
          choices: q.question_type === "true_false"
            ? undefined
            : (choicesByQuestion.get(q.id) ?? []).map((c) => ({
                id: c.id,
                sequence: c.sequence,
                text: c.text,
              })),
        },
        points: Number(q.points),
        correctAnswer,
        studentAnswer,
        earnedPoints,
        isCorrect,
      };
    });
    return {
      studentIdentity: {
        membershipId: row.membership_id as string,
        displayName: row.display_name as string | null,
        avatarUrl: row.avatar_url as string | null,
      },
      attempt: {
        id: row.id as string,
        attemptNumber: row.attempt_number as number,
        status: row.status as "in_progress" | "submitted",
        startedAt: new Date(row.started_at as Date).toISOString(),
        expiresAt: row.expires_at ? new Date(row.expires_at as Date).toISOString() : null,
        submittedAt: row.submitted_at ? new Date(row.submitted_at as Date).toISOString() : null,
        score: row.score !== null ? Number(row.score) : null,
        maxScore: row.max_score !== null ? Number(row.max_score) : null,
        percentage: row.score !== null && row.max_score !== null ? percentage(Number(row.score), Number(row.max_score)) : null,
      },
      questions: detailedQuestions,
    };
  },
};
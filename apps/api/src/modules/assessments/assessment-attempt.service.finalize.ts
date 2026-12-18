import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  assessment_attempts,
  assessment_question_choices,
  assessment_questions,
} from "@education-template/database/schema";
import type { StudentSubmittedAttemptResult } from "@education-template/shared";
import { answerRepository, type AttemptRowFull } from "./assessment-attempt.repository.js";
import {
  AssessmentScoringEngine,
  percentage,
  type AttemptResponse,
  type BoundQuestionSemantics,
} from "./assessment-scoring.js";
import { AssessmentInvalidStateError } from "./assessment-errors.js";

function studentResult(attempt: AttemptRowFull): StudentSubmittedAttemptResult {
  if (!attempt.submitted_at) throw new AssessmentInvalidStateError();
  const score = Number(attempt.score ?? 0);
  const maxScore = Number(attempt.max_score ?? 0);
  return {
    id: attempt.id,
    attemptNumber: attempt.attempt_number,
    status: "submitted",
    startedAt: attempt.started_at.toISOString(),
    expiresAt: attempt.expires_at?.toISOString() ?? null,
    submittedAt: attempt.submitted_at.toISOString(),
    score,
    maxScore,
    percentage: percentage(score, maxScore),
  };
}

export const finalizeHandlers = {
  async finalizeInTransaction(
    tx: DbExecutor,
    attempt: AttemptRowFull,
    useExpiresAt: boolean,
  ): Promise<{ submitted: true; result: StudentSubmittedAttemptResult }> {
    if (attempt.status === "submitted") {
      return { submitted: true, result: studentResult(attempt) };
    }

    const questionIds = attempt.question_order;
    if (
      !Array.isArray(questionIds) ||
      questionIds.length === 0 ||
      new Set(questionIds).size !== questionIds.length
    ) {
      throw new AssessmentInvalidStateError();
    }
    const questionSemantics = await this._loadBoundQuestionSemantics(tx, attempt);
    const answerRows = await answerRepository.listForAttempt(tx, attempt.institution_id, attempt.id);
    const selectedChoiceIds = await answerRepository.listSelectedChoiceIds(
      tx,
      attempt.institution_id,
      answerRows.map((answer) => answer.id),
    );
    const finalResponses = new Map<string, AttemptResponse>();
    for (const answer of answerRows) {
      finalResponses.set(answer.question_id, {
        selectedChoiceIds: selectedChoiceIds.get(answer.id) ?? [],
        booleanAnswer: answer.boolean_answer,
      });
    }
    const scoreFacts = new AssessmentScoringEngine(questionSemantics, finalResponses)
      .scoreAttempt(questionIds);

    const submittedAt = useExpiresAt && attempt.expires_at ? new Date(attempt.expires_at) : new Date();
    const updated = await tx
      .update(assessment_attempts)
      .set({
        status: "submitted",
        submitted_at: submittedAt,
        score: scoreFacts.totalAwarded.toString(),
        max_score: scoreFacts.totalMax.toString(),
      })
      .where(and(
        eq(assessment_attempts.institution_id, attempt.institution_id),
        eq(assessment_attempts.id, attempt.id),
        eq(assessment_attempts.status, "in_progress"),
      ))
      .returning();
    const final = updated[0] as unknown as AttemptRowFull | undefined;
    if (!final) throw new AssessmentInvalidStateError();
    return { submitted: true, result: studentResult(final) };
  },

  async _loadBoundQuestionSemantics(
    tx: DbExecutor,
    attempt: AttemptRowFull,
  ): Promise<Map<string, BoundQuestionSemantics>> {
    const questionIds = attempt.question_order;
    if (questionIds.length === 0) return new Map();

    const questions = await tx
      .select({
        id: assessment_questions.id,
        questionType: assessment_questions.question_type,
        points: assessment_questions.points,
        correctBoolean: assessment_questions.correct_boolean,
      })
      .from(assessment_questions)
      .where(and(
        eq(assessment_questions.institution_id, attempt.institution_id),
        eq(assessment_questions.subject_offering_id, attempt.subject_offering_id),
        eq(assessment_questions.assessment_id, attempt.assessment_id),
        inArray(assessment_questions.id, questionIds),
      ));
    if (questions.length !== questionIds.length) {
      throw new AssessmentInvalidStateError();
    }

    const choices = await tx
      .select({
        id: assessment_question_choices.id,
        questionId: assessment_question_choices.question_id,
        isCorrect: assessment_question_choices.is_correct,
      })
      .from(assessment_question_choices)
      .where(and(
        eq(assessment_question_choices.institution_id, attempt.institution_id),
        eq(assessment_question_choices.subject_offering_id, attempt.subject_offering_id),
        eq(assessment_question_choices.assessment_id, attempt.assessment_id),
        inArray(assessment_question_choices.question_id, questionIds),
      ));
    const correctChoiceIdsByQuestion = new Map<string, string[]>();
    for (const choice of choices) {
      if (!choice.isCorrect) continue;
      const ids = correctChoiceIdsByQuestion.get(choice.questionId) ?? [];
      ids.push(choice.id);
      correctChoiceIdsByQuestion.set(choice.questionId, ids);
    }

    return new Map(questions.map((question) => [
      question.id,
      {
        questionType: question.questionType,
        points: Number(question.points),
        correctChoiceIds: correctChoiceIdsByQuestion.get(question.id) ?? [],
        correctBoolean: question.correctBoolean,
      },
    ]));
  }
};

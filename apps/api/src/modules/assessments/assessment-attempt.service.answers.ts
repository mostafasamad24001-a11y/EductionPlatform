import { getDb } from "../../lib/db/database.js";
import type {
  SaveAnswersRequest,
  StudentAttemptAnswer,
  StudentInProgressAttemptResponse,
  StudentSubmittedAttemptResult,
} from "@education-template/shared";
import {
  AssessmentAnswerInvalidError,
  AssessmentAttemptAlreadySubmittedError,
  AssessmentAttemptExpiredError,
  AssessmentAttemptNotFoundError,
  AssessmentNotFoundError,
  AssessmentQuestionNotFoundError,
} from "./assessment-errors.js";
import { lockAssessmentForShare } from "./assessment.repository.js";
import { choiceRepository, questionRepository } from "./assessment-question.repository.js";
import { answerRepository, attemptRepository, type AttemptAnswerRow } from "./assessment-attempt.repository.js";
import { percentage } from "./assessment-scoring.js";
import type { AttemptServiceSelf } from "./assessment-attempt.service.types.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assessmentAttemptMetadata } from "../audit-logs/audit-log.metadata.js";

export const answerFlowHandlers = {
  async get(
    this: AttemptServiceSelf,
    institutionId: string,
    callerMembershipId: string,
    attemptId: string,
    now: Date,
  ): Promise<StudentInProgressAttemptResponse | { submitted: true; result: StudentSubmittedAttemptResult }> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const attempt = await attemptRepository.lockByIdForOwner(tx, institutionId, attemptId, callerMembershipId);
      if (!attempt) throw new AssessmentAttemptNotFoundError();
      if (attempt.status === "submitted") {
        const score = Number(attempt.score ?? 0);
        const max = Number(attempt.max_score ?? 0);
        return {
          submitted: true as const,
          result: {
            id: attempt.id,
            attemptNumber: attempt.attempt_number,
            status: "submitted" as const,
            startedAt: new Date(attempt.started_at).toISOString(),
            expiresAt: attempt.expires_at ? new Date(attempt.expires_at).toISOString() : null,
            submittedAt: new Date(attempt.submitted_at!).toISOString(),
            score,
            maxScore: max,
            percentage: percentage(score, max),
          },
        };
      }
      if (attempt.expires_at && now >= new Date(attempt.expires_at)) {
        return this.finalizeInTransaction(tx, attempt, true);
      }
      const assessment = await lockAssessmentForShare(tx, institutionId, attempt.assessment_id);
      if (!assessment) throw new AssessmentNotFoundError();
      const questions = await questionRepository.list(tx, institutionId, attempt.assessment_id);
      const allChoices = questions.length
        ? await choiceRepository.listForQuestions(tx, institutionId, questions.map((q) => q.id))
        : [];
      const choicesByQuestion = new Map<string, typeof allChoices>();
      for (const c of allChoices) {
        const list = choicesByQuestion.get(c.question_id) ?? [];
        list.push(c);
        choicesByQuestion.set(c.question_id, list);
      }
      const orderedIds = attempt.question_order;
      const studentQuestions = orderedIds
        .map((id) => questions.find((q) => q.id === id)!)
        .map((q) => ({
          id: q.id,
          sequence: orderedIds.indexOf(q.id) + 1,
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
      const answerRows = await answerRepository.listForAttempt(tx, institutionId, attemptId);
      const answerIds = answerRows.map((r) => r.id);
      const choiceMap = await answerRepository.listSelectedChoiceIds(tx, institutionId, answerIds);
      const currentAnswers: StudentAttemptAnswer[] = answerRows.map((r) => {
        const selected = choiceMap.get(r.id) ?? [];
        const q = questions.find((qq) => qq.id === r.question_id)!;
        if (q.question_type === "true_false") {
          return { questionId: r.question_id, booleanAnswer: r.boolean_answer };
        }
        return { questionId: r.question_id, selectedChoiceIds: selected.length ? selected.sort() : null };
      });
      const timeRemainingSeconds = attempt.expires_at
        ? Math.max(0, Math.floor((new Date(attempt.expires_at).getTime() - now.getTime()) / 1000))
        : null;
      return {
        attempt: {
          id: attempt.id,
          attemptNumber: attempt.attempt_number,
          status: "in_progress" as const,
          startedAt: new Date(attempt.started_at).toISOString(),
          expiresAt: attempt.expires_at ? new Date(attempt.expires_at).toISOString() : null,
          submittedAt: null,
          score: null,
          maxScore: null,
          timeRemainingSeconds,
        },
        questions: studentQuestions,
        currentAnswers,
      };
    });
  },

  async saveAnswers(
    this: AttemptServiceSelf,
    institutionId: string,
    callerMembershipId: string,
    attemptId: string,
    request: SaveAnswersRequest,
    now: Date,
    actor: ActorContext,
  ): Promise<{ savedQuestionIds: string[]; clearedQuestionIds: string[]; unchangedQuestionIds: string[] }> {
    const db = getDb();
    const outcome = await db.transaction(async (tx) => {
      const attempt = await attemptRepository.lockByIdForOwner(tx, institutionId, attemptId, callerMembershipId);
      if (!attempt) throw new AssessmentAttemptNotFoundError();
      if (attempt.status === "submitted") throw new AssessmentAttemptAlreadySubmittedError();
      if (attempt.expires_at && now >= new Date(attempt.expires_at)) {
        await this.finalizeInTransaction(tx, attempt, true);
        return { expired: true as const };
      }
      const questionIds = request.answers.map((a) => a.questionId);
      const questions = await questionRepository.list(tx, institutionId, attempt.assessment_id);
      const validIds = new Set(questions.map((q) => q.id));
      const inOrder = new Set(attempt.question_order);
      for (const id of questionIds) {
        if (!validIds.has(id)) throw new AssessmentQuestionNotFoundError();
        if (!inOrder.has(id)) throw new AssessmentQuestionNotFoundError();
      }
      const questionsById = new Map(questions.map((q) => [q.id, q]));
      const allChoices = questions.length
        ? await choiceRepository.listForQuestions(tx, institutionId, questionIds)
        : [];
      const choicesByQuestion = new Map<string, typeof allChoices>();
      for (const c of allChoices) {
        const list = choicesByQuestion.get(c.question_id) ?? [];
        list.push(c);
        choicesByQuestion.set(c.question_id, list);
      }
      const existingAnswers = await answerRepository.listForAttempt(tx, institutionId, attemptId);
      const existingByQuestion = new Map<string, AttemptAnswerRow>();
      for (const a of existingAnswers) {
        existingByQuestion.set(a.question_id, a);
      }
      const existingChoicesMap = await answerRepository.listSelectedChoiceIds(
        tx,
        institutionId,
        existingAnswers.map((a) => a.id),
      );
      const saved: string[] = [];
      const cleared: string[] = [];
      const unchanged: string[] = [];
      for (const incoming of request.answers) {
        const q = questionsById.get(incoming.questionId)!;
        const existing = existingByQuestion.get(incoming.questionId);
        const isClear =
          (q.question_type !== "true_false" && (incoming.selectedChoiceIds === null || incoming.selectedChoiceIds === undefined || incoming.selectedChoiceIds.length === 0)) ||
          (q.question_type === "true_false" && incoming.booleanAnswer === null);
        if (isClear) {
          if (!existing) {
            unchanged.push(incoming.questionId);
            continue;
          }
          await answerRepository.clearAnswer(tx, institutionId, attemptId, incoming.questionId);
          cleared.push(incoming.questionId);
          continue;
        }
        if (q.question_type === "true_false") {
          if (incoming.booleanAnswer === undefined) throw new AssessmentAnswerInvalidError("booleanAnswer required");
          if (existing && existing.boolean_answer === incoming.booleanAnswer) {
            unchanged.push(incoming.questionId);
            continue;
          }
          await answerRepository.upsertBooleanAnswer(tx, {
            institution_id: institutionId,
            subject_offering_id: attempt.subject_offering_id,
            assessment_id: attempt.assessment_id,
            attempt_id: attemptId,
            question_id: incoming.questionId,
            boolean_answer: incoming.booleanAnswer!,
          });
          saved.push(incoming.questionId);
        } else {
          const incomingIds = [...(incoming.selectedChoiceIds ?? [])].sort();
          const existingIds = existing
            ? (existingChoicesMap.get(existing.id) ?? []).sort()
            : null;
          if (existingIds && existingIds.length === incomingIds.length && existingIds.every((v, i) => v === incomingIds[i])) {
            unchanged.push(incoming.questionId);
            continue;
          }
          const validChoiceIds = new Set((choicesByQuestion.get(incoming.questionId) ?? []).map((c) => c.id));
          for (const id of incomingIds) {
            if (!validChoiceIds.has(id)) throw new AssessmentAnswerInvalidError("Unknown choice id");
          }
          await answerRepository.upsertChoiceAnswer(
            tx,
            {
              institution_id: institutionId,
              subject_offering_id: attempt.subject_offering_id,
              assessment_id: attempt.assessment_id,
              attempt_id: attemptId,
              question_id: incoming.questionId,
            },
            incomingIds,
          );
          saved.push(incoming.questionId);
        }
      }

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_attempt.save_answers",
          targetEntity: "assessment_attempt",
          targetEntityId: attemptId,
          targetLabel: null,
          metadata: assessmentAttemptMetadata(attempt.assessment_id),
        });
      }

      return {
        savedQuestionIds: saved.sort(),
        clearedQuestionIds: cleared.sort(),
        unchangedQuestionIds: unchanged.sort(),
      };
    });
    if (outcome.expired) throw new AssessmentAttemptExpiredError();
    const { expired: _expired, ...savedPayload } = outcome;
    return savedPayload;
  },

  async submit(
    this: AttemptServiceSelf,
    institutionId: string,
    callerMembershipId: string,
    attemptId: string,
    now: Date,
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const attempt = await attemptRepository.lockByIdForOwner(tx, institutionId, attemptId, callerMembershipId);
      if (!attempt) throw new AssessmentAttemptNotFoundError();
      if (attempt.status === "submitted") throw new AssessmentAttemptAlreadySubmittedError();
      const useExpiresAt = !!(attempt.expires_at && now >= new Date(attempt.expires_at));
      const finalized = await this.finalizeInTransaction(tx, attempt, useExpiresAt);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_attempt.submit",
          targetEntity: "assessment_attempt",
          targetEntityId: attemptId,
          targetLabel: null,
          metadata: assessmentAttemptMetadata(attempt.assessment_id),
        });
      }

      return finalized.result;
    });
  },
};
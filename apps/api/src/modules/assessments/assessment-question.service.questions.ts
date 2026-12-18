import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import { teaching_assignments } from "@education-template/database/schema";
import type { CreateQuestionRequest, PatchQuestionRequest } from "@education-template/shared";
import {
  AssessmentNotFoundError,
  AssessmentInvalidStateError,
  AssessmentHasAttemptsError,
  AssessmentQuestionNotFoundError,
  AssessmentAnswerInvalidError,
  AssessmentQuestionCountExceededError,
} from "./assessment-errors.js";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";
import { choiceRepository, questionRepository } from "./assessment-question.repository.js";
import { lockAssessmentForUpdate, hasAttempts } from "./assessment.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assessmentQuestionMetadata } from "../audit-logs/audit-log.metadata.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { listQuestions } from "./assessment-question.read.js";

const MAX_QUESTIONS = 100;

/**
 * Shared write guard � runs inside the caller's transaction, in contract
 * order: row lock (FOR UPDATE), teaching-assignment authorization for
 * non-broad callers, archived-state check, attempts lock.
 */
async function lockAssessmentForWrite(
  tx: DbExecutor,
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
  assessmentId: string,
) {
  const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
  const locked = await lockAssessmentForUpdate(tx, institutionId, assessmentId);
  if (!locked) throw new AssessmentNotFoundError();
  if (!policy.broad) {
    const hasTa = await tx
      .select({ id: teaching_assignments.id })
      .from(teaching_assignments)
      .where(
        and(
          eq(teaching_assignments.institution_id, institutionId),
          eq(teaching_assignments.subject_offering_id, locked.subject_offering_id),
          eq(teaching_assignments.institution_membership_id, callerMembershipId),
        ),
      )
      .limit(1)
      .for("update");
    if (hasTa.length === 0) throw new AssessmentNotFoundError();
  }
  if (locked.status === "archived") throw new AssessmentInvalidStateError();
  const existingAttempts = await hasAttempts(tx, institutionId, assessmentId);
  if (existingAttempts) throw new AssessmentHasAttemptsError();
  return locked;
}

export const questionHandlers = {
  listQuestions,

  async createQuestion(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    request: CreateQuestionRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const locked = await lockAssessmentForWrite(
        tx,
        institutionId,
        callerMembershipId,
        permissions,
        assessmentId,
      );
      const count = await questionRepository.countForAssessment(tx, institutionId, assessmentId);
      if (count >= MAX_QUESTIONS) throw new AssessmentQuestionCountExceededError();
      const maxSeq = await questionRepository.getMaxSequence(tx, institutionId, assessmentId);
      const insertedQuestion = await questionRepository.insert(tx, {
        institution_id: institutionId,
        subject_offering_id: locked.subject_offering_id,
        assessment_id: assessmentId,
        question_type: request.questionType,
        text: request.text,
        points: String(request.points ?? 1),
        sequence: maxSeq + 1,
        correct_boolean: request.questionType === "true_false" ? (request.correctBoolean ?? null) : null,
      });
      if (request.questionType !== "true_false") {
        const choices = request.choices ?? [];
        for (let i = 0; i < choices.length; i++) {
          await choiceRepository.insert(tx, {
            institution_id: institutionId,
            subject_offering_id: locked.subject_offering_id,
            assessment_id: assessmentId,
            question_id: insertedQuestion.id,
            text: choices[i]!.text,
            sequence: i + 1,
            is_correct: choices[i]!.isCorrect,
          });
        }
      }

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_question.create",
          targetEntity: "assessment_question",
          targetEntityId: insertedQuestion.id,
          targetLabel: insertedQuestion.text ?? null,
          metadata: assessmentQuestionMetadata(insertedQuestion.sequence),
        });
      }

      return insertedQuestion;
    });
  },

  async patchQuestion(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    questionId: string,
    request: PatchQuestionRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      await lockAssessmentForWrite(
        tx,
        institutionId,
        callerMembershipId,
        permissions,
        assessmentId,
      );
      const question = await questionRepository.findById(tx, institutionId, assessmentId, questionId);
      if (!question) throw new AssessmentQuestionNotFoundError();

      if (request.correctChoiceIds !== undefined) {
        if (question.question_type === "true_false") {
          throw new AssessmentAnswerInvalidError("true_false questions do not accept correctChoiceIds");
        }
        const allChoices = await choiceRepository.listForQuestion(tx, institutionId, questionId);
        const validIds = new Set(allChoices.map((c) => c.id));
        for (const id of request.correctChoiceIds) {
          if (!validIds.has(id)) throw new AssessmentAnswerInvalidError("Unknown choice id");
        }
        if (question.question_type === "single_choice" && request.correctChoiceIds.length !== 1) {
          throw new AssessmentAnswerInvalidError("single_choice requires exactly 1 correct");
        }
        if (question.question_type === "multiple_choice" && request.correctChoiceIds.length < 1) {
          throw new AssessmentAnswerInvalidError("multiple_choice requires >=1 correct");
        }
        await choiceRepository.setCorrectFlags(
          tx,
          institutionId,
          assessmentId,
          questionId,
          request.correctChoiceIds,
        );
      }
      if (request.correctBoolean !== undefined) {
        if (question.question_type !== "true_false") {
          throw new AssessmentAnswerInvalidError("correctBoolean only valid for true_false");
        }
        await questionRepository.update(tx, institutionId, assessmentId, questionId, {
          correct_boolean: request.correctBoolean,
        });
      }
      if (request.text !== undefined || request.points !== undefined) {
        const updates: Record<string, unknown> = {};
        if (request.text !== undefined) updates["text"] = request.text;
        if (request.points !== undefined) updates["points"] = String(request.points);
        await questionRepository.update(tx, institutionId, assessmentId, questionId, updates);
      }
      const updatedQuestion = await questionRepository.findById(tx, institutionId, assessmentId, questionId);

      if (actor && updatedQuestion) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_question.update",
          targetEntity: "assessment_question",
          targetEntityId: questionId,
          targetLabel: updatedQuestion.text ?? null,
          metadata: assessmentQuestionMetadata(updatedQuestion.sequence),
        });
      }

      return updatedQuestion;
    });
  },

  async deleteQuestion(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    questionId: string,
    actor: ActorContext,
  ) {
    const db = getDb();
    await db.transaction(async (tx) => {
      await lockAssessmentForWrite(
        tx,
        institutionId,
        callerMembershipId,
        permissions,
        assessmentId,
      );
      const question = await questionRepository.findById(tx, institutionId, assessmentId, questionId);
      if (!question) throw new AssessmentQuestionNotFoundError();

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_question.delete",
          targetEntity: "assessment_question",
          targetEntityId: questionId,
          targetLabel: question.text ?? null,
          metadata: assessmentQuestionMetadata(question.sequence),
        });
      }

      await tx.execute(
        sql`DELETE FROM assessment_question_choices WHERE institution_id = ${institutionId} AND question_id = ${questionId}`,
      );
      await questionRepository.delete(tx, institutionId, assessmentId, questionId);
      const remaining = await questionRepository.list(tx, institutionId, assessmentId);
      await questionRepository.rewriteSequences(
        tx,
        institutionId,
        assessmentId,
        remaining.map((q) => q.id),
      );
    });
  },

  async reorderQuestions(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    questionIds: string[],
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      await lockAssessmentForWrite(
        tx,
        institutionId,
        callerMembershipId,
        permissions,
        assessmentId,
      );
      const current = await questionRepository.list(tx, institutionId, assessmentId);
      if (current.length !== questionIds.length) {
        throw new AssessmentInvalidStateError();
      }
      const currentIds = new Set(current.map((q) => q.id));
      for (const id of questionIds) {
        if (!currentIds.has(id)) throw new AssessmentInvalidStateError();
      }
      await questionRepository.rewriteSequences(tx, institutionId, assessmentId, questionIds);

      if (actor && questionIds.length > 0) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_question.reorder",
          targetEntity: "assessment_question",
          targetEntityId: questionIds[0]!,
          targetLabel: null,
          metadata: null,
        });
      }

      return questionRepository.list(tx, institutionId, assessmentId);
    });
  },
};


import { and, eq } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import { teaching_assignments } from "@education-template/database/schema";
import type { CreateChoiceRequest, PatchChoiceRequest } from "@education-template/shared";
import {
  AssessmentInvalidQuestionTypeError,
  AssessmentNotFoundError,
  AssessmentInvalidStateError,
  AssessmentHasAttemptsError,
  AssessmentQuestionNotFoundError,
  AssessmentChoiceNotFoundError,
  AssessmentAnswerInvalidError,
  AssessmentChoiceCountExceededError,
  AssessmentChoiceMinCountError,
} from "./assessment-errors.js";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";
import { choiceRepository, questionRepository } from "./assessment-question.repository.js";
import { lockAssessmentForUpdate, hasAttempts } from "./assessment.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assessmentChoiceMetadata } from "../audit-logs/audit-log.metadata.js";

const MAX_CHOICES = 10;
const MIN_CHOICES = 2;

export const choiceHandlers = {
  async createChoice(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    questionId: string,
    request: CreateChoiceRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    return db.transaction(async (tx) => {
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
      const question = await questionRepository.findById(tx, institutionId, assessmentId, questionId);
      if (!question) throw new AssessmentQuestionNotFoundError();
      if (question.question_type === "true_false") {
        throw new AssessmentInvalidQuestionTypeError();
      }
      const count = await choiceRepository.countForQuestion(tx, institutionId, questionId);
      if (count >= MAX_CHOICES) throw new AssessmentChoiceCountExceededError();
      const maxSeq = await choiceRepository.getMaxSequence(tx, institutionId, questionId);
      const inserted = await choiceRepository.insert(tx, {
        institution_id: institutionId,
        subject_offering_id: locked.subject_offering_id,
        assessment_id: assessmentId,
        question_id: questionId,
        text: request.text,
        sequence: maxSeq + 1,
        is_correct: false,
      });

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_choice.create",
          targetEntity: "assessment_choice",
          targetEntityId: inserted.id,
          targetLabel: request.text,
          metadata: assessmentChoiceMetadata(inserted.sequence),
        });
      }

      return inserted;
    });
  },

  async patchChoice(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    questionId: string,
    choiceId: string,
    request: PatchChoiceRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    return db.transaction(async (tx) => {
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
      const question = await questionRepository.findById(tx, institutionId, assessmentId, questionId);
      if (!question) throw new AssessmentQuestionNotFoundError();
      if (question.question_type === "true_false") {
        throw new AssessmentInvalidQuestionTypeError();
      }
      const choice = await choiceRepository.findById(tx, institutionId, assessmentId, questionId, choiceId);
      if (!choice) throw new AssessmentChoiceNotFoundError();

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_choice.update",
          targetEntity: "assessment_choice",
          targetEntityId: choiceId,
          targetLabel: request.text ?? choice.text,
          metadata: assessmentChoiceMetadata(choice.sequence),
        });
      }

      return choiceRepository.update(tx, institutionId, assessmentId, questionId, choiceId, {
        text: request.text,
      });
    });
  },

  async deleteChoice(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    questionId: string,
    choiceId: string,
    actor: ActorContext,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    await db.transaction(async (tx) => {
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
      const question = await questionRepository.findById(tx, institutionId, assessmentId, questionId);
      if (!question) throw new AssessmentQuestionNotFoundError();
      if (question.question_type === "true_false") {
        throw new AssessmentInvalidQuestionTypeError();
      }
      const choice = await choiceRepository.findById(tx, institutionId, assessmentId, questionId, choiceId);
      if (!choice) throw new AssessmentChoiceNotFoundError();
      const allChoices = await choiceRepository.listForQuestion(tx, institutionId, questionId);
      if (allChoices.length <= MIN_CHOICES) throw new AssessmentChoiceMinCountError();
      if (choice.is_correct) {
        throw new AssessmentAnswerInvalidError("Cannot delete a correct choice; update answer key first");
      }

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment_choice.delete",
          targetEntity: "assessment_choice",
          targetEntityId: choiceId,
          targetLabel: choice.text,
          metadata: assessmentChoiceMetadata(choice.sequence),
        });
      }

      await choiceRepository.delete(tx, institutionId, assessmentId, questionId, choiceId);
      const remaining = await choiceRepository.listForQuestion(tx, institutionId, questionId);
      await choiceRepository.compactSequences(
        tx,
        institutionId,
        questionId,
        remaining.map((c) => c.id),
      );
    });
  },
};

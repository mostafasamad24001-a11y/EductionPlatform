import { and, eq } from "drizzle-orm";
import type { PatchAssessmentRequest } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessments, teaching_assignments } from "@education-template/database/schema";
import {
  AssessmentNotFoundError,
  AssessmentInvalidStateError,
  AssessmentConfigFrozenError,
  AssessmentQuestionCountExceededError,
} from "./assessment-errors.js";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assessmentMetadata } from "../audit-logs/audit-log.metadata.js";
import { toDate, validateDeadlines } from "./assessment-time.js";
import {
  findIdentitySummaries,
  findOfferingSummary,
  countAttemptsForAssessment,
  getAssessmentRow,
  hasAttempts,
  lockAssessmentForUpdate,
} from "./assessment.repository.js";
import { questionRepository, choiceRepository } from "./assessment-question.repository.js";
import * as notificationService from "../notification/notification.service.js";

type AssessmentPermissions = ReadonlySet<
  "assessments.manage" | "academics.manage" | "academics.read"
>;

/** Fields that may only change while the assessment still has zero attempts. */
const FROZEN_WHEN_ATTEMPTS_EXIST = [
  "opensAt",
  "closesAt",
  "timeLimitMinutes",
  "maxAttempts",
  "shuffleQuestions",
] as const;

/** Instructions stay fixed after publish because they define the task students see. */
const FROZEN_COMPOSITION_AFTER_PUBLISH = [
  "instructions",
] as const;

/**
 * Assessment update path — status transitions (draft → published → archived),
 * field updates with frozen-field protection, publish readiness validation,
 * same-transaction audit append, and post-commit publish notification.
 */
export async function patchHandler(
  institutionId: string,
  callerMembershipId: string,
  permissions: AssessmentPermissions,
  assessmentId: string,
  request: PatchAssessmentRequest,
  actor: ActorContext,
) {
  const db = getDb();
  const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);

  const outcome = await db.transaction(async (tx) => {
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

    const existingAttempts = await hasAttempts(tx, institutionId, assessmentId);
    let shouldNotify = false;

    if (request.status) {
      if (Object.keys(request).length > 1) throw new AssessmentInvalidStateError();

      if (locked.status === "draft" && request.status === "published") {
        await assertCanPublish(tx, institutionId, assessmentId);
        await tx
          .update(assessments)
          .set({ status: "published", updated_by_membership_id: callerMembershipId })
          .where(
            and(
              eq(assessments.institution_id, institutionId),
              eq(assessments.id, assessmentId),
            ),
          );
        shouldNotify = true;
      } else if (locked.status === "published" && request.status === "archived") {
        await tx
          .update(assessments)
          .set({ status: "archived", updated_by_membership_id: callerMembershipId })
          .where(
            and(
              eq(assessments.institution_id, institutionId),
              eq(assessments.id, assessmentId),
            ),
          );
      } else {
        throw new AssessmentInvalidStateError();
      }
    } else {
      const updates: Partial<typeof assessments.$inferInsert> = {};
      let changed = false;

      // After publish, title and instructions are frozen (Model D: Attempt snapshots)
      // In Model B (editable until first Attempt), these would be permitted;
      // the frozen check below enforces Model D.
      for (const frozen of FROZEN_WHEN_ATTEMPTS_EXIST) {
        if (request[frozen] !== undefined && existingAttempts) {
          throw new AssessmentConfigFrozenError();
        }
      }

      // Keep published instructions stable; title remains editable for identification.
      for (const frozen of FROZEN_COMPOSITION_AFTER_PUBLISH) {
        if (request[frozen] !== undefined) {
          throw new AssessmentConfigFrozenError();
        }
      }

      if (request.title !== undefined && request.title !== locked.title) {
        updates.title = request.title;
        changed = true;
      }
      if (
        request.instructions !== undefined &&
        request.instructions !== locked.instructions
      ) {
        updates.instructions = request.instructions;
        changed = true;
      }
      if (request.dueAt !== undefined) {
        const next = toDate(request.dueAt);
        if ((next?.getTime() ?? null) !== (locked.due_at?.getTime() ?? null)) {
          updates.due_at = next;
          changed = true;
        }
      }

      for (const frozen of FROZEN_WHEN_ATTEMPTS_EXIST) {
        if (request[frozen] !== undefined && existingAttempts) {
          throw new AssessmentConfigFrozenError();
        }
      }

      if (request.opensAt !== undefined) {
        const next = toDate(request.opensAt);
        if ((next?.getTime() ?? null) !== (locked.opens_at?.getTime() ?? null)) {
          updates.opens_at = next;
          changed = true;
        }
      }
      if (request.closesAt !== undefined) {
        const next = toDate(request.closesAt);
        if ((next?.getTime() ?? null) !== (locked.closes_at?.getTime() ?? null)) {
          updates.closes_at = next;
          changed = true;
        }
      }
      if (
        request.timeLimitMinutes !== undefined &&
        request.timeLimitMinutes !== locked.time_limit_minutes
      ) {
        updates.time_limit_minutes = request.timeLimitMinutes;
        changed = true;
      }
      if (
        request.maxAttempts !== undefined &&
        request.maxAttempts !== locked.max_attempts
      ) {
        updates.max_attempts = request.maxAttempts;
        changed = true;
      }
      if (
        request.shuffleQuestions !== undefined &&
        request.shuffleQuestions !== locked.shuffle_questions
      ) {
        updates.shuffle_questions = request.shuffleQuestions;
        changed = true;
      }

      const newOpensAt =
        updates.opens_at !== undefined ? updates.opens_at : locked.opens_at;
      const newDueAt = updates.due_at !== undefined ? updates.due_at : locked.due_at;
      const newClosesAt =
        updates.closes_at !== undefined ? updates.closes_at : locked.closes_at;
      validateDeadlines(newOpensAt, newDueAt, newClosesAt);

      if (changed) {
        updates.updated_by_membership_id = callerMembershipId;
        await tx
          .update(assessments)
          .set(updates)
          .where(
            and(
              eq(assessments.institution_id, institutionId),
              eq(assessments.id, assessmentId),
            ),
          );
      }
    }

    const result = await getFinalResponse(tx, institutionId, assessmentId);
    if (actor) {
      await appendAuditEvent(tx, actor, {
        action: "assessment.update",
        targetEntity: "assessment",
        targetEntityId: assessmentId,
        targetLabel: result.row.title ?? null,
        metadata: assessmentMetadata(result.row.title ?? undefined),
      });
    }

    const notificationContext: notificationService.AssessmentPublishedContext | null =
      shouldNotify
        ? {
            institutionId,
            subjectOfferingId: locked.subject_offering_id,
            assessmentId: locked.id,
            assessmentTitle: locked.title,
            actorMembershipId: callerMembershipId,
          }
        : null;

    return { result, notificationContext };
  });

  if (outcome.notificationContext) {
    try {
      await notificationService.notifyAssessmentPublished(outcome.notificationContext);
    } catch {
      /* V1 best-effort */
    }
  }
  return outcome.result;
}

async function getFinalResponse(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
) {
  const row = await getAssessmentRow(db, institutionId, assessmentId, {
    callerMembershipId: "",
    broad: true,
  });
  if (!row) throw new AssessmentNotFoundError();

  const offering = await findOfferingSummary(db, institutionId, row.subject_offering_id);
  if (!offering) throw new AssessmentNotFoundError();

  const attemptCount = await countAttemptsForAssessment(db, institutionId, assessmentId);
  const identityMap = await findIdentitySummaries(db, institutionId, [
    row.created_by_membership_id,
    row.updated_by_membership_id,
  ]);
  return { row, offering, attemptCount, identityMap };
}

async function assertCanPublish(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<void> {
  const questions = await questionRepository.list(db, institutionId, assessmentId);
  if (questions.length === 0) throw new AssessmentInvalidStateError();
  if (questions.length > 100) throw new AssessmentQuestionCountExceededError();

  const actualSequences = questions.map((q) => q.sequence).sort((a, b) => a - b);
  for (let i = 0; i < questions.length; i++) {
    if (actualSequences[i] !== i + 1) throw new AssessmentInvalidStateError();
  }

  for (const q of questions) {
    if (q.question_type === "true_false") {
      if (q.correct_boolean === null) throw new AssessmentInvalidStateError();
      const choices = await choiceRepository.listForQuestion(db, institutionId, q.id);
      if (choices.length > 0) throw new AssessmentInvalidStateError();
      continue;
    }

    const choices = await choiceRepository.listForQuestion(db, institutionId, q.id);
    if (choices.length < 2 || choices.length > 10) {
      throw new AssessmentInvalidStateError();
    }
    const actualChoiceSeqs = choices.map((c) => c.sequence).sort((a, b) => a - b);
    for (let i = 0; i < choices.length; i++) {
      if (actualChoiceSeqs[i] !== i + 1) throw new AssessmentInvalidStateError();
    }
    const correctCount = choices.filter((c) => c.is_correct).length;
    if (q.question_type === "single_choice" && correctCount !== 1) {
      throw new AssessmentInvalidStateError();
    }
    if (q.question_type === "multiple_choice" && correctCount < 1) {
      throw new AssessmentInvalidStateError();
    }
  }
}

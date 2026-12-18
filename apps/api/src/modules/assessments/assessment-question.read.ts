import { and, eq } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import { teaching_assignments } from "@education-template/database/schema";
import { AssessmentNotFoundError } from "./assessment-errors.js";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";
import { choiceRepository, questionRepository } from "./assessment-question.repository.js";
import { lockAssessmentForUpdate } from "./assessment.repository.js";

/**
 * Assessment question read handlers — list questions with choices,
 * tenant-scoped and access-policy checked (no writes, no audit).
 */
export async function listQuestions(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
  assessmentId: string,
) {
  const db = getDb();
  const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
  const assessment = await lockAssessmentForUpdate(db, institutionId, assessmentId);
  if (!assessment) throw new AssessmentNotFoundError();
  if (!policy.broad) {
    const hasTa = await db
      .select({ id: teaching_assignments.id })
      .from(teaching_assignments)
      .where(
        and(
          eq(teaching_assignments.institution_id, institutionId),
          eq(teaching_assignments.subject_offering_id, assessment.subject_offering_id),
          eq(teaching_assignments.institution_membership_id, callerMembershipId),
        ),
      )
      .limit(1);
    if (hasTa.length === 0) throw new AssessmentNotFoundError();
  }
  const questions = await questionRepository.list(db, institutionId, assessmentId);
  const allChoices = questions.length
    ? await choiceRepository.listForQuestions(
        db,
        institutionId,
        questions.map((q) => q.id),
      )
    : [];
  return { questions, choices: allChoices };
}

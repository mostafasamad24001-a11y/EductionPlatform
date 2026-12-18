import type { PermissionKey, CreateGradeItemRequest, ManagerGradeItem } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { gradeItemRepository, type GradeItemRow } from "./grade-item.repository.js";
import {
  findAssessmentTitle,
  hasSubmittedAttempts,
  lockAssessmentForUpdate,
  existsLinkedItemForAssessment,
  sumQuestionPoints,
} from "./assessment-source.repository.js";
import { resolveGradeAccessPolicy } from "./grade-policy.js";
import { mapGradeItemWire, parseHundredths, toDbGradeString } from "./grade-score.js";
import {
  GradeItemLimitReachedError,
  GradeItemSourceInvalidError,
  GradeOfferingNotFoundError,
  GradeSourceAlreadyLinkedError,
  GradeSyncSourceInvalidError,
} from "./grade-errors.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { gradeItemMetadata } from "../audit-logs/audit-log.metadata.js";

const MAX_ITEMS_PER_OFFERING = 100;
const MAX_GRADE_VALUE = 99999999.99;

export async function createGradeItem(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  request: CreateGradeItemRequest,
  actor: ActorContext,
): Promise<ManagerGradeItem> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    return await db.transaction(async (tx) => {
      // Lock order A/B: SubjectOffering → (Assessment) → TA. All writes are
      // scoped first by the offering row so the 100-item cap is race-safe.
      const offering = await gradeItemRepository.lockOfferingForUpdate(tx, institutionId, subjectOfferingId);
      if (!offering || offering.status !== "active") {
        throw new GradeOfferingNotFoundError();
      }

      let sourceTitle: string | null = null;
      let derivedMaxPoints: string | null = null;
      if (request.sourceType === "assessment") {
        const source = await lockAssessmentForUpdate(tx, institutionId, request.sourceAssessmentId);
        if (!source || source.subject_offering_id !== subjectOfferingId) {
          throw new GradeItemSourceInvalidError();
        }
        if (source.status === "draft") {
          throw new GradeItemSourceInvalidError("Assessment must be published or archived");
        }
        sourceTitle = await findAssessmentTitle(tx, institutionId, source.id);
      }

      if (!policy.broad) {
        const isTa = await gradeItemRepository.lockCurrentTaForUpdate(
          tx,
          institutionId,
          subjectOfferingId,
          callerMembershipId,
        );
        if (!isTa) throw new GradeOfferingNotFoundError();
      }

      const itemCount = await gradeItemRepository.countItemsForOffering(tx, institutionId, subjectOfferingId);
      if (itemCount >= MAX_ITEMS_PER_OFFERING) {
        throw new GradeItemLimitReachedError();
      }

      let maxPoints: string;
      let sourceType: "manual" | "assessment";
      let sourceAssessmentId: string | null = null;
      if (request.sourceType === "manual") {
        maxPoints = toDbGradeString(request.maxPoints, { min: 0.01, max: MAX_GRADE_VALUE });
        sourceType = "manual";
      } else {
        const alreadyLinked = await existsLinkedItemForAssessment(tx, institutionId, request.sourceAssessmentId);
        if (alreadyLinked) throw new GradeSourceAlreadyLinkedError();
        derivedMaxPoints = await sumQuestionPoints(tx, institutionId, request.sourceAssessmentId);
        if (!derivedMaxPoints || parseHundredths(derivedMaxPoints) <= 0n) {
          throw new GradeItemSourceInvalidError();
        }
        const hasAttempts = await hasSubmittedAttempts(tx, institutionId, request.sourceAssessmentId);
        if (!hasAttempts) throw new GradeSyncSourceInvalidError();
        maxPoints = derivedMaxPoints;
        sourceType = "assessment";
        sourceAssessmentId = request.sourceAssessmentId;
      }

      const inserted = await insertItem(tx, institutionId, subjectOfferingId, request.name, sourceType, sourceAssessmentId, maxPoints, callerMembershipId);
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "grade_item.create",
          targetEntity: "grade_item",
          targetEntityId: inserted.id,
          targetLabel: request.name ?? null,
          metadata: gradeItemMetadata(request.name, Number(maxPoints)),
        });
      }
      return mapGradeItemWire(inserted, request.sourceType === "assessment" ? sourceTitle : null);
    });
  } catch (error) {
    mapPgError(error);
  }
}

async function insertItem(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  name: string,
  sourceType: "manual" | "assessment",
  sourceAssessmentId: string | null,
  maxPoints: string,
  callerMembershipId: string,
): Promise<GradeItemRow> {
  return gradeItemRepository.insert(db, {
    institution_id: institutionId,
    subject_offering_id: subjectOfferingId,
    name,
    source_type: sourceType,
    source_assessment_id: sourceAssessmentId,
    max_points: maxPoints,
    status: "draft",
    created_by_membership_id: callerMembershipId,
    updated_by_membership_id: callerMembershipId,
  });
}

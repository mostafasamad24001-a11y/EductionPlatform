import type { PermissionKey, PatchGradeItemRequest, ManagerGradeItem } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { gradeItemRepository, type GradeItemRow } from "./grade-item.repository.js";
import { findAssessmentTitle } from "./assessment-source.repository.js";
import { resolveGradeAccessPolicy } from "./grade-policy.js";
import { mapGradeItemWire } from "./grade-score.js";
import {
  GradeItemFrozenError,
  GradeItemHasEntriesError,
  GradeItemNotFoundError,
  GradeItemStateInvalidError,
  GradeOfferingNotFoundError,
} from "./grade-errors.js";
import * as notificationService from "../notification/notification.service.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { gradeItemMetadata } from "../audit-logs/audit-log.metadata.js";

type GradeItemStatus = "draft" | "released" | "archived";

/** Frozen lifecycle matrix: allowed source→target status transitions. */
const ALLOWED_TRANSITIONS: Record<GradeItemStatus, ReadonlySet<GradeItemStatus>> = {
  draft: new Set(["draft", "released", "archived"]),
  released: new Set(["released", "archived"]),
  archived: new Set(["archived"]),
};

/**
 * Shared write tx prelude for item-scoped mutations (lock order C):
 * Offering → GradeItem → TA. Returns nothing; throws on any violation.
 */
export async function lockItemWriteScope(
  db: DbExecutor,
  institutionId: string,
  itemId: string,
  callerMembershipId: string,
  policy: { broad: boolean },
): Promise<{ item: GradeItemRow }> {
  const nav = await gradeItemRepository.findById(db, institutionId, itemId);
  if (!nav) throw new GradeItemNotFoundError();
  const offering = await gradeItemRepository.lockOfferingForUpdate(db, institutionId, nav.subject_offering_id);
  if (!offering || offering.status !== "active") {
    throw new GradeOfferingNotFoundError();
  }
  const item = await gradeItemRepository.lockGradeItemForUpdate(db, institutionId, itemId);
  if (!item) throw new GradeItemNotFoundError();
  if (!policy.broad) {
    const isTa = await gradeItemRepository.lockCurrentTaForUpdate(
      db,
      institutionId,
      nav.subject_offering_id,
      callerMembershipId,
    );
    if (!isTa) throw new GradeOfferingNotFoundError();
  }
  return { item };
}

export async function patchGradeItem(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
  request: PatchGradeItemRequest,
  actor: ActorContext,
): Promise<ManagerGradeItem> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    const outcome = await db.transaction(async (tx) => {
      const { item } = await lockItemWriteScope(tx, institutionId, itemId, callerMembershipId, policy);
      const nextStatus = request.status;
      const wantRename = request.name !== undefined;

      if (nextStatus !== undefined && wantRename) {
        throw new GradeItemStateInvalidError();
      }

      if (item.status === "archived" && (wantRename || (nextStatus !== undefined && nextStatus !== "archived"))) {
        throw new GradeItemFrozenError();
      }

      const patch: { name?: string; status?: GradeItemStatus; updated_by_membership_id: string } = {
        updated_by_membership_id: callerMembershipId,
      };

      if (wantRename) {
        patch["name"] = request.name;
      }
      if (nextStatus !== undefined) {
        if (!ALLOWED_TRANSITIONS[item.status].has(nextStatus)) {
          throw new GradeItemStateInvalidError();
        }
        if (nextStatus !== item.status) {
          patch["status"] = nextStatus;
        }
      }

      if (patch["name"] === undefined && patch["status"] === undefined) {
        return { result: await mapItem(tx, institutionId, item), notificationContext: null };
      }

      const updated = await gradeItemRepository.update(tx, institutionId, itemId, patch);
      if (!updated) throw new GradeItemNotFoundError();
      const shouldNotify = request.status === "released" && item.status === "draft";
      const notificationContext = shouldNotify
        ? { institutionId, subjectOfferingId: item.subject_offering_id, gradeItemId: item.id, gradeItemName: item.name, actorMembershipId: callerMembershipId }
        : null;
      if (actor) {
        const label = (wantRename ? request.name : item.name) ?? null;
        await appendAuditEvent(tx, actor, {
          action: "grade_item.update",
          targetEntity: "grade_item",
          targetEntityId: itemId,
          targetLabel: label,
          metadata: gradeItemMetadata(label ?? undefined, Number(item.max_points)),
        });
      }
      return { result: await mapItem(tx, institutionId, updated), notificationContext };
    });
    if (outcome.notificationContext) {
      try { await notificationService.notifyGradeReleased(outcome.notificationContext); } catch { /* V1 best-effort */ }
    }
    return outcome.result;
  } catch (error) {
    mapPgError(error);
  }
}

export async function deleteGradeItem(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
  actor: ActorContext,
): Promise<void> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    await db.transaction(async (tx) => {
      const { item } = await lockItemWriteScope(tx, institutionId, itemId, callerMembershipId, policy);
      if (item.status !== "draft") {
        throw new GradeItemStateInvalidError();
      }
      if (await gradeItemRepository.hasEntries(tx, institutionId, itemId)) {
        throw new GradeItemHasEntriesError();
      }
      const deletedName = item.name;
      const deletedId = item.id;
      if (!(await gradeItemRepository.remove(tx, institutionId, itemId))) {
        throw new GradeItemNotFoundError();
      }
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "grade_item.delete",
          targetEntity: "grade_item",
          targetEntityId: deletedId,
          targetLabel: deletedName ?? null,
          metadata: gradeItemMetadata(deletedName ?? undefined, Number(item.max_points)),
        });
      }
    });
  } catch (error) {
    mapPgError(error);
  }
}

async function mapItem(db: DbExecutor, institutionId: string, row: GradeItemRow): Promise<ManagerGradeItem> {
  const title = await findAssessmentTitle(db, institutionId, row.source_assessment_id);
  return mapGradeItemWire(row, title);
}

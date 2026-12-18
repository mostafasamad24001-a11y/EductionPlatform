import type {
  PermissionKey,
  SaveSingleGradeRequest,
  BulkSaveGradeRequest,
  SingleGradeSaveResult,
  BulkGradeSaveResult,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { GradeItemRow } from "./grade-item.repository.js";
import {
  insertGradeEntry,
  lockEntriesForItemAndEnrollments,
  lockOfferingEnrollmentsForUpdate,
  updateGradeEntryPoints,
  type GradeEntryRow,
} from "./grade-entry.repository.js";
import { recordHistory } from "./grade-entry.history.js";
import { lockItemWriteScope } from "./grade-item.lifecycle.service.js";
import { resolveGradeAccessPolicy } from "./grade-policy.js";
import { mapGradeEntryWire, sameGradeValue, toDbGradeString } from "./grade-score.js";
import {
  GradeItemFrozenError,
  GradeOfferingNotFoundError,
} from "./grade-errors.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { gradeEntryMetadata, gradeEntryFeedbackMetadata } from "../audit-logs/audit-log.metadata.js";

export async function saveSingleGradeEntry(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
  offeringEnrollmentId: string,
  request: SaveSingleGradeRequest,
  actor: ActorContext,
): Promise<SingleGradeSaveResult> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    return await db.transaction(async (tx) => {
      // Lock order D: Offering → Item → TA → OE → existing Entry.
      const { item } = await lockItemWriteScope(tx, institutionId, itemId, callerMembershipId, policy);
      if (item.status === "archived") throw new GradeItemFrozenError();

      const oes = await lockOfferingEnrollmentsForUpdate(tx, institutionId, item.subject_offering_id, [offeringEnrollmentId]);
      if (oes.length === 0) throw new GradeOfferingNotFoundError();

      const locked = await lockEntriesForItemAndEnrollments(tx, institutionId, itemId, [offeringEnrollmentId]);
      const previous: GradeEntryRow | undefined = locked[0];

      if (request.points === null) {
        const result = await clearSingle(tx, item, offeringEnrollmentId, previous, callerMembershipId);
        if (actor && result.classification !== "unchanged") {
          await appendAuditEvent(tx, actor, {
            action: "grade_entry.save",
            targetEntity: "grade_entry",
            targetEntityId: previous!.id,
            targetLabel: item.name ?? null,
            metadata: {
              ...gradeEntryMetadata(item.id, offeringEnrollmentId),
              ...gradeEntryFeedbackMetadata(previous?.feedback ?? undefined),
            },
          });
        }
        return result;
      }

      const points = toDbGradeString(request.points, { min: 0, max: Number(item.max_points) });
      if (!previous) {
        const created = await insertGradeEntry(tx, {
          institution_id: institutionId,
          subject_offering_id: item.subject_offering_id,
          grade_item_id: item.id,
          offering_enrollment_id: offeringEnrollmentId,
          points,
          source_attempt_id: null,
          feedback: request.feedback ?? null,
          created_by_membership_id: callerMembershipId,
          updated_by_membership_id: callerMembershipId,
        });
        await recordHistory(tx, {
          item,
          offeringEnrollmentId,
          entryId: created.id,
          action: "created",
          origin: "manual",
          before: { points: null, source: null },
          after: { points, source: null },
          actorMembershipId: callerMembershipId,
        });
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "grade_entry.save",
            targetEntity: "grade_entry",
            targetEntityId: created.id,
            targetLabel: item.name ?? null,
            metadata: {
              ...gradeEntryMetadata(item.id, offeringEnrollmentId),
              ...gradeEntryFeedbackMetadata(request.feedback ?? undefined),
            },
          });
        }
        return { classification: "created", entry: mapGradeEntryWire(created) };
      }

      if (sameGradeValue(previous.points, points) && previous.source_attempt_id === null) {
        return { classification: "unchanged", entry: mapGradeEntryWire(previous) };
      }

      const updated = await updateGradeEntryPoints(tx, institutionId, previous.id, {
        points,
        source_attempt_id: null,
        feedback: request.feedback ?? null,
        updated_by_membership_id: callerMembershipId,
      });
      await recordHistory(tx, {
        item,
        offeringEnrollmentId,
        entryId: previous.id,
        action: "updated",
        origin: "manual",
        before: { points: previous.points, source: previous.source_attempt_id },
        after: { points, source: null },
        actorMembershipId: callerMembershipId,
      });
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "grade_entry.save",
          targetEntity: "grade_entry",
          targetEntityId: previous.id,
          targetLabel: item.name ?? null,
          metadata: {
            ...gradeEntryMetadata(item.id, offeringEnrollmentId),
            ...gradeEntryFeedbackMetadata(request.feedback ?? undefined),
          },
        });
      }
      return { classification: "updated", entry: mapGradeEntryWire(updated) };
    });
  } catch (error) {
    mapPgError(error);
  }
}

async function clearSingle(
  tx: DbExecutor,
  item: GradeItemRow,
  offeringEnrollmentId: string,
  previous: GradeEntryRow | undefined,
  callerMembershipId: string,
): Promise<SingleGradeSaveResult> {
  if (!previous) return { classification: "unchanged", entry: null };
  if (previous.points === null && previous.source_attempt_id === null) {
    return { classification: "unchanged", entry: mapGradeEntryWire(previous) };
  }
  const cleared = await updateGradeEntryPoints(tx, item.institution_id, previous.id, {
    points: null,
    source_attempt_id: null,
    feedback: null,
    updated_by_membership_id: callerMembershipId,
  });
  await recordHistory(tx, {
    item,
    offeringEnrollmentId,
    entryId: previous.id,
    action: "cleared",
    origin: "manual",
    before: { points: previous.points, source: previous.source_attempt_id },
    after: { points: null, source: null },
    actorMembershipId: callerMembershipId,
  });
  return { classification: "cleared", entry: mapGradeEntryWire(cleared) };
}

export async function saveBulkGradeEntries(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
  request: BulkSaveGradeRequest,
  actor: ActorContext,
): Promise<BulkGradeSaveResult> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    return await db.transaction(async (tx) => {
      // Lock order E: Offering → Item → TA → all OE (ASC) → existing entries.
      const { item } = await lockItemWriteScope(tx, institutionId, itemId, callerMembershipId, policy);
      if (item.status === "archived") throw new GradeItemFrozenError();

      const lastByOe = new Map<string, number | null>();
      for (const row of request.entries) lastByOe.set(row.offeringEnrollmentId, row.points);
      const oeIds = [...lastByOe.keys()].sort();

      const lockedOes = await lockOfferingEnrollmentsForUpdate(tx, institutionId, item.subject_offering_id, oeIds);
      if (lockedOes.length !== oeIds.length) throw new GradeOfferingNotFoundError();

      const lockedEntries = await lockEntriesForItemAndEnrollments(tx, institutionId, itemId, oeIds);
      const existingByOe = new Map(lockedEntries.map((r) => [r.offering_enrollment_id, r]));

      const result: BulkGradeSaveResult = { created: [], updated: [], cleared: [], unchanged: [] };
      for (const oeId of oeIds) {
        const pointsValue = lastByOe.get(oeId)!;
        const previous = existingByOe.get(oeId);

        if (pointsValue === null) {
          if (previous && (previous.points !== null || previous.source_attempt_id !== null)) {
            const cleared = await updateGradeEntryPoints(tx, institutionId, previous.id, {
              points: null,
              source_attempt_id: null,
              feedback: null,
              updated_by_membership_id: callerMembershipId,
            });
            await recordHistory(tx, {
              item,
              offeringEnrollmentId: oeId,
              entryId: previous.id,
              action: "cleared",
              origin: "manual",
              before: { points: previous.points, source: previous.source_attempt_id },
              after: { points: null, source: null },
              actorMembershipId: callerMembershipId,
            });
            result.cleared.push(cleared.id);
          } else if (previous) {
            result.unchanged.push(previous.id);
          }
          continue;
        }

        const points = toDbGradeString(pointsValue, { min: 0, max: Number(item.max_points) });

        if (!previous) {
          const created = await insertGradeEntry(tx, {
            institution_id: institutionId,
            subject_offering_id: item.subject_offering_id,
            grade_item_id: item.id,
            offering_enrollment_id: oeId,
            points,
            source_attempt_id: null,
            created_by_membership_id: callerMembershipId,
            updated_by_membership_id: callerMembershipId,
          });
          await recordHistory(tx, {
            item,
            offeringEnrollmentId: oeId,
            entryId: created.id,
            action: "created",
            origin: "manual",
            before: { points: null, source: null },
            after: { points, source: null },
            actorMembershipId: callerMembershipId,
          });
          result.created.push(created.id);
        } else if (!sameGradeValue(previous.points, points) || previous.source_attempt_id !== null) {
          const updated = await updateGradeEntryPoints(tx, institutionId, previous.id, {
            points,
            source_attempt_id: null,
            feedback: previous.feedback ?? null,
            updated_by_membership_id: callerMembershipId,
          });
          await recordHistory(tx, {
            item,
            offeringEnrollmentId: oeId,
            entryId: previous.id,
            action: "updated",
            origin: "manual",
            before: { points: previous.points, source: previous.source_attempt_id },
            after: { points, source: null },
            actorMembershipId: callerMembershipId,
          });
          result.updated.push(updated.id);
        } else {
          result.unchanged.push(previous.id);
        }
      }
      if (actor && (result.created.length > 0 || result.updated.length > 0 || result.cleared.length > 0)) {
        await appendAuditEvent(tx, actor, {
          action: "grade_entry.update",
          targetEntity: "grade_entry",
          targetEntityId: result.updated[0] ?? result.created[0] ?? result.cleared[0]!,
          targetLabel: item.name ?? null,
          metadata: gradeEntryMetadata(item.id),
        });
      }
      return result;
    });
  } catch (error) {
    mapPgError(error);
  }
}
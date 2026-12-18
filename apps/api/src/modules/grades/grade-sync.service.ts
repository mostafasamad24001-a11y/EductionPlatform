import { and, eq } from "drizzle-orm";
import type {
  PermissionKey,
  GradeSyncResult,
  GradeSyncItem,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { grade_entries } from "@education-template/database/schema";
import {
  findEntriesForItemAndEnrollments,
  updateGradeEntryPoints,
  type GradeEntryRow,
} from "./grade-entry.repository.js";
import { listWinningSubmittedAttempts, type SyncAttemptRow } from "./grade-sync.repository.js";
import { insertHistoryRow } from "./grade-history.repository.js";
import { lockItemWriteScope } from "./grade-item.lifecycle.service.js";
import { resolveGradeAccessPolicy } from "./grade-policy.js";
import { parseHundredths, sameGradeValue } from "./grade-score.js";
import { GradeItemFrozenError, GradeSyncSourceInvalidError } from "./grade-errors.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { gradeItemMetadata } from "../audit-logs/audit-log.metadata.js";

/**
 * Assessment-linked sync. Winners are computed under the item + offering locks
 * (sync lock order: SubjectOffering → GradeItem → TA). Each winner is applied
 * with an atomic INSERT ... ON CONFLICT over the frozen composite key, so a
 * concurrent sync serializes on the unique index instead of deadlocking.
 */
export async function syncGradeItemEntries(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
  actor: ActorContext,
): Promise<GradeSyncResult> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    return await db.transaction(async (tx) => {
      const { item } = await lockItemWriteScope(tx, institutionId, itemId, callerMembershipId, policy);
      if (item.status === "archived") throw new GradeItemFrozenError();
      if (item.source_type !== "assessment" || !item.source_assessment_id) {
        throw new GradeSyncSourceInvalidError();
      }

      const winners = await listWinningSubmittedAttempts(tx, institutionId, item.source_assessment_id);
      if (winners.length === 0) throw new GradeSyncSourceInvalidError();

      const itemMax = parseHundredths(item.max_points);
      for (const winner of winners) {
        if (parseHundredths(winner.max_score) !== itemMax) {
          throw new GradeSyncSourceInvalidError();
        }
      }

      const winnerOeIds = [...new Set(winners.map((w) => w.offering_enrollment_id))].sort();
      const existingByOe = new Map(
        (await findEntriesForItemAndEnrollments(tx, institutionId, itemId, winnerOeIds)).map((r) => [
          r.offering_enrollment_id,
          r,
        ]),
      );

      const result: GradeSyncResult = { created: [], updated: [], unchanged: [] };
      for (const winner of winners) {
        await applyWinner(tx, item, winner, existingByOe, result, callerMembershipId);
      }
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "grade_item.sync",
          targetEntity: "grade_item",
          targetEntityId: item.id,
          targetLabel: item.name ?? null,
          metadata: gradeItemMetadata(item.name ?? undefined, Number(item.max_points)),
        });
      }
      return result;
    });
  } catch (error) {
    mapPgError(error);
  }
}

async function applyWinner(
  tx: DbExecutor,
  item: { id: string; institution_id: string; subject_offering_id: string; max_points: string },
  winner: SyncAttemptRow,
  existingByOe: Map<string, GradeEntryRow>,
  result: GradeSyncResult,
  callerMembershipId: string,
): Promise<void> {
  const points = winner.score;
  const sourceAttemptId = winner.id;
  const before = existingByOe.get(winner.offering_enrollment_id);

  if (before) {
    if (sameGradeValue(before.points, points) && before.source_attempt_id === sourceAttemptId) {
      result.unchanged.push(toSyncItem(winner, before.id, points, sourceAttemptId));
      return;
    }
    const updated = await updateGradeEntryPoints(tx, item.institution_id, before.id, {
      points,
      source_attempt_id: sourceAttemptId,
      feedback: before.feedback ?? null,
      updated_by_membership_id: callerMembershipId,
    });
    await insertHistoryRow(tx, {
      institution_id: item.institution_id,
      subject_offering_id: item.subject_offering_id,
      grade_item_id: item.id,
      offering_enrollment_id: winner.offering_enrollment_id,
      grade_entry_id: before.id,
      action: "updated",
      change_origin: "assessment_sync",
      points_before: before.points,
      points_after: points,
      source_attempt_id_before: before.source_attempt_id,
      source_attempt_id_after: sourceAttemptId,
      actor_membership_id: callerMembershipId,
    });
    result.updated.push(toSyncItem(winner, updated.id, points, sourceAttemptId));
    return;
  }

  const inserted = await tx
    .insert(grade_entries)
    .values({
      institution_id: item.institution_id,
      subject_offering_id: item.subject_offering_id,
      grade_item_id: item.id,
      offering_enrollment_id: winner.offering_enrollment_id,
      points,
      source_attempt_id: sourceAttemptId,
      created_by_membership_id: callerMembershipId,
      updated_by_membership_id: callerMembershipId,
    })
    .onConflictDoNothing({
      target: [
        grade_entries.institution_id,
        grade_entries.subject_offering_id,
        grade_entries.grade_item_id,
        grade_entries.offering_enrollment_id,
      ],
    })
    .returning();
  const created = inserted[0] as unknown as GradeEntryRow | undefined;

  if (created) {
    await insertHistoryRow(tx, {
      institution_id: item.institution_id,
      subject_offering_id: item.subject_offering_id,
      grade_item_id: item.id,
      offering_enrollment_id: winner.offering_enrollment_id,
      grade_entry_id: created.id,
      action: "created",
      change_origin: "assessment_sync",
      points_before: null,
      points_after: points,
      source_attempt_id_before: null,
      source_attempt_id_after: sourceAttemptId,
      actor_membership_id: callerMembershipId,
    });
    result.created.push(toSyncItem(winner, created.id, points, sourceAttemptId));
    existingByOe.set(winner.offering_enrollment_id, created);
    return;
  }

  // Lost a concurrent sync race: the row now exists with identical values.
  const rows = await tx
    .select()
    .from(grade_entries)
    .where(
      and(
        eq(grade_entries.institution_id, item.institution_id),
        eq(grade_entries.grade_item_id, item.id),
        eq(grade_entries.offering_enrollment_id, winner.offering_enrollment_id),
      ),
    )
    .limit(1);
  const raced = rows[0] as unknown as GradeEntryRow;
  if (sameGradeValue(raced.points, points) && raced.source_attempt_id === sourceAttemptId) {
    result.unchanged.push(toSyncItem(winner, raced.id, points, sourceAttemptId));
    return;
  }
  const restored = await updateGradeEntryPoints(tx, item.institution_id, raced.id, {
    points,
    source_attempt_id: sourceAttemptId,
    feedback: raced.feedback ?? null,
    updated_by_membership_id: callerMembershipId,
  });
  await insertHistoryRow(tx, {
    institution_id: item.institution_id,
    subject_offering_id: item.subject_offering_id,
    grade_item_id: item.id,
    offering_enrollment_id: winner.offering_enrollment_id,
    grade_entry_id: raced.id,
    action: "updated",
    change_origin: "assessment_sync",
    points_before: raced.points,
    points_after: points,
    source_attempt_id_before: raced.source_attempt_id,
    source_attempt_id_after: sourceAttemptId,
    actor_membership_id: callerMembershipId,
  });
  result.updated.push(toSyncItem(winner, restored.id, points, sourceAttemptId));
}

function toSyncItem(winner: SyncAttemptRow, entryId: string, points: string, sourceAttemptId: string): GradeSyncItem {
  return {
    offeringEnrollmentId: winner.offering_enrollment_id,
    gradeEntryId: entryId,
    sourceAttemptId,
    points: Number(parseHundredths(points)) / 100,
  };
}

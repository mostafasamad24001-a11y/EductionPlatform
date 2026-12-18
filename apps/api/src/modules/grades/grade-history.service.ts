import type { PermissionKey, GradeHistoryResponse } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { findIdentitySummaries } from "../assessments/assessment.repository.identity.js";
import { gradeItemRepository } from "./grade-item.repository.js";
import { listHistoryForItem } from "./grade-history.repository.js";
import { resolveGradeAccessPolicy } from "./grade-policy.js";
import { dbGradeToNumber, toIsoTimestamp } from "./grade-score.js";
import { GradeItemNotFoundError, GradeOfferingNotFoundError } from "./grade-errors.js";

export interface GradeHistoryQuery {
  offeringEnrollmentId?: string;
  limit: number;
  offset: number;
}

export async function listGradeItemHistory(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
  query: GradeHistoryQuery,
): Promise<GradeHistoryResponse> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    const item = await gradeItemRepository.findById(db, institutionId, itemId);
    if (!item) throw new GradeItemNotFoundError();
    if (!policy.broad) {
      const isTa = await gradeItemRepository.existsCurrentTaAssignment(db, institutionId, item.subject_offering_id, callerMembershipId);
      if (!isTa) throw new GradeOfferingNotFoundError();
    }

    const rows = await listHistoryForItem(db, institutionId, itemId, query.offeringEnrollmentId, query.limit + 1, query.offset);
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;

    const actorIds = [...new Set(page.map((r) => r.actor_membership_id))];
    const identities = await findIdentitySummaries(db, institutionId, actorIds);

    return {
      history: page.map((r) => ({
        id: r.id,
        gradeEntryId: r.grade_entry_id,
        action: r.action,
        changeOrigin: r.change_origin,
        pointsBefore: dbGradeToNumber(r.points_before),
        pointsAfter: dbGradeToNumber(r.points_after),
        sourceAttemptIdBefore: r.source_attempt_id_before,
        sourceAttemptIdAfter: r.source_attempt_id_after,
        actor: {
          institutionMembershipId: r.actor_membership_id,
          displayName: identities.get(r.actor_membership_id)?.display_name ?? "",
          avatarUrl: identities.get(r.actor_membership_id)?.avatar_url ?? null,
        },
        occurredAt: toIsoTimestamp(r.occurred_at),
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}
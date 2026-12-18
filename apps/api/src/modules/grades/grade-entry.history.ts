import type { GradeItemRow } from "./grade-item.repository.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { insertHistoryRow } from "./grade-history.repository.js";

export interface ChangeFacts {
  points: string | null;
  source: string | null;
}

export interface HistoryDraft {
  item: GradeItemRow;
  offeringEnrollmentId: string;
  entryId: string;
  action: "created" | "updated" | "cleared";
  origin: "manual" | "assessment_sync";
  before: ChangeFacts;
  after: ChangeFacts;
  actorMembershipId: string;
}

/** Append exactly one immutable history row per material entry change. */
export async function recordHistory(db: DbExecutor, draft: HistoryDraft): Promise<void> {
  await insertHistoryRow(db, {
    institution_id: draft.item.institution_id,
    subject_offering_id: draft.item.subject_offering_id,
    grade_item_id: draft.item.id,
    offering_enrollment_id: draft.offeringEnrollmentId,
    grade_entry_id: draft.entryId,
    action: draft.action,
    change_origin: draft.origin,
    points_before: draft.before.points,
    points_after: draft.after.points,
    source_attempt_id_before: draft.before.source ?? null,
    source_attempt_id_after: draft.after.source ?? null,
    actor_membership_id: draft.actorMembershipId,
  });
}


import { getDb } from "../../lib/db/database.js";
import type { AssignmentOfferingDiscoveryQuery, CreateAssignmentRequest, ListAssignmentsQuery,
  PatchAssignmentRequest } from "@education-template/shared";
import type { AssignmentAccessPolicy } from "./assignment-policy.js";
import { assignmentRepository } from "./assignment.repository.js";
import { assignmentListRepository } from "./assignment-list.repository.js";
import { assignmentDiscoveryRepository } from "./assignment-discovery.repository.js";
import { AssignmentHasSubmissionsError, AssignmentInvalidStateError, AssignmentNotFoundError } from "./assignment-errors.js";
import { ConflictError, SubjectOfferingNotFoundError } from "../../lib/errors/app-errors.js";
import { managerDetail, managerSummary, offeringSummary } from "./assignment-response.js";
import { toDate, validateDeadlines } from "./assignment-time.js";
import * as notificationService from "../notification/notification.service.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assignmentMetadata } from "../audit-logs/audit-log.metadata.js";

function sameDate(a: Date | null, b: Date | null) { return a?.getTime() === b?.getTime(); }
async function lockScope(tx: Parameters<typeof assignmentRepository.lockOffering>[0], institutionId: string,
  offeringId: string, policy: AssignmentAccessPolicy, active: boolean, targetNotFound = false) {
  const offering = await assignmentRepository.lockOffering(tx, institutionId, offeringId);
  if (!offering) throw targetNotFound ? new SubjectOfferingNotFoundError() : new AssignmentNotFoundError();
  if (active && [offering.offeringStatus, offering.subjectStatus, offering.termStatus,
    offering.yearStatus, offering.cohortStatus].some((status) => status !== "active")) {
    throw new ConflictError("Assignment cannot reference an inactive academic chain", "ACADEMIC_ARCHIVED_PARENT");
  }
  if (!policy.broad && !await assignmentRepository.lockTeachingAssignment(tx, institutionId, offeringId,
    policy.callerMembershipId)) throw targetNotFound ? new SubjectOfferingNotFoundError() : new AssignmentNotFoundError();
  return offering;
}

export const assignmentManagementService = {
  async discovery(institutionId: string, policy: AssignmentAccessPolicy, query: AssignmentOfferingDiscoveryQuery) {
    const rows = await assignmentDiscoveryRepository.list(getDb(), institutionId, policy, query);
    return { offerings: rows.slice(0, query.limit).map(offeringSummary), institutionTimezone: rows[0]?.timezone ??
      await this.timezone(institutionId), limit: query.limit, offset: query.offset, hasMore: rows.length > query.limit };
  },
  async timezone(institutionId: string): Promise<string> {
    const rows = await getDb().execute<{ timezone: string }>(
      // Value is always bound by Drizzle.
      (await import("drizzle-orm")).sql`SELECT timezone FROM institutions WHERE id=${institutionId}`);
    return rows[0]?.timezone ?? "UTC";
  },
  async list(institutionId: string, policy: AssignmentAccessPolicy, query: ListAssignmentsQuery) {
    const now = new Date(); const rows = await assignmentListRepository.managerList(getDb(), institutionId, policy, query);
    return { assignments: rows.slice(0, query.limit).map((row) => managerSummary(row, now)),
      institutionTimezone: rows[0]?.timezone ?? await this.timezone(institutionId),
      limit: query.limit, offset: query.offset, hasMore: rows.length > query.limit };
  },
  async get(institutionId: string, id: string, policy: AssignmentAccessPolicy) {
    const row = await assignmentRepository.getContext(getDb(), institutionId, id, policy);
    if (!row) throw new AssignmentNotFoundError();
    return managerDetail(row, new Date());
  },
  async create(institutionId: string, policy: AssignmentAccessPolicy, input: CreateAssignmentRequest,
    actor: ActorContext) {
    const db = getDb(); const now = new Date();
    return db.transaction(async (tx) => {
      await lockScope(tx, institutionId, input.subjectOfferingId, policy, true, true);
      const opensAt = toDate(input.opensAt) ?? null; const dueAt = toDate(input.dueAt) ?? null;
      const closesAt = toDate(input.closesAt) ?? null; validateDeadlines(opensAt, dueAt, closesAt);
      const id = await assignmentRepository.create(tx, { institution_id: institutionId,
        subject_offering_id: input.subjectOfferingId, title: input.title, instructions: input.instructions ?? null,
        opens_at: opensAt, due_at: dueAt, closes_at: closesAt, created_by_membership_id: policy.callerMembershipId,
        updated_by_membership_id: policy.callerMembershipId, created_at: now, updated_at: now });
      const row = await assignmentRepository.getContext(tx, institutionId, id, policy);
      if (!row) throw new AssignmentNotFoundError();
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assignment.create",
          targetEntity: "assignment",
          targetEntityId: id,
          targetLabel: input.title,
          metadata: assignmentMetadata(input.title),
        });
      }
      return managerDetail(row, now);
    });
  },
  async patch(institutionId: string, id: string, policy: AssignmentAccessPolicy, input: PatchAssignmentRequest,
    actor: ActorContext) {
    const db = getDb(); const now = new Date();
    const outcome = await db.transaction(async (tx) => {
      const initial = await assignmentRepository.getContext(tx, institutionId, id, policy);
      if (!initial) throw new AssignmentNotFoundError();
      const publishing = input.status === "published";
      await lockScope(tx, institutionId, initial.subjectOfferingId, policy, publishing);
      const row = await assignmentRepository.getContext(tx, institutionId, id, policy, true);
      if (!row) throw new AssignmentNotFoundError();
      if (row.status === "archived") throw new AssignmentInvalidStateError();
      if (input.status === "published" && row.status !== "draft") throw new AssignmentInvalidStateError();
      if (input.status === "archived" && row.status !== "published") throw new AssignmentInvalidStateError();
      if (row.status === "published" && input.opensAt !== undefined) throw new AssignmentInvalidStateError();
      const title = input.title ?? row.title; const instructions = input.instructions !== undefined ? input.instructions : row.instructions;
      const opensAt = input.opensAt !== undefined ? toDate(input.opensAt)! : row.opensAt;
      const dueAt = input.dueAt !== undefined ? toDate(input.dueAt)! : row.dueAt;
      const closesAt = input.closesAt !== undefined ? toDate(input.closesAt)! : row.closesAt;
      const status = input.status ?? row.status; validateDeadlines(opensAt, dueAt, closesAt);
      if (status === "published" && input.status === "published" && closesAt && now >= closesAt) throw new AssignmentInvalidStateError();
      const unchanged = title === row.title && instructions === row.instructions && status === row.status &&
        sameDate(opensAt, row.opensAt) && sameDate(dueAt, row.dueAt) && sameDate(closesAt, row.closesAt);
      if (!unchanged) await assignmentRepository.update(tx, institutionId, id, { title, instructions, status,
        opens_at: opensAt, due_at: dueAt, closes_at: closesAt, updated_by_membership_id: policy.callerMembershipId,
        updated_at: now });
      const result = await assignmentRepository.getContext(tx, institutionId, id, policy);
      if (!result) throw new AssignmentNotFoundError();
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assignment.update",
          targetEntity: "assignment",
          targetEntityId: id,
          targetLabel: title,
          metadata: assignmentMetadata(title),
        });
      }
      const shouldNotify = input.status === "published" && row.status === "draft";
      const notificationContext = shouldNotify
        ? { institutionId, subjectOfferingId: row.subjectOfferingId, assignmentId: row.assignmentId, assignmentTitle: row.title, actorMembershipId: policy.callerMembershipId }
        : null;
      return { result: managerDetail(result, now), notificationContext };
    });
    if (outcome.notificationContext) {
      try { await notificationService.notifyAssignmentPublished(outcome.notificationContext); } catch { /* V1 best-effort */ }
    }
    return outcome.result;
  },
  async remove(institutionId: string, id: string, policy: AssignmentAccessPolicy, actor: ActorContext) {
    const db = getDb(); await db.transaction(async (tx) => {
      const initial = await assignmentRepository.getContext(tx, institutionId, id, policy);
      if (!initial) throw new AssignmentNotFoundError();
      await lockScope(tx, institutionId, initial.subjectOfferingId, policy, false);
      const row = await assignmentRepository.getContext(tx, institutionId, id, policy, true);
      if (!row) throw new AssignmentNotFoundError();
      if (row.status !== "draft") throw new AssignmentInvalidStateError();
      if (await assignmentRepository.hasSubmissions(tx, institutionId, id)) throw new AssignmentHasSubmissionsError();
      const deletedTitle = row.title;
      await assignmentRepository.remove(tx, institutionId, id);
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assignment.delete",
          targetEntity: "assignment",
          targetEntityId: id,
          targetLabel: deletedTitle,
          metadata: assignmentMetadata(deletedTitle),
        });
      }
    });
  },
};

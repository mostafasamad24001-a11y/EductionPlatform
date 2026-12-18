import { getDb } from "../../lib/db/database.js";
import type {
  AttendanceRosterResponse, AttendanceStatus, ListAttendanceRosterQuery,
  ListMyAttendanceQuery, MyAttendanceResponse, UpdateAttendanceRequest, UpdateAttendanceResponse,
} from "@education-template/shared";
import type { NewAttendanceRecord } from "@education-template/database";
import type { AttendanceAccessPolicy } from "./attendance.policy.js";
import { attendanceRepository } from "./attendance.repository.js";
import {
  AttendanceEnrollmentNotEligibleError, AttendanceSessionCancelledError,
  AttendanceSessionNotFoundError,
} from "./attendance-errors.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { attendanceMetadata } from "../audit-logs/audit-log.metadata.js";
import { syncForEnrollmentIds } from "./attendance-alert.service.js";
import { iso } from "../../lib/timezone.js";

function sessionResponse(session: NonNullable<Awaited<ReturnType<typeof attendanceRepository.findSession>>>) {
  return {
    id: session.id, date: session.date, startTime: session.startTime, endTime: session.endTime,
    status: session.status, subject: { id: session.subjectId, name: session.subjectName, code: session.subjectCode },
    cohort: { id: session.cohortId, name: session.cohortName },
    sessionType: session.sessionTypeId ? { id: session.sessionTypeId, name: session.sessionTypeName!,
      code: session.sessionTypeCode, status: session.sessionTypeStatus! } : null,
  };
}

function normalizeTime(value: string): string { return value.slice(0, 5); }

export const attendanceService = {
  async roster(institutionId: string, sessionId: string, policy: AttendanceAccessPolicy,
    query: ListAttendanceRosterQuery): Promise<AttendanceRosterResponse> {
    const db = getDb();
    const session = await attendanceRepository.findSession(db, institutionId, sessionId,
      policy.callerMembershipId, policy.broad);
    if (!session) throw new AttendanceSessionNotFoundError();
    const rows = await attendanceRepository.listRoster(db, institutionId, sessionId,
      session.subjectOfferingId, query.limit, query.offset);
    const page = rows.slice(0, query.limit);
    return {
      session: sessionResponse(session),
      entries: page.map((row) => {
        if (row.attendanceStatus && !row.recorderMembershipId) {
          throw new Error("Marked attendance row has no recorder identity");
        }
        return {
          offeringEnrollmentId: row.offeringEnrollmentId,
          student: { membershipId: row.membershipId, displayName: row.displayName, avatarUrl: row.avatarUrl },
          eligibility: row.eligibility, status: row.attendanceStatus,
          recordedBy: row.recorderMembershipId ? { membershipId: row.recorderMembershipId,
            displayName: row.recorderDisplayName, avatarUrl: row.recorderAvatarUrl } : null,
          createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
        };
      }),
      limit: query.limit, offset: query.offset, hasMore: rows.length > query.limit,
      canWrite: session.status === "scheduled",
    };
  },

  async update(institutionId: string, sessionId: string, policy: AttendanceAccessPolicy,
    input: UpdateAttendanceRequest, actor: ActorContext): Promise<UpdateAttendanceResponse> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const session = await attendanceRepository.lockSession(tx, institutionId, sessionId,
        policy.callerMembershipId, policy.broad);
      if (!session) throw new AttendanceSessionNotFoundError();
      if (session.status === "cancelled") throw new AttendanceSessionCancelledError();
      const sorted = [...input.entries].sort((a, b) => a.offeringEnrollmentId.localeCompare(b.offeringEnrollmentId));
      const ids = sorted.map((entry) => entry.offeringEnrollmentId);
      const eligible = await attendanceRepository.lockEligibleEnrollments(tx, institutionId,
        session.subjectOfferingId, ids);
      if (eligible.length !== ids.length || eligible.some((id, index) => id !== ids[index])) {
        throw new AttendanceEnrollmentNotEligibleError();
      }
      const existingRows = await attendanceRepository.existingForEntries(tx, institutionId, sessionId, ids);
      const existing = new Map(existingRows.map((row) => [row.offering_enrollment_id, row]));
      const changed: Array<{ offeringEnrollmentId: string; status: AttendanceStatus }> = [];
      const clearedOfferingEnrollmentIds: string[] = [];
      const unchangedOfferingEnrollmentIds: string[] = [];
      const inserts: NewAttendanceRecord[] = [];
      const updates = new Map<AttendanceStatus, string[]>();
      const clears: string[] = [];
      for (const entry of sorted) {
        const current = existing.get(entry.offeringEnrollmentId);
        if (entry.status === null) {
          if (current) { clears.push(entry.offeringEnrollmentId); clearedOfferingEnrollmentIds.push(entry.offeringEnrollmentId); }
          else unchangedOfferingEnrollmentIds.push(entry.offeringEnrollmentId);
        } else if (!current) {
          inserts.push({ institution_id: institutionId, subject_offering_id: session.subjectOfferingId,
            scheduled_session_id: sessionId, offering_enrollment_id: entry.offeringEnrollmentId,
            status: entry.status, recorded_by_membership_id: policy.callerMembershipId,
            created_at: new Date(), updated_at: new Date() });
          changed.push({ offeringEnrollmentId: entry.offeringEnrollmentId, status: entry.status });
        } else if (current.status === entry.status) {
          unchangedOfferingEnrollmentIds.push(entry.offeringEnrollmentId);
        } else {
          updates.set(entry.status, [...(updates.get(entry.status) ?? []), entry.offeringEnrollmentId]);
          changed.push({ offeringEnrollmentId: entry.offeringEnrollmentId, status: entry.status });
        }
      }
      await attendanceRepository.insertMany(tx, inserts);
      for (const [status, updateIds] of updates) {
        await attendanceRepository.updateStatus(tx, institutionId, sessionId, updateIds, status,
          policy.callerMembershipId);
      }
      await attendanceRepository.clear(tx, institutionId, sessionId, clears);
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "attendance.record",
          targetEntity: "attendance_record",
          targetEntityId: sessionId,
          targetLabel: null,
          metadata: attendanceMetadata(sessionId),
        });
      }
      // Phase 8 Prompt 3 — attendance-mutation trigger. The alert lifecycle
      // runs INSIDE the mutation transaction (atomic with it) and only for
      // students whose records actually changed or were cleared. Unchanged
      // entries and every read/GET path never reach this code.
      const affectedOfferingEnrollmentIds = [
        ...changed.map((entry) => entry.offeringEnrollmentId),
        ...clearedOfferingEnrollmentIds,
      ];
      if (affectedOfferingEnrollmentIds.length > 0) {
        await syncForEnrollmentIds(tx, institutionId, affectedOfferingEnrollmentIds, policy.callerMembershipId);
      }
      return { changed, clearedOfferingEnrollmentIds, unchangedOfferingEnrollmentIds };
    });
  },

  async ownHistory(institutionId: string, membershipId: string,
    query: ListMyAttendanceQuery): Promise<MyAttendanceResponse> {
    const rows = await attendanceRepository.listOwn(getDb(), institutionId, membershipId, query);
    return { attendance: rows.slice(0, query.limit).map((row) => ({ id: row.id,
      status: row.attendanceStatus, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
      session: { id: row.sessionId, date: row.date, startTime: normalizeTime(row.startTime),
        endTime: normalizeTime(row.endTime), status: row.sessionStatus,
        subject: { id: row.subjectId, name: row.subjectName, code: row.subjectCode },
        sessionType: row.sessionTypeId ? { id: row.sessionTypeId, name: row.sessionTypeName!,
          code: row.sessionTypeCode, status: row.sessionTypeStatus! } : null } })),
      limit: query.limit, offset: query.offset, hasMore: rows.length > query.limit };
  },
};

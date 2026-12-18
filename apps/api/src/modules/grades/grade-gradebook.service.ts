import type {
  PermissionKey,
  ManagerGradeOfferingSummary,
  ManagerGradebookDetail,
  ManagerGradeItem,
  GradeRosterRow,
  ManagerGradeEntry,
  StudentGradesOfferingSummary,
  StudentGradesListResponse,
  StudentGradebookDetail,
  StudentGradeItem,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import type { GradeItemRow } from "./grade-item.repository.js";
import { gradeItemRepository } from "./grade-item.repository.js";
import { listAssessmentTitles } from "./assessment-source.repository.js";
import {
  findOfferingSummary,
  findStudentEnrollment,
  listManagerOfferings,
  listRosterRows,
  listStudentOfferings,
  loadGradebookData,
  type GradebookData,
} from "./grade-roster.repository.js";
import { listEntriesForItem, type GradeEntryRow } from "./grade-entry.repository.js";
import { resolveGradeAccessPolicy } from "./grade-policy.js";
import { computeReleasedStudentSummary, computeOverall, dbGradeToNumber, mapGradeEntryWire, mapGradeItemWire, percentageOf } from "./grade-score.js";
import { GradeItemNotFoundError, GradeOfferingNotFoundError } from "./grade-errors.js";

export interface GradeListQuery {
  limit: number;
  offset: number;
}

export interface RosterPageQuery {
  limit: number;
  offset: number;
}

export async function listManagerOfferingsService(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  query: GradeListQuery,
): Promise<ManagerGradeOfferingSummary[]> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  const rows = await listManagerOfferings(db, institutionId, callerMembershipId, policy.broad, query.limit + 1, query.offset);
  const page = rows.length > query.limit ? rows.slice(0, query.limit) : rows;
  return page.map((r) => ({
    subjectOfferingId: r.offering_id,
    subjectName: r.subject_name,
    termName: r.term_name ?? "",
    offeringStatus: r.offering_status,
  }));
}

export async function getManagerGradebook(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  rosterQuery: RosterPageQuery,
): Promise<ManagerGradebookDetail> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  try {
    const offering = await findOfferingSummary(db, institutionId, subjectOfferingId);
    if (!offering) throw new GradeOfferingNotFoundError();
    if (!policy.broad) {
      const isTa = await gradeItemRepository.existsCurrentTaAssignment(db, institutionId, subjectOfferingId, callerMembershipId);
      if (!isTa) throw new GradeOfferingNotFoundError();
    }
    const gradebook = await loadGradebookData(db, institutionId, subjectOfferingId);
    const titles = await listAssessmentTitles(
      db,
      institutionId,
      gradebook.items.filter((i) => i.source_type === "assessment").map((i) => i.source_assessment_id as string),
    );
    const items = gradebook.items.map((i) => mapGradeItemWire(i, titles.get(i.source_assessment_id as string) ?? null));

    const roster = await listRosterRows(db, institutionId, subjectOfferingId, rosterQuery.limit + 1, rosterQuery.offset);
    const hasMore = roster.length > rosterQuery.limit;
    const page = hasMore ? roster.slice(0, rosterQuery.limit) : roster;
    const rows = page.map((r) => buildRosterRow(gradebook, r.offering_enrollment_id, r));

    return {
      subjectOfferingId: offering.offering_id,
      subjectName: offering.subject_name,
      termName: offering.term_name ?? "",
      offeringStatus: offering.offering_status,
      items,
      roster: { rows, limit: rosterQuery.limit, offset: rosterQuery.offset, hasMore },
    };
  } catch (error) {
    mapPgError(error);
  }
}

export async function getManagerGradeItem(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
): Promise<ManagerGradeItem> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  const item = await gradeItemRepository.findById(db, institutionId, itemId);
  if (!item) throw new GradeItemNotFoundError();
  if (!policy.broad) {
    const isTa = await gradeItemRepository.existsCurrentTaAssignment(db, institutionId, item.subject_offering_id, callerMembershipId);
    if (!isTa) throw new GradeOfferingNotFoundError();
  }
  const title = await listAssessmentTitles(
    db,
    institutionId,
    item.source_assessment_id ? [item.source_assessment_id] : [],
  );
  return mapGradeItemWire(item, title.get(item.source_assessment_id as string) ?? null);
}

export async function listItemEntryValues(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  itemId: string,
): Promise<{ entries: ManagerGradeEntry[] }> {
  const db = getDb();
  const policy = resolveGradeAccessPolicy(callerMembershipId, permissions);
  const item = await gradeItemRepository.findById(db, institutionId, itemId);
  if (!item) throw new GradeItemNotFoundError();
  if (!policy.broad) {
    const isTa = await gradeItemRepository.existsCurrentTaAssignment(db, institutionId, item.subject_offering_id, callerMembershipId);
    if (!isTa) throw new GradeOfferingNotFoundError();
  }
  const entries = await listEntriesForItem(db, institutionId, itemId);
  return { entries: entries.map(mapGradeEntryWire) };
}

export async function listStudentGradesService(
  institutionId: string,
  callerMembershipId: string,
  query: GradeListQuery,
): Promise<StudentGradesListResponse> {
  const db = getDb();
  const rows = await listStudentOfferings(db, institutionId, callerMembershipId, query.limit + 1, query.offset);
  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const summaries: StudentGradesOfferingSummary[] = [];
  for (const row of page) {
    const gradebook = await loadGradebookData(db, institutionId, row.offering_id);
    const overall = computeStudentOverall(gradebook.items, gradebook.entries, row.offering_enrollment_id);
    summaries.push({
      subjectOfferingId: row.offering_id,
      subjectName: row.subject_name,
      enrollmentStatus: row.enrollment_status,
      academicYear: {
        id: row.academic_year_id,
        name: row.academic_year_name,
      },
      term: {
        id: row.term_id,
        name: row.term_name,
      },
      overall,
    });
  }
  return {
    offerings: summaries,
    limit: query.limit,
    offset: query.offset,
    hasMore,
  };
}

export async function getStudentGradebook(
  institutionId: string,
  callerMembershipId: string,
  subjectOfferingId: string,
): Promise<StudentGradebookDetail> {
  const db = getDb();
  const enrollment = await findStudentEnrollment(db, institutionId, callerMembershipId, subjectOfferingId);
  if (!enrollment) throw new GradeOfferingNotFoundError();
  const offering = await findOfferingSummary(db, institutionId, subjectOfferingId);
  if (!offering) throw new GradeOfferingNotFoundError();
  const gradebook = await loadGradebookData(db, institutionId, subjectOfferingId);
  const ownEntries = gradebook.entries.filter((e) => e.offering_enrollment_id === enrollment.offering_enrollment_id);
  const ownByItem = new Map(ownEntries.map((e) => [e.grade_item_id, e]));

  const studentItems: StudentGradeItem[] = gradebook.items
    .filter((i) => i.status === "released" || (i.status === "archived" && ownByItem.has(i.id)))
    .map((i) => {
      const entry = ownByItem.get(i.id);
      const points = entry?.points ?? null;
      const feedback = entry?.feedback ?? null;
      return {
        gradeItemId: i.id,
        name: i.name,
        status: i.status as "released" | "archived",
        sourceType: i.source_type,
        maxPoints: Number(i.max_points),
        points: dbGradeToNumber(points),
        percentage: percentageOf(points, i.max_points),
        feedback,
      };
    });

  return {
    subjectOfferingId: subjectOfferingId,
    subjectName: offering.subject_name,
    enrollmentStatus: enrollment.enrollment_status,
    overall: computeStudentOverall(gradebook.items, gradebook.entries, enrollment.offering_enrollment_id),
    items: studentItems,
  };
}

/** Per-student sparse roster row + overall over their eligible released pairs. */
function buildRosterRow(
  gradebook: GradebookData,
  offeringEnrollmentId: string,
  record: { institution_membership_id: string; enrollment_status: "active" | "completed" | "withdrawn"; display_name: string | null; avatar_url: string | null },
): GradeRosterRow {
  const ownEntries = gradebook.entries.filter((e) => e.offering_enrollment_id === offeringEnrollmentId);
  return {
    offeringEnrollmentId,
    institutionMembershipId: record.institution_membership_id,
    displayName: record.display_name ?? "",
    avatarUrl: record.avatar_url,
    enrollmentStatus: record.enrollment_status,
    overall: computeStudentOverall(gradebook.items, gradebook.entries, offeringEnrollmentId),
    entries: ownEntries.map(mapGradeEntryWire),
  };
}

/** Overall over RELEASED items only, from the student's own entry rows. */
function computeStudentOverall(
  items: GradeItemRow[],
  allEntries: GradeEntryRow[],
  offeringEnrollmentId: string,
): ReturnType<typeof computeOverall> {
  return computeReleasedStudentSummary(items, allEntries, offeringEnrollmentId).overall;
}
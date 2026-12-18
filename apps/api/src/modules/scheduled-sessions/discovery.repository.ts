import {
  eq,
  and,
  or,
  asc,
  ilike,
  sql,
  inArray,
} from "drizzle-orm";
import {
  subject_offerings,
  subjects,
  academic_terms,
  academic_years,
  academic_cohorts,
  institution_memberships,
  application_users,
  teaching_assignments,
} from "@education-template/database";
import { getDb } from "../../lib/db/database.js";

// ---------------------------------------------------------------------------
// Discovery repository — offering + teacher selection for timetable management.
//
// Read-only; every method runs on the shared getDb() handle (no transactions
// needed). Query budget:
//   - offering: 1 application query (limit+1 → hasMore, no COUNT(*))
//   - teacher browse: 1 application query / page (limit+1 → hasMore)
//   - teacher exact: 1 set-based query (IN) for the deduped ID set
// No per-row loops; no N+1.
// ---------------------------------------------------------------------------

export interface OfferingCandidateRecord {
  subjectOfferingId: string;
  subject: { id: string; code: string | null; name: string };
  cohort: { id: string; name: string };
  term: { id: string; name: string };
  academicYear: { id: string; name: string };
}

export interface TeacherCandidateRecord {
  membershipId: string;
  displayName: string | null;
  avatarUrl: string | null;
}

// ---------------------------------------------------------------------------
// Offering discovery
// ---------------------------------------------------------------------------

export async function listOfferingCandidates(
  institutionId: string,
  filters: { q?: string; limit: number; offset: number },
): Promise<OfferingCandidateRecord[]> {
  const db = getDb();
  const trimmedQ = (filters.q ?? "").trim();

  const conditions = [
    eq(subject_offerings.institution_id, institutionId),
    eq(subject_offerings.status, "active"),
    eq(subjects.status, "active"),
    eq(academic_terms.status, "active"),
    eq(academic_cohorts.status, "active"),
    eq(academic_years.status, "active"),
  ];

  if (trimmedQ !== "") {
    const pattern = `%${trimmedQ}%`;
    conditions.push(
      or(
        ilike(subjects.name, pattern),
        ilike(subjects.code, pattern),
        ilike(academic_cohorts.name, pattern),
      )!,
    );
  }

  const rows = await db
    .select({
      subjectOfferingId: subject_offerings.id,
      subjectId: subjects.id,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      cohortId: academic_cohorts.id,
      cohortName: academic_cohorts.name,
      termId: academic_terms.id,
      termName: academic_terms.name,
      yearId: academic_years.id,
      yearName: academic_years.name,
    })
    .from(subject_offerings)
    .innerJoin(
      subjects,
      and(
        eq(subjects.institution_id, subject_offerings.institution_id),
        eq(subjects.id, subject_offerings.subject_id),
      ),
    )
    .innerJoin(
      academic_terms,
      and(
        eq(academic_terms.institution_id, subject_offerings.institution_id),
        eq(academic_terms.id, subject_offerings.academic_term_id),
      ),
    )
    .innerJoin(
      academic_years,
      and(
        eq(academic_years.institution_id, academic_terms.institution_id),
        eq(academic_years.id, academic_terms.academic_year_id),
      ),
    )
    .innerJoin(
      academic_cohorts,
      and(
        eq(academic_cohorts.institution_id, subject_offerings.institution_id),
        eq(academic_cohorts.id, subject_offerings.academic_cohort_id),
      ),
    )
    .where(and(...conditions))
    .orderBy(
      asc(subjects.name),
      asc(academic_cohorts.name),
      asc(academic_terms.name),
      asc(subject_offerings.id),
    )
    .limit(filters.limit + 1)
    .offset(filters.offset);

  return rows.map((row) => ({
    subjectOfferingId: row.subjectOfferingId,
    subject: {
      id: row.subjectId,
      code: row.subjectCode,
      name: row.subjectName,
    },
    cohort: { id: row.cohortId, name: row.cohortName },
    term: { id: row.termId, name: row.termName },
    academicYear: { id: row.yearId, name: row.yearName },
  }));
}

// ---------------------------------------------------------------------------
// Teacher browse
//
// Currently-eligible teachers for an offering: active institution membership
// + a current teaching assignment for the offering (same tenant). Search only
// matches actual non-null displayName — a NULL displayName is never matched by
// q, but may appear in unfiltered results. Named teachers first, then nulls.
// ---------------------------------------------------------------------------

export async function browseTeachers(
  institutionId: string,
  subjectOfferingId: string,
  filters: { q?: string; limit: number; offset: number },
): Promise<TeacherCandidateRecord[]> {
  const db = getDb();
  const trimmedQ = (filters.q ?? "").trim();

  const conditions = [
    eq(teaching_assignments.institution_id, institutionId),
    eq(teaching_assignments.subject_offering_id, subjectOfferingId),
    eq(institution_memberships.status, "active"),
  ];

  if (trimmedQ !== "") {
    const pattern = `%${trimmedQ}%`;
    conditions.push(ilike(application_users.display_name, pattern));
  }

  const rows = await db
    .select({
      membershipId: institution_memberships.id,
      displayName: application_users.display_name,
      avatarUrl: application_users.avatar_url,
    })
    .from(teaching_assignments)
    .innerJoin(
      institution_memberships,
      and(
        eq(institution_memberships.institution_id, teaching_assignments.institution_id),
        eq(institution_memberships.id, teaching_assignments.institution_membership_id),
      ),
    )
    .innerJoin(
      application_users,
      eq(application_users.id, institution_memberships.user_id),
    )
    .where(and(...conditions))
    .orderBy(
      sql`${application_users.display_name} ASC NULLS LAST`,
      asc(institution_memberships.id),
    )
    .limit(filters.limit + 1)
    .offset(filters.offset);

  return rows.map((row) => ({
    membershipId: row.membershipId,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
  }));
}

// ---------------------------------------------------------------------------
// Teacher exact eligibility
//
// Returns ONLY the requested membership IDs that are CURRENTLY eligible for
// the offering (active membership + current teaching assignment, same tenant),
// ordered by membershipId ASC. Input present = CURRENT; input absent =
// HISTORICAL/INELIGIBLE. Single set-based query for up to 10 deduped IDs.
// ---------------------------------------------------------------------------

export async function resolveTeacherEligibility(
  institutionId: string,
  subjectOfferingId: string,
  membershipIds: string[],
): Promise<TeacherCandidateRecord[]> {
  const db = getDb();
  if (membershipIds.length === 0) return [];

  const rows = await db
    .select({
      membershipId: institution_memberships.id,
      displayName: application_users.display_name,
      avatarUrl: application_users.avatar_url,
    })
    .from(teaching_assignments)
    .innerJoin(
      institution_memberships,
      and(
        eq(institution_memberships.institution_id, teaching_assignments.institution_id),
        eq(institution_memberships.id, teaching_assignments.institution_membership_id),
      ),
    )
    .innerJoin(
      application_users,
      eq(application_users.id, institution_memberships.user_id),
    )
    .where(
      and(
        eq(teaching_assignments.institution_id, institutionId),
        eq(teaching_assignments.subject_offering_id, subjectOfferingId),
        eq(institution_memberships.status, "active"),
        inArray(institution_memberships.id, membershipIds),
      ),
    )
    .orderBy(asc(institution_memberships.id));

  return rows.map((row) => ({
    membershipId: row.membershipId,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
  }));
}

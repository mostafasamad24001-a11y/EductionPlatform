import {
  listOfferingCandidates,
  browseTeachers as browseTeachersRepo,
  resolveTeacherEligibility,
  type OfferingCandidateRecord,
  type TeacherCandidateRecord,
} from "./discovery.repository.js";

// ---------------------------------------------------------------------------
// Discovery service — offering + teacher selection for timetable management.
// Read-only orchestration over the discovery repository.
// ---------------------------------------------------------------------------

export const discoveryService = {
  /**
   * Offering discovery. q is trimmed; a blank q means "no search". Uses the
   * repository's limit+1 fetch; hasMore = more rows existed beyond `limit`.
   */
  async discoverOfferings(
    institutionId: string,
    query: { q?: string; limit: number; offset: number },
  ): Promise<{
    offerings: OfferingCandidateRecord[];
    limit: number;
    offset: number;
    hasMore: boolean;
  }> {
    const q = (query.q ?? "").trim();
    const rows = await listOfferingCandidates(institutionId, {
      q,
      limit: query.limit,
      offset: query.offset,
    });
    const hasMore = rows.length > query.limit;
    return {
      offerings: rows.slice(0, query.limit),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  },

  /**
   * Teacher browse for an offering. Blank q means "no search".
   */
  async browseTeachers(
    institutionId: string,
    subjectOfferingId: string,
    query: { q?: string; limit: number; offset: number },
  ): Promise<{
    teachers: TeacherCandidateRecord[];
    limit: number;
    offset: number;
    hasMore: boolean;
  }> {
    const q = (query.q ?? "").trim();
    const rows = await browseTeachersRepo(
      institutionId,
      subjectOfferingId,
      { q, limit: query.limit, offset: query.offset },
    );
    const hasMore = rows.length > query.limit;
    return {
      teachers: rows.slice(0, query.limit),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  },

  /**
   * Exact teacher eligibility for an offering. Accepts up to 10 RAW ids which
   * are deduped before the single set-based repository query. Response is
   * ordered by membershipId ASC and contains ONLY currently-eligible ids.
   */
  async resolveEligibleTeachers(
    institutionId: string,
    subjectOfferingId: string,
    membershipIds: string[],
  ): Promise<TeacherCandidateRecord[]> {
    const deduped = [...new Set(membershipIds)];
    return resolveTeacherEligibility(
      institutionId,
      subjectOfferingId,
      deduped.sort(),
    );
  },
};

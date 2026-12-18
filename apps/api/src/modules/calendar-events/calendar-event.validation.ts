import { eq, and } from "drizzle-orm";
import { academic_years, academic_terms } from "@education-template/database";
import type { DbExecutor } from "./calendar-event.repository.js";
import {
  AcademicYearNotFoundError,
  AcademicTermNotFoundError,
  CalendarEventAcademicAssociationError,
  CalendarEventYearClosedError,
  CalendarEventOutsideAcademicYearError,
  CalendarEventOutsideTermError,
} from "../../lib/errors/app-errors.js";
import { instantToCivilDate } from "./calendar-event.timezone.js";

/**
 * Academic-association validation for calendar events (Phase 4 Prompt 4).
 *
 * The association is OPTIONAL — a generic institution event may exist
 * outside any academic year. When present:
 * - the year must exist in the same institution
 * - the term must exist AND belong to that year (tenant-safe composite)
 * - the event's institution-local date range must fall inside the
 *   year/term date bounds (inclusive-inclusive, matching the platform's
 *   academic date convention)
 * - events attached to a CLOSED academic year are read-only
 *
 * No persistence, no audit — pure reference/containment checks shared by
 * create and update, mirroring ./academic-cohort.validation.js.
 */

export interface CalendarEventTemporalBounds {
  /** Institution-local inclusive start date (YYYY-MM-DD). */
  localStartDate: string;
  /** Institution-local inclusive end date (YYYY-MM-DD). */
  localEndDate: string;
}

/**
 * Resolve the institution-local civil date bounds of an event from its
 * already-converted canonical values (service converts wall clock first).
 */
export function temporalBoundsFromRecord(record: {
  temporalMode: "all_day" | "timed";
  allDayStartDate: string | null;
  allDayEndDate: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
}, institutionTimezone: string): CalendarEventTemporalBounds {
  if (record.temporalMode === "all_day") {
    if (!record.allDayStartDate || !record.allDayEndDate) {
      throw new CalendarEventAcademicAssociationError(
        "All-day calendar event is missing its civil date bounds",
      );
    }
    return {
      localStartDate: record.allDayStartDate,
      localEndDate: record.allDayEndDate,
    };
  }

  if (!record.startsAt || !record.endsAt) {
    throw new CalendarEventAcademicAssociationError(
      "Timed calendar event is missing its canonical instants",
    );
  }
  return {
    localStartDate: instantToCivilDate(record.startsAt, institutionTimezone),
    localEndDate: instantToCivilDate(record.endsAt, institutionTimezone),
  };
}

interface YearRow {
  id: string;
  startDate: string;
  endDate: string;
  status: string;
  lifecycleStatus: string;
}

interface TermRow {
  id: string;
  academicYearId: string;
  startDate: string;
  endDate: string;
}

/**
 * Validate academic associations for a calendar event write.
 *
 * Contract order: year existence -> year closed policy -> term existence +
 * year ownership -> year containment -> term containment.
 *
 * `currentEventId` is only used for future id-scoped checks (kept for
 * symmetry with the cohort validation signature).
 */
export async function validateCalendarEventAssociations(
  tx: DbExecutor,
  ids: {
    academicYearId?: string | null;
    termId?: string | null;
  },
  institutionId: string,
  bounds: CalendarEventTemporalBounds,
  options: { currentEventId?: string } = {},
): Promise<void> {
  void options;

  // No academic association — a generic institution event is legal here.
  if (!ids.academicYearId) {
    if (ids.termId) {
      throw new CalendarEventAcademicAssociationError(
        "A term association requires an academic year association",
      );
    }
    return;
  }

  // Year existence (tenant-scoped, non-leaking).
  const yearRows = await tx
    .select({
      id: academic_years.id,
      startDate: academic_years.start_date,
      endDate: academic_years.end_date,
      status: academic_years.status,
      lifecycleStatus: academic_years.lifecycle_status,
    })
    .from(academic_years)
    .where(
      and(
        eq(academic_years.id, ids.academicYearId),
        eq(academic_years.institution_id, institutionId),
      ),
    )
    .limit(1);

  const year: YearRow | undefined = yearRows[0];
  if (!year) {
    throw new AcademicYearNotFoundError();
  }

  // Closed years are historical — new writes against them are rejected.
  if (year.lifecycleStatus === "closed") {
    throw new CalendarEventYearClosedError();
  }

  // Term existence + ownership by the associated year.
  let term: TermRow | undefined;
  if (ids.termId) {
    const termRows = await tx
      .select({
        id: academic_terms.id,
        academicYearId: academic_terms.academic_year_id,
        startDate: academic_terms.start_date,
        endDate: academic_terms.end_date,
      })
      .from(academic_terms)
      .where(
        and(
          eq(academic_terms.id, ids.termId),
          eq(academic_terms.institution_id, institutionId),
        ),
      )
      .limit(1);

    term = termRows[0];
    if (!term) {
      throw new AcademicTermNotFoundError();
    }
    if (term.academicYearId !== ids.academicYearId) {
      throw new CalendarEventAcademicAssociationError(
        "Academic term does not belong to the associated academic year",
      );
    }
  }

  // Containment: the event's local date range must sit inside the year.
  if (
    bounds.localStartDate < year.startDate ||
    bounds.localEndDate > year.endDate
  ) {
    throw new CalendarEventOutsideAcademicYearError();
  }

  // Containment: and inside the term when one is associated.
  if (term) {
    if (
      bounds.localStartDate < term.startDate ||
      bounds.localEndDate > term.endDate
    ) {
      throw new CalendarEventOutsideTermError();
    }
  }
}

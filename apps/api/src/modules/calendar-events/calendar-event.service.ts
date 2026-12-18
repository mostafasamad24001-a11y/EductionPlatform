import { getDb } from "../../lib/db/database.js";
import { eq, and } from "drizzle-orm";
import { academic_years } from "@education-template/database";
import {
  calendarEventRepository,
  type CalendarEventRecord,
  type DbExecutor,
} from "./calendar-event.repository.js";
import {
  CalendarEventNotFoundError,
  CalendarEventTemporalInvalidError,
  CalendarEventYearClosedError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { calendarEventMetadata } from "../audit-logs/audit-log.metadata.js";
import {
  civilToInstant,
  startOfDayInstant,
  assertTimedOrdering,
  assertRangeWithinBounds,
} from "./calendar-event.timezone.js";
import {
  temporalBoundsFromRecord,
  validateCalendarEventAssociations,
  type CalendarEventTemporalBounds,
} from "./calendar-event.validation.js";

/**
 * Calendar event service — orchestration for the generic institution
 * calendar (Phase 4 Prompt 4).
 *
 * Responsibilities ONLY:
 * - List/get/create/update/delete calendar_events, tenant-scoped
 * - Institution-timezone conversion (wall clock -> canonical UTC instants)
 * - Academic association + containment validation
 * - Transactional writes with same-transaction audit append
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Query the database directly (use repository)
 * - Copy timetable rows / assignment deadlines / assessment dates — the
 *   calendar and timetable domains stay separate (read model unifies later)
 */

export interface CalendarEventWriteInput {
  title: string;
  description: string | null;
  location: string | null;
  eventType: "general" | "academic" | "exam" | "deadline" | "meeting" | "activity";
  academicYearId: string | null;
  termId: string | null;
  temporal: {
    temporalMode: "all_day" | "timed";
    allDayStartDate: string | null;
    allDayEndDate: string | null;
    startDate: string | null;
    startTime: string | null;
    endDate: string | null;
    endTime: string | null;
  };
}

export interface CalendarEventTemporalColumns {
  temporal_mode: "all_day" | "timed";
  all_day_start_date: string | null;
  all_day_end_date: string | null;
  starts_at: Date | null;
  ends_at: Date | null;
}

/**
 * Convert a validated temporal payload into canonical storage columns.
 * all_day stores date-only values (never shifted through UTC); timed
 * stores instants derived from institution-local wall clock.
 */
export function resolveTemporalColumns(
  temporal: CalendarEventWriteInput["temporal"],
  institutionTimezone: string,
): CalendarEventTemporalColumns {
  if (temporal.temporalMode === "all_day") {
    if (!temporal.allDayStartDate || !temporal.allDayEndDate) {
      throw new CalendarEventTemporalInvalidError(
        "All-day calendar event requires its civil date bounds",
      );
    }
    return {
      temporal_mode: "all_day",
      all_day_start_date: temporal.allDayStartDate,
      all_day_end_date: temporal.allDayEndDate,
      starts_at: null,
      ends_at: null,
    };
  }

  if (
    !temporal.startDate ||
    !temporal.startTime ||
    !temporal.endDate ||
    !temporal.endTime
  ) {
    throw new CalendarEventTemporalInvalidError(
      "Timed calendar event requires its wall-clock fields",
    );
  }

  const startsAt = civilToInstant(
    temporal.startDate,
    temporal.startTime,
    institutionTimezone,
  );
  const endsAt = civilToInstant(
    temporal.endDate,
    temporal.endTime,
    institutionTimezone,
  );
  assertTimedOrdering(startsAt, endsAt);

  return {
    temporal_mode: "timed",
    all_day_start_date: null,
    all_day_end_date: null,
    starts_at: startsAt,
    ends_at: endsAt,
  };
}

function boundsFromColumns(
  columns: CalendarEventTemporalColumns,
  institutionTimezone: string,
): CalendarEventTemporalBounds {
  return temporalBoundsFromRecord(
    {
      temporalMode: columns.temporal_mode,
      allDayStartDate: columns.all_day_start_date,
      allDayEndDate: columns.all_day_end_date,
      startsAt: columns.starts_at,
      endsAt: columns.ends_at,
    },
    institutionTimezone,
  );
}

/**
 * Closed-year events are historical: even their creator may not rewrite or
 * remove them. Defense-in-depth alongside the association validation.
 */
async function assertNotClosedYear(
  tx: DbExecutor,
  academicYearId: string | null,
  institutionId: string,
): Promise<void> {
  if (!academicYearId) return;
  const rows = await tx
    .select({ lifecycleStatus: academic_years.lifecycle_status })
    .from(academic_years)
    .where(
      and(
        eq(academic_years.id, academicYearId),
        eq(academic_years.institution_id, institutionId),
      ),
    )
    .limit(1);
  if (rows[0]?.lifecycleStatus === "closed") {
    throw new CalendarEventYearClosedError();
  }
}

export const calendarEventService = {
  async listCalendarEvents(
    institutionId: string,
    query: {
      from: string;
      to: string;
      eventType?: CalendarEventRecord["eventType"];
      academicYearId?: string;
      termId?: string;
    },
  ): Promise<{
    events: CalendarEventRecord[];
    from: string;
    to: string;
    institutionTimezone: string;
  }> {
    // Zod enforces the bound; keep the runtime guard as defense-in-depth.
    assertRangeWithinBounds(query.from, query.to);

    const db = getDb();
    const institutionTimezone =
      await calendarEventRepository.findInstitutionTimezone(db, institutionId);

    // Resolve the half-open local window into canonical instants for the
    // timed branch of the overlap query. There is no fetch-all path.
    const fromInstant = startOfDayInstant(query.from, institutionTimezone);
    const toInstant = startOfDayInstant(query.to, institutionTimezone);

    const events = await calendarEventRepository.listInRange(
      db,
      institutionId,
      {
        from: query.from,
        to: query.to,
        fromInstant,
        toInstant,
      },
      {
        eventType: query.eventType,
        academicYearId: query.academicYearId,
        termId: query.termId,
      },
    );

    return {
      events,
      from: query.from,
      to: query.to,
      institutionTimezone,
    };
  },

  async getCalendarEvent(
    id: string,
    institutionId: string,
  ): Promise<CalendarEventRecord> {
    const db = getDb();
    const event = await calendarEventRepository.findByIdForInstitution(
      db,
      id,
      institutionId,
    );
    if (!event) {
      throw new CalendarEventNotFoundError();
    }
    return event;
  },

  async createCalendarEvent(
    input: CalendarEventWriteInput,
    institutionId: string,
    actor: ActorContext,
  ): Promise<CalendarEventRecord> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      const institutionTimezone =
        await calendarEventRepository.findInstitutionTimezone(
          tx,
          institutionId,
        );

      const columns = resolveTemporalColumns(input.temporal, institutionTimezone);

      await validateCalendarEventAssociations(
        tx,
        { academicYearId: input.academicYearId, termId: input.termId },
        institutionId,
        boundsFromColumns(columns, institutionTimezone),
      );

      try {
        const entity = await calendarEventRepository.create(tx, {
          institution_id: institutionId,
          title: input.title,
          description: input.description,
          location: input.location,
          event_type: input.eventType,
          ...columns,
          academic_year_id: input.academicYearId,
          term_id: input.termId,
          created_by_membership_id: actor.actorMembershipId,
        });

        await appendAuditEvent(tx, actor, {
          action: "calendar_event.create",
          targetEntity: "calendar_event",
          targetEntityId: entity.id,
          targetLabel: entity.title,
          metadata: calendarEventMetadata(entity.title, entity.eventType),
        });

        return entity;
      } catch (error) {
        mapPgError(error);
      }
    });
  },

  async updateCalendarEvent(
    id: string,
    institutionId: string,
    data: {
      title?: string;
      description?: string | null;
      location?: string | null;
      eventType?: CalendarEventRecord["eventType"];
      academicYearId?: string | null;
      termId?: string | null;
      temporal?: CalendarEventWriteInput["temporal"];
    },
    actor: ActorContext,
  ): Promise<CalendarEventRecord> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      const existing = await calendarEventRepository.findByIdForInstitution(
        tx,
        id,
        institutionId,
      );
      if (!existing) {
        throw new CalendarEventNotFoundError();
      }

      const institutionTimezone =
        await calendarEventRepository.findInstitutionTimezone(
          tx,
          institutionId,
        );

      // Effective state: explicit null clears the association; undefined
      // keeps the stored value.
      const effectiveYearId =
        data.academicYearId !== undefined
          ? data.academicYearId
          : existing.academicYearId;
      const effectiveTermId =
        data.termId !== undefined ? data.termId : existing.termId;

      const columns = data.temporal
        ? resolveTemporalColumns(data.temporal, institutionTimezone)
        : {
            temporal_mode: existing.temporalMode,
            all_day_start_date: existing.allDayStartDate,
            all_day_end_date: existing.allDayEndDate,
            starts_at: existing.startsAt,
            ends_at: existing.endsAt,
          } as CalendarEventTemporalColumns;

      // Closed years are historical — no rewrites, even for their creators.
      await assertNotClosedYear(tx, effectiveYearId, institutionId);

      await validateCalendarEventAssociations(
        tx,
        { academicYearId: effectiveYearId, termId: effectiveTermId },
        institutionId,
        boundsFromColumns(columns, institutionTimezone),
        { currentEventId: id },
      );

      const updateData: Parameters<
        typeof calendarEventRepository.update
      >[3] = {};
      if (data.title !== undefined) updateData.title = data.title;
      if (data.description !== undefined) {
        updateData.description = data.description;
      }
      if (data.location !== undefined) updateData.location = data.location;
      if (data.eventType !== undefined) updateData.event_type = data.eventType;
      if (data.academicYearId !== undefined) {
        updateData.academic_year_id = data.academicYearId;
      }
      if (data.termId !== undefined) updateData.term_id = data.termId;
      if (data.temporal) {
        updateData.temporal_mode = columns.temporal_mode;
        updateData.all_day_start_date = columns.all_day_start_date;
        updateData.all_day_end_date = columns.all_day_end_date;
        updateData.starts_at = columns.starts_at;
        updateData.ends_at = columns.ends_at;
      }

      try {
        const result = await calendarEventRepository.update(
          tx,
          id,
          institutionId,
          updateData,
        );
        if (!result) {
          throw new CalendarEventNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "calendar_event.update",
          targetEntity: "calendar_event",
          targetEntityId: id,
          targetLabel: result.title,
          metadata: calendarEventMetadata(result.title, result.eventType),
        });

        return result;
      } catch (error) {
        mapPgError(error);
      }
    });
  },

  async deleteCalendarEvent(
    id: string,
    institutionId: string,
    actor: ActorContext,
  ): Promise<void> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      const existing = await calendarEventRepository.findByIdForInstitution(
        tx,
        id,
        institutionId,
      );
      if (!existing) {
        throw new CalendarEventNotFoundError();
      }

      // Closed years are historical — deleting their events rewrites the
      // record of what happened, so it is refused.
      await assertNotClosedYear(tx, existing.academicYearId, institutionId);

      const deleted = await calendarEventRepository.delete(
        tx,
        id,
        institutionId,
      );
      if (!deleted) {
        throw new CalendarEventNotFoundError();
      }

      await appendAuditEvent(tx, actor, {
        action: "calendar_event.delete",
        targetEntity: "calendar_event",
        targetEntityId: id,
        targetLabel: existing.title,
        metadata: calendarEventMetadata(existing.title, existing.eventType),
      });
    });
  },
};

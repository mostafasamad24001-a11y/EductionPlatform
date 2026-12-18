import {
  eq,
  and,
  or,
  lt,
  gt,
  gte,
  asc,
  isNotNull,
  type ExtractTablesWithRelations,
} from "drizzle-orm";
import type {
  PostgresJsDatabase,
  PostgresJsTransaction,
} from "drizzle-orm/postgres-js";
import { calendar_events, institutions } from "@education-template/database";
import type { NewCalendarEvent } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface CalendarEventRecord {
  id: string;
  institutionId: string;
  title: string;
  description: string | null;
  location: string | null;
  eventType: "general" | "academic" | "exam" | "deadline" | "meeting" | "activity";
  temporalMode: "all_day" | "timed";
  /** all_day only — canonical institution-local civil dates (inclusive-inclusive). */
  allDayStartDate: string | null;
  allDayEndDate: string | null;
  /** timed only — canonical UTC instants. */
  startsAt: Date | null;
  endsAt: Date | null;
  academicYearId: string | null;
  termId: string | null;
  createdByMembershipId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: calendar_events.id,
  institutionId: calendar_events.institution_id,
  title: calendar_events.title,
  description: calendar_events.description,
  location: calendar_events.location,
  eventType: calendar_events.event_type,
  temporalMode: calendar_events.temporal_mode,
  allDayStartDate: calendar_events.all_day_start_date,
  allDayEndDate: calendar_events.all_day_end_date,
  startsAt: calendar_events.starts_at,
  endsAt: calendar_events.ends_at,
  academicYearId: calendar_events.academic_year_id,
  termId: calendar_events.term_id,
  createdByMembershipId: calendar_events.created_by_membership_id,
  createdAt: calendar_events.created_at,
  updatedAt: calendar_events.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  title: string;
  description: string | null;
  location: string | null;
  eventType: string;
  temporalMode: string;
  allDayStartDate: string | null;
  allDayEndDate: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  academicYearId: string | null;
  termId: string | null;
  createdByMembershipId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): CalendarEventRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    title: row.title,
    description: row.description,
    location: row.location,
    eventType: row.eventType as CalendarEventRecord["eventType"],
    temporalMode: row.temporalMode as CalendarEventRecord["temporalMode"],
    allDayStartDate: row.allDayStartDate,
    allDayEndDate: row.allDayEndDate,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    academicYearId: row.academicYearId,
    termId: row.termId,
    createdByMembershipId: row.createdByMembershipId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Calendar event repository — data access for calendar_events.
 *
 * Responsibilities ONLY:
 * - Query/insert/update/delete calendar_events, tenant-scoped by institution_id
 * - Overlap-based range reads: events are NEVER fetched without a bounded
 *   [from, to) window; there is deliberately no "list all" method.
 *
 * Does NOT:
 * - Convert wall clock to instants (service owns the timezone contract)
 * - Check permissions or append audit rows (service owns those)
 */
export const calendarEventRepository = {
  /**
   * Overlap query for the half-open institution-local window [from, to):
   * - all_day rows: inclusive-inclusive civil dates intersecting the window
   *   (all_day_start_date < to AND all_day_end_date >= from)
   * - timed rows: canonical instants intersecting the window, where the
   *   caller resolves `fromInstant`/`toInstant` from the institution
   *   timezone (service responsibility).
   *
   * The two branches are OR-ed; each branch uses its own index
   * (institution_all_day_start_idx / institution_starts_at_idx).
   */
  async listInRange(
    db: DbExecutor,
    institutionId: string,
    window: {
      /** Inclusive institution-local civil date (YYYY-MM-DD). */
      from: string;
      /** EXCLUSIVE institution-local civil date (YYYY-MM-DD). */
      to: string;
      /** Canonical instant of local `from` midnight (institution tz). */
      fromInstant: Date;
      /** Canonical instant of local `to` midnight (institution tz). */
      toInstant: Date;
    },
    filters: {
      eventType?: CalendarEventRecord["eventType"];
      academicYearId?: string;
      termId?: string;
    },
  ): Promise<CalendarEventRecord[]> {
    const allDayOverlap = and(
      isNotNull(calendar_events.all_day_start_date),
      lt(calendar_events.all_day_start_date, window.to),
      gte(calendar_events.all_day_end_date, window.from),
    );

    const timedOverlap = and(
      isNotNull(calendar_events.starts_at),
      lt(calendar_events.starts_at, window.toInstant),
      gt(calendar_events.ends_at, window.fromInstant),
    );

    const conditions = [
      eq(calendar_events.institution_id, institutionId),
      or(allDayOverlap, timedOverlap),
    ];

    if (filters.eventType) {
      conditions.push(eq(calendar_events.event_type, filters.eventType));
    }
    if (filters.academicYearId) {
      conditions.push(
        eq(calendar_events.academic_year_id, filters.academicYearId),
      );
    }
    if (filters.termId) {
      conditions.push(eq(calendar_events.term_id, filters.termId));
    }

    const rows = await db
      .select(selectFields)
      .from(calendar_events)
      .where(and(...conditions))
      .orderBy(
        asc(calendar_events.all_day_start_date),
        asc(calendar_events.starts_at),
        asc(calendar_events.id),
      );

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<CalendarEventRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(calendar_events)
      .where(
        and(
          eq(calendar_events.id, id),
          eq(calendar_events.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: NewCalendarEvent,
  ): Promise<CalendarEventRecord> {
    const rows = await db
      .insert(calendar_events)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create calendar event");
    }
    return mapRow(row);
  },

  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<
      Pick<
        NewCalendarEvent,
        | "title"
        | "description"
        | "location"
        | "event_type"
        | "temporal_mode"
        | "all_day_start_date"
        | "all_day_end_date"
        | "starts_at"
        | "ends_at"
        | "academic_year_id"
        | "term_id"
      >
    >,
  ): Promise<CalendarEventRecord | null> {
    const rows = await db
      .update(calendar_events)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(calendar_events.id, id),
          eq(calendar_events.institution_id, institutionId),
        ),
      )
      .returning(selectFields);

    const row = rows[0];
    if (!row) return null;
    return mapRow(row);
  },

  async delete(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(calendar_events)
      .where(
        and(
          eq(calendar_events.id, id),
          eq(calendar_events.institution_id, institutionId),
        ),
      )
      .returning({ id: calendar_events.id });

    return result.length > 0;
  },

  /** Institution IANA timezone — authoritative for wall-clock conversion. */
  async findInstitutionTimezone(
    db: DbExecutor,
    institutionId: string,
  ): Promise<string> {
    const rows = await db
      .select({ timezone: institutions.timezone })
      .from(institutions)
      .where(eq(institutions.id, institutionId))
      .limit(1);

    return rows[0]?.timezone ?? "UTC";
  },
};

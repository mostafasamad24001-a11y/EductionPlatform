import { getDb } from "../../lib/db/database.js";
import { sql } from "drizzle-orm";
import {
  AcademicTermNotFoundError,
  AcademicYearNotFoundError,
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../lib/errors/app-errors.js";
import { getPostgresError, mapPgError } from "../../lib/errors/map-pg-error.js";
import {
  createHolidayRequestSchema,
  holidayCivilDateSchema,
  holidayRangeQuerySchema,
  holidayResponseSchema,
  type HolidayResponse,
} from "./holiday.validation.js";

type RawHoliday = {
  id: string;
  institution_id: string;
  name: string;
  description: string | null;
  category: string;
  start_date: string | Date;
  end_date: string | Date;
  academic_year_id: string | null;
  term_id: string | null;
  created_by_membership_id: string | null;
  created_at: string | Date;
  updated_at: string | Date;
};

function toCivilDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

function toTimestamp(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Holiday timestamp returned by the database is invalid");
  }
  return date.toISOString();
}

function toResponse(row: RawHoliday): HolidayResponse {
  return holidayResponseSchema.parse({
    id: row.id,
    institution_id: row.institution_id,
    name: row.name,
    description: row.description,
    category: row.category,
    start_date: toCivilDate(row.start_date),
    end_date: toCivilDate(row.end_date),
    academic_year_id: row.academic_year_id,
    term_id: row.term_id,
    created_by_membership_id: row.created_by_membership_id,
    created_at: toTimestamp(row.created_at),
    updated_at: toTimestamp(row.updated_at),
  });
}

function isValidCivilDate(value: string): boolean {
  return holidayCivilDateSchema.safeParse(value).success;
}

/** Holiday service — tenant-scoped reads and the source-backed create operation. */
export class HolidayService {
  /** Create a DATE-only holiday and return the canonical API representation. */
  static async createHoliday(
    input: unknown,
    request: {
      tenant: {
        institution: { id: string };
        membership: { id: string };
      };
    },
  ): Promise<HolidayResponse> {
    const body = createHolidayRequestSchema.parse(input);
    const institutionId = request.tenant.institution.id;
    const db = getDb();

    try {
      return await db.transaction(async (tx) => {
        let academicYear:
          | { id: string; start_date: string; end_date: string }
          | undefined;
        if (body.academic_year_id) {
          const rows = await tx.execute<{
            id: string;
            start_date: string;
            end_date: string;
          }>(
            sql`SELECT id, start_date, end_date
                FROM academic_years
                WHERE id = ${body.academic_year_id}
                  AND institution_id = ${institutionId}`,
          );
          academicYear = rows[0];
          if (!academicYear) throw new AcademicYearNotFoundError();
          if (
            body.start_date < toCivilDate(academicYear.start_date) ||
            body.end_date > toCivilDate(academicYear.end_date)
          ) {
            throw new BadRequestError(
              "Holiday dates must be within the associated academic year",
              "HOLIDAY_OUTSIDE_ACADEMIC_YEAR",
            );
          }
        }

        if (body.term_id) {
          const terms = await tx.execute<{
            id: string;
            academic_year_id: string;
            start_date: string;
            end_date: string;
          }>(
            sql`SELECT id, academic_year_id, start_date, end_date
                FROM academic_terms
                WHERE id = ${body.term_id}
                  AND institution_id = ${institutionId}`,
          );
          const term = terms[0];
          if (!term) throw new AcademicTermNotFoundError();
          if (term.academic_year_id !== body.academic_year_id) {
            throw new BadRequestError(
              "Academic term must belong to the associated academic year",
              "HOLIDAY_TERM_YEAR_MISMATCH",
            );
          }
          if (
            body.start_date < toCivilDate(term.start_date) ||
            body.end_date > toCivilDate(term.end_date)
          ) {
            throw new BadRequestError(
              "Holiday dates must be within the associated academic term",
              "HOLIDAY_OUTSIDE_TERM",
            );
          }
        }

        const rows = await tx.execute<RawHoliday>(
          sql`INSERT INTO holidays (
                institution_id, name, description, category, start_date, end_date,
                academic_year_id, term_id, created_by_membership_id
              )
              VALUES (
                ${institutionId}, ${body.name}, ${body.description ?? null},
                ${body.category}, ${body.start_date}, ${body.end_date},
                ${body.academic_year_id ?? null}, ${body.term_id ?? null},
                ${request.tenant.membership.id}
              )
              RETURNING id, institution_id, name, description, category,
                start_date, end_date, academic_year_id, term_id,
                created_by_membership_id, created_at, updated_at`,
        );
        const row = rows[0];
        if (!row) throw new Error("Holiday insert returned no row");
        return toResponse(row);
      });
    } catch (error) {
      const postgresError = getPostgresError(error);
      if (
        postgresError?.code === "23505" &&
        postgresError.constraint_name === "holidays_institution_name_range_key"
      ) {
        throw new ConflictError(
          "A holiday with this name and date range already exists",
          "HOLIDAY_DUPLICATE",
        );
      }
      return mapPgError(error);
    }
  }

  /** List holidays overlapping the bounded half-open civil-date window [from, to). */
  static async listHolidays(
    institutionId: string,
    from: string,
    to: string,
  ): Promise<HolidayResponse[]> {
    const range = holidayRangeQuerySchema.parse({ from, to });
    const results = await getDb().execute<RawHoliday>(
      sql`SELECT id, institution_id, name, description, category,
                 start_date, end_date, academic_year_id, term_id,
                 created_by_membership_id, created_at, updated_at
          FROM holidays
          WHERE institution_id = ${institutionId}
            AND start_date < ${range.to}
            AND end_date >= ${range.from}
          ORDER BY start_date ASC, end_date ASC, id ASC`,
    );
    return results.map(toResponse);
  }

  /** Read a holiday only inside the caller's selected institution. */
  static async getHoliday(
    institutionId: string,
    id: string,
  ): Promise<HolidayResponse> {
    const rows = await getDb().execute<RawHoliday>(
      sql`SELECT id, institution_id, name, description, category,
                 start_date, end_date, academic_year_id, term_id,
                 created_by_membership_id, created_at, updated_at
          FROM holidays
          WHERE institution_id = ${institutionId}
            AND id = ${id}
          LIMIT 1`,
    );
    const row = rows[0];
    if (!row) throw new NotFoundError("Holiday not found", "HOLIDAY_NOT_FOUND");
    return toResponse(row);
  }

  /** Evaluate whether a local date is covered by an institution holiday. */
  static async isNonInstructionalDueToHoliday(
    institutionId: string,
    localDate: string,
  ): Promise<{ isNonInstructional: boolean }> {
    if (!isValidCivilDate(localDate)) {
      throw new BadRequestError("Invalid calendar date", "INVALID_DATE");
    }
    const holidays = await this.listHolidays(
      institutionId,
      localDate,
      this.addDays(localDate, 1),
    );
    return {
      isNonInstructional: holidays.some(
        (holiday) =>
          holiday.start_date <= localDate && holiday.end_date >= localDate,
      ),
    };
  }

  /** Add days to a civil date without host-timezone/DST arithmetic. */
  static addDays(value: string, days: number): string {
    if (!isValidCivilDate(value) || !Number.isInteger(days)) {
      throw new BadRequestError("Invalid calendar date", "INVALID_DATE");
    }
    const [year, month, day] = value.split("-").map(Number) as [
      number,
      number,
      number,
    ];
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day + days);
    return [
      String(date.getUTCFullYear()).padStart(4, "0"),
      String(date.getUTCMonth() + 1).padStart(2, "0"),
      String(date.getUTCDate()).padStart(2, "0"),
    ].join("-");
  }
}

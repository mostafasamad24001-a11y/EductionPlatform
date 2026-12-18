import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { scheduled_sessions } from "@education-template/database";
import type { DbExecutor } from "./scheduled-session.repository.js";

function overlap(input: { institutionId: string; roomId: string; dates: string[]; startTime: string; endTime: string; excludeId?: string }) {
  return and(eq(scheduled_sessions.institution_id, input.institutionId), eq(scheduled_sessions.room_id, input.roomId),
    inArray(scheduled_sessions.date, input.dates), eq(scheduled_sessions.status, "scheduled"),
    input.excludeId ? ne(scheduled_sessions.id, input.excludeId) : undefined,
    sql`${scheduled_sessions.start_time} < ${input.endTime}`, sql`${scheduled_sessions.end_time} > ${input.startTime}`);
}
export const roomConflictRepository = {
  async hasConflict(db: DbExecutor, input: { institutionId: string; roomId: string; date: string; startTime: string; endTime: string; excludeId?: string }) {
    const rows = await db.select({ id: scheduled_sessions.id }).from(scheduled_sessions)
      .where(overlap({ ...input, dates: [input.date] })).limit(1);
    return rows.length > 0;
  },
  async conflictDates(db: DbExecutor, input: { institutionId: string; roomId: string; dates: string[]; startTime: string; endTime: string }) {
    if (!input.dates.length) return new Set<string>();
    const rows = await db.select({ date: scheduled_sessions.date }).from(scheduled_sessions).where(overlap(input));
    return new Set(rows.map((row) => row.date));
  },
};

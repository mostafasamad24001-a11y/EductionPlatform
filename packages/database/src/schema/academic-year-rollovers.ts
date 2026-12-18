import { pgTable, uuid, text, timestamp, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { institutions } from "./institutions.js";

export const academicYearRolloverStatusEnum = [
  "running",
  "completed",
  "failed",
] as const;

export const academic_year_rollovers = pgTable(
  "academic_year_rollovers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    source_academic_year_id: uuid("source_academic_year_id").notNull(),
    destination_academic_year_id: uuid("destination_academic_year_id").notNull(),
    status: text("status", { enum: academicYearRolloverStatusEnum })
      .notNull()
      .default("running"),
    initiated_by_user_id: uuid("initiated_by_user_id").notNull(),
    started_at: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completed_at: timestamp("completed_at", { withTimezone: true }),
    summary: jsonb("summary").notNull().default(sql`'{}'::jsonb`),
    error: text("error"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("academic_year_rollovers_institution_id_id_unique").on(table.institution_id, table.id),
    index("academic_year_rollovers_institution_idx").on(table.institution_id),
    index("academic_year_rollovers_source_year_idx").on(table.source_academic_year_id),
    index("academic_year_rollovers_destination_year_idx").on(table.destination_academic_year_id),
    index("academic_year_rollovers_status_idx").on(table.status),
    uniqueIndex("academic_year_rollovers_unique_execution").on(
      table.source_academic_year_id,
      table.destination_academic_year_id,
    ),
  ],
);

export type AcademicYearRollover = typeof academic_year_rollovers.$inferSelect;
export type NewAcademicYearRollover = typeof academic_year_rollovers.$inferInsert;
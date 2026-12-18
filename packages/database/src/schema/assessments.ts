import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  boolean,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { subject_offerings } from "./subject-offerings.js";
import { timestamps } from "./schema.helpers.js";

export const assessments = pgTable(
  "assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    subject_offering_id: uuid("subject_offering_id").notNull(),
    title: text("title").notNull(),
    instructions: text("instructions"),
    status: text("status", { enum: ["draft", "published", "archived"] })
      .notNull()
      .default("draft"),
    opens_at: timestamp("opens_at", { withTimezone: true }),
    due_at: timestamp("due_at", { withTimezone: true }),
    closes_at: timestamp("closes_at", { withTimezone: true }),
    time_limit_minutes: integer("time_limit_minutes"),
    max_attempts: integer("max_attempts").notNull().default(1),
    shuffle_questions: boolean("shuffle_questions").notNull().default(false),
    created_by_membership_id: uuid("created_by_membership_id").notNull(),
    updated_by_membership_id: uuid("updated_by_membership_id").notNull(),
    ...timestamps,
  },
  (table) => [
    check("assessments_status_check", sql`${table.status} IN ('draft','published','archived')`),
    check(
      "assessments_title_length_check",
      sql`char_length(btrim(${table.title})) BETWEEN 1 AND 200`,
    ),
    check(
      "assessments_instructions_length_check",
      sql`${table.instructions} IS NULL OR char_length(${table.instructions}) <= 20000`,
    ),
    check(
      "assessments_time_limit_check",
      sql`${table.time_limit_minutes} IS NULL OR (${table.time_limit_minutes} BETWEEN 1 AND 480)`,
    ),
    check(
      "assessments_max_attempts_check",
      sql`${table.max_attempts} BETWEEN 1 AND 10`,
    ),
    check(
      "assessments_open_due_check",
      sql`${table.opens_at} IS NULL OR ${table.due_at} IS NULL OR ${table.opens_at} <= ${table.due_at}`,
    ),
    check(
      "assessments_due_close_check",
      sql`${table.due_at} IS NULL OR ${table.closes_at} IS NULL OR ${table.due_at} <= ${table.closes_at}`,
    ),
    check(
      "assessments_open_close_check",
      sql`${table.opens_at} IS NULL OR ${table.closes_at} IS NULL OR ${table.opens_at} < ${table.closes_at}`,
    ),
    uniqueIndex("assessments_institution_id_unique").on(table.institution_id, table.id),
    uniqueIndex("assessments_institution_offering_id_unique").on(
      table.institution_id,
      table.subject_offering_id,
      table.id,
    ),
    index("assessments_institution_created_at_idx").on(
      table.institution_id,
      table.created_at.desc(),
      table.id.desc(),
    ),
    index("assessments_institution_offering_due_at_idx")
      .on(
        table.institution_id,
        table.subject_offering_id,
        table.due_at.asc(),
        table.created_at.desc(),
        table.id.desc(),
      )
      .where(sql`${table.status} IN ('published','archived')`),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "assessments_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.subject_offering_id],
      foreignColumns: [subject_offerings.institution_id, subject_offerings.id],
      name: "assessments_institution_offering_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.created_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "assessments_institution_creator_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.updated_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "assessments_institution_updater_fk",
    }).onDelete("restrict"),
  ],
);

export type Assessment = typeof assessments.$inferSelect;
export type NewAssessment = typeof assessments.$inferInsert;

import { pgTable, uuid, text, uniqueIndex, check, foreignKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { subjects } from "./subjects.js";
import { academic_terms } from "./academic-terms.js";
import { academic_cohorts } from "./academic-cohorts.js";

export const subject_offerings = pgTable(
  "subject_offerings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    subject_id: uuid("subject_id").notNull(),
    academic_term_id: uuid("academic_term_id").notNull(),
    academic_cohort_id: uuid("academic_cohort_id").notNull(),
    status: text("status", { enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (table) => [
    check("subject_offerings_status_check", sql`${table.status} IN ('active', 'archived')`),
    uniqueIndex("subject_offerings_institution_term_subject_cohort_unique").on(
      table.institution_id,
      table.academic_term_id,
      table.subject_id,
      table.academic_cohort_id,
    ),
    uniqueIndex("subject_offerings_institution_id_unique").on(
      table.institution_id,
      table.id,
    ),
    uniqueIndex("subject_offerings_institution_term_status_idx").on(
      table.institution_id,
      table.academic_term_id,
      table.status,
    ),
    uniqueIndex("subject_offerings_subject_term_idx").on(
      table.subject_id,
      table.academic_term_id,
    ),
    uniqueIndex("subject_offerings_cohort_status_idx").on(
      table.academic_cohort_id,
      table.status,
    ),
    foreignKey({
      columns: [table.institution_id, table.subject_id],
      foreignColumns: [subjects.institution_id, subjects.id],
      name: "subject_offerings_institution_subject_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.academic_term_id],
      foreignColumns: [academic_terms.institution_id, academic_terms.id],
      name: "subject_offerings_institution_term_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.academic_cohort_id],
      foreignColumns: [academic_cohorts.institution_id, academic_cohorts.id],
      name: "subject_offerings_institution_cohort_fk",
    }).onDelete("restrict"),
  ],
);

export type SubjectOffering = typeof subject_offerings.$inferSelect;
export type NewSubjectOffering = typeof subject_offerings.$inferInsert;
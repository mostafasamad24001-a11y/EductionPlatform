import { foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { timestamps } from "./schema.helpers.js";

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    question_type: text("question_type", {
      enum: ["single_choice", "multiple_choice", "true_false"],
    }).notNull(),
    created_by_membership_id: uuid("created_by_membership_id"),
    ...timestamps,
  },
  (table) => [
    index("questions_institution_id_idx").on(table.institution_id),
  uniqueIndex("questions_institution_id_id_unique").on(table.institution_id, table.id),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "questions_institution_fk",
    }).onDelete("restrict"),
    // Composite FK matches migration 0036: institution_memberships("institution_id","id").
    // Nullable created_by_membership_id + ON DELETE set null (MATCH SIMPLE skips the FK when NULL).
    foreignKey({
      columns: [table.institution_id, table.created_by_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "questions_created_by_membership_fk",
    }).onDelete("set null"),
  ],
);

export type Question = typeof questions.$inferSelect;
export type NewQuestion = typeof questions.$inferInsert;

import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessment_questions } from "@education-template/database/schema";

export interface QuestionRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  assessment_id: string;
  question_type: "single_choice" | "multiple_choice" | "true_false";
  text: string;
  points: string;
  sequence: number;
  correct_boolean: boolean | null;
  created_at: Date;
  updated_at: Date;
  question_version_id: string | null;
  question_type_db?: "single_choice" | "multiple_choice" | "true_false";
}

export const questionRepository = {
  async list(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
  ): Promise<QuestionRow[]> {
    return db.execute<QuestionRow>(sql`
      SELECT 
        ${assessment_questions}.*
      FROM ${assessment_questions}
      WHERE ${assessment_questions}.institution_id = ${institutionId} AND ${assessment_questions}.assessment_id = ${assessmentId}
      ORDER BY ${assessment_questions}.sequence ASC
    `);
  },

  async findById(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
  ): Promise<QuestionRow | null> {
    const rows = await db.execute<QuestionRow>(sql`
      SELECT 
        ${assessment_questions}.*
      FROM ${assessment_questions}
      WHERE ${assessment_questions}.institution_id = ${institutionId} AND ${assessment_questions}.assessment_id = ${assessmentId} AND ${assessment_questions}.id = ${questionId}
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  async getMaxSequence(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
  ): Promise<number> {
    const rows = await db.execute<{ m: number | null }>(sql`
      SELECT MAX(sequence) as m FROM ${assessment_questions}
      WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}
    `);
    return rows[0]?.m ?? 0;
  },

  async countForAssessment(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
  ): Promise<number> {
    const rows = await db.execute<{ c: number }>(sql`
      SELECT COUNT(*)::int as c FROM ${assessment_questions}
      WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}
    `);
    return rows[0]?.c ?? 0;
  },

  async insert(
    db: DbExecutor,
    value: typeof assessment_questions.$inferInsert,
  ): Promise<QuestionRow> {
    const rows = await db
      .insert(assessment_questions)
      .values(value as typeof assessment_questions.$inferInsert)
      .returning();
    return rows[0] as unknown as QuestionRow;
  },

  async update(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
    values: Partial<typeof assessment_questions.$inferInsert>,
  ): Promise<QuestionRow | null> {
    const rows = await db
      .update(assessment_questions)
      .set(values)
      .where(
        and(
          eq(assessment_questions.institution_id, institutionId),
          eq(assessment_questions.assessment_id, assessmentId),
          eq(assessment_questions.id, questionId),
        ),
      )
      .returning();
    return (rows[0] as unknown as QuestionRow) ?? null;
  },

  async delete(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
  ): Promise<boolean> {
    const rows = await db
      .delete(assessment_questions)
      .where(
        and(
          eq(assessment_questions.institution_id, institutionId),
          eq(assessment_questions.assessment_id, assessmentId),
          eq(assessment_questions.id, questionId),
        ),
      )
      .returning({ id: assessment_questions.id });
    return rows.length > 0;
  },

  async rewriteSequences(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionIds: string[],
  ): Promise<void> {
    const offset = 1_000_000;
    for (let i = 0; i < questionIds.length; i++) {
      await db
        .update(assessment_questions)
        .set({ sequence: offset + i + 1 })
        .where(
          and(
            eq(assessment_questions.institution_id, institutionId),
            eq(assessment_questions.assessment_id, assessmentId),
            eq(assessment_questions.id, questionIds[i]!),
          ),
        );
    }
    for (let i = 0; i < questionIds.length; i++) {
      await db
        .update(assessment_questions)
        .set({ sequence: i + 1 })
        .where(
          and(
            eq(assessment_questions.institution_id, institutionId),
            eq(assessment_questions.assessment_id, assessmentId),
            eq(assessment_questions.id, questionIds[i]!),
          ),
        );
    }
  },
};


import { and, eq, inArray, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessment_question_choices } from "@education-template/database/schema";

export interface ChoiceRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  assessment_id: string;
  question_id: string;
  text: string;
  sequence: number;
  is_correct: boolean;
  created_at: Date;
  updated_at: Date;
}

export const choiceRepository = {
  async listForQuestion(
    db: DbExecutor,
    institutionId: string,
    questionId: string,
  ): Promise<ChoiceRow[]> {
    return db.execute<ChoiceRow>(sql`
      SELECT * FROM ${assessment_question_choices}
      WHERE institution_id = ${institutionId} AND question_id = ${questionId}
      ORDER BY sequence ASC
    `);
  },

  async listForQuestions(
    db: DbExecutor,
    institutionId: string,
    questionIds: string[],
  ): Promise<ChoiceRow[]> {
    if (questionIds.length === 0) return [];
    return db.select().from(assessment_question_choices).where(
      and(
        eq(assessment_question_choices.institution_id, institutionId),
        inArray(assessment_question_choices.question_id, questionIds),
      ),
    ).orderBy(assessment_question_choices.question_id, assessment_question_choices.sequence) as Promise<ChoiceRow[]>;
  },

  async findById(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
    choiceId: string,
  ): Promise<ChoiceRow | null> {
    const rows = await db.execute<ChoiceRow>(sql`
      SELECT * FROM ${assessment_question_choices}
      WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId} AND question_id = ${questionId} AND id = ${choiceId}
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  async getMaxSequence(
    db: DbExecutor,
    institutionId: string,
    questionId: string,
  ): Promise<number> {
    const rows = await db.execute<{ m: number | null }>(sql`
      SELECT MAX(sequence) as m FROM ${assessment_question_choices}
      WHERE institution_id = ${institutionId} AND question_id = ${questionId}
    `);
    return rows[0]?.m ?? 0;
  },

  async countForQuestion(
    db: DbExecutor,
    institutionId: string,
    questionId: string,
  ): Promise<number> {
    const rows = await db.execute<{ c: number }>(sql`
      SELECT COUNT(*)::int as c FROM ${assessment_question_choices}
      WHERE institution_id = ${institutionId} AND question_id = ${questionId}
    `);
    return rows[0]?.c ?? 0;
  },

  async insert(
    db: DbExecutor,
    value: typeof assessment_question_choices.$inferInsert,
  ): Promise<ChoiceRow> {
    const rows = await db
      .insert(assessment_question_choices)
      .values(value)
      .returning();
    return rows[0] as unknown as ChoiceRow;
  },

  async update(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
    choiceId: string,
    values: Partial<typeof assessment_question_choices.$inferInsert>,
  ): Promise<ChoiceRow | null> {
    const rows = await db
      .update(assessment_question_choices)
      .set(values)
      .where(
        and(
          eq(assessment_question_choices.institution_id, institutionId),
          eq(assessment_question_choices.assessment_id, assessmentId),
          eq(assessment_question_choices.question_id, questionId),
          eq(assessment_question_choices.id, choiceId),
        ),
      )
      .returning();
    return (rows[0] as unknown as ChoiceRow) ?? null;
  },

  async setCorrectFlags(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
    correctChoiceIds: string[],
  ): Promise<void> {
    const correctSet = new Set(correctChoiceIds);
    const all = await db
      .select({ id: assessment_question_choices.id })
      .from(assessment_question_choices)
      .where(
        and(
          eq(assessment_question_choices.institution_id, institutionId),
          eq(assessment_question_choices.assessment_id, assessmentId),
          eq(assessment_question_choices.question_id, questionId),
        ),
      );
    for (const row of all) {
      await db
        .update(assessment_question_choices)
        .set({ is_correct: correctSet.has(row.id) })
        .where(eq(assessment_question_choices.id, row.id));
    }
  },

  async delete(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    questionId: string,
    choiceId: string,
  ): Promise<boolean> {
    const rows = await db
      .delete(assessment_question_choices)
      .where(
        and(
          eq(assessment_question_choices.institution_id, institutionId),
          eq(assessment_question_choices.assessment_id, assessmentId),
          eq(assessment_question_choices.question_id, questionId),
          eq(assessment_question_choices.id, choiceId),
        ),
      )
      .returning({ id: assessment_question_choices.id });
    return rows.length > 0;
  },

  async compactSequences(
    db: DbExecutor,
    institutionId: string,
    questionId: string,
    orderedIds: string[],
  ): Promise<void> {
    for (let i = 0; i < orderedIds.length; i++) {
      await db
        .update(assessment_question_choices)
        .set({ sequence: i + 1 })
        .where(
          and(
            eq(assessment_question_choices.institution_id, institutionId),
            eq(assessment_question_choices.question_id, questionId),
            eq(assessment_question_choices.id, orderedIds[i]!),
          ),
        );
    }
  },
};


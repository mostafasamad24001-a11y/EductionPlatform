import { and, eq, inArray, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  assessment_attempt_answers,
  assessment_attempt_answer_choices,
  assessment_questions,
  assessment_question_choices,
} from "@education-template/database/schema";

export interface AttemptAnswerRow extends Record<string, unknown> {
  id: string;
  attempt_id: string;
  question_id: string;
  boolean_answer: boolean | null;
  created_at: Date;
}

export interface ScoringQuestionRow extends Record<string, unknown> {
  id: string;
  question_type: "single_choice" | "multiple_choice" | "true_false";
  text: string;
  points: string;
  sequence: number;
  correct_boolean: boolean | null;
}

export const answerRepository = {
  async listForAttempt(
    db: DbExecutor,
    institutionId: string,
    attemptId: string,
  ): Promise<
    Array<{
      id: string;
      attempt_id: string;
      question_id: string;
      boolean_answer: boolean | null;
      created_at: Date;
    }>
  > {
    return db.execute<AttemptAnswerRow>(sql`
      SELECT id, attempt_id, question_id, boolean_answer, created_at
      FROM ${assessment_attempt_answers}
      WHERE institution_id = ${institutionId} AND attempt_id = ${attemptId}
    `);
  },

  async listSelectedChoiceIds(
    db: DbExecutor,
    institutionId: string,
    answerIds: string[],
  ): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (answerIds.length === 0) return map;
    const rows = await db.select({
      attempt_answer_id: assessment_attempt_answer_choices.attempt_answer_id,
      choice_id: assessment_attempt_answer_choices.choice_id,
    }).from(assessment_attempt_answer_choices).where(
      and(
        eq(assessment_attempt_answer_choices.institution_id, institutionId),
        inArray(assessment_attempt_answer_choices.attempt_answer_id, answerIds),
      ),
    ) as Array<{ attempt_answer_id: string; choice_id: string }>;
    for (const r of rows) {
      const list = map.get(r.attempt_answer_id) ?? [];
      list.push(r.choice_id);
      map.set(r.attempt_answer_id, list);
    }
    return map;
  },

  async upsertChoiceAnswer(
    db: DbExecutor,
    value: {
      institution_id: string;
      subject_offering_id: string;
      assessment_id: string;
      attempt_id: string;
      question_id: string;
    },
    choiceIds: string[],
  ): Promise<{ answerId: string; selected: string[] }> {
    const existing = await db
      .select({ id: assessment_attempt_answers.id })
      .from(assessment_attempt_answers)
      .where(
        and(
          eq(assessment_attempt_answers.institution_id, value.institution_id),
          eq(assessment_attempt_answers.attempt_id, value.attempt_id),
          eq(assessment_attempt_answers.question_id, value.question_id),
        ),
      )
      .limit(1);
    let answerId: string;
    if (existing[0]) {
      answerId = existing[0].id;
      await db
        .delete(assessment_attempt_answer_choices)
        .where(
          and(
            eq(assessment_attempt_answer_choices.institution_id, value.institution_id),
            eq(assessment_attempt_answer_choices.attempt_answer_id, answerId),
          ),
        );
    } else {
      const inserted = await db
        .insert(assessment_attempt_answers)
        .values({ ...value, boolean_answer: null })
        .returning({ id: assessment_attempt_answers.id });
      answerId = inserted[0]!.id;
    }
    const selected: string[] = [];
    for (const choiceId of choiceIds) {
      await db
        .insert(assessment_attempt_answer_choices)
        .values({
          institution_id: value.institution_id,
          subject_offering_id: value.subject_offering_id,
          assessment_id: value.assessment_id,
          question_id: value.question_id,
          attempt_answer_id: answerId,
          choice_id: choiceId,
        });
      selected.push(choiceId);
    }
    return { answerId, selected };
  },

  async upsertBooleanAnswer(
    db: DbExecutor,
    value: {
      institution_id: string;
      subject_offering_id: string;
      assessment_id: string;
      attempt_id: string;
      question_id: string;
      boolean_answer: boolean;
    },
  ): Promise<{ answerId: string }> {
    const existing = await db
      .select({ id: assessment_attempt_answers.id })
      .from(assessment_attempt_answers)
      .where(
        and(
          eq(assessment_attempt_answers.institution_id, value.institution_id),
          eq(assessment_attempt_answers.attempt_id, value.attempt_id),
          eq(assessment_attempt_answers.question_id, value.question_id),
        ),
      )
      .limit(1);
    if (existing[0]) {
      await db
        .update(assessment_attempt_answers)
        .set({ boolean_answer: value.boolean_answer })
        .where(eq(assessment_attempt_answers.id, existing[0].id));
      return { answerId: existing[0].id };
    }
    const inserted = await db
      .insert(assessment_attempt_answers)
      .values(value)
      .returning({ id: assessment_attempt_answers.id });
    return { answerId: inserted[0]!.id };
  },

  async clearAnswer(
    db: DbExecutor,
    institutionId: string,
    attemptId: string,
    questionId: string,
  ): Promise<{ removed: boolean }> {
    const existing = await db
      .select({ id: assessment_attempt_answers.id })
      .from(assessment_attempt_answers)
      .where(
        and(
          eq(assessment_attempt_answers.institution_id, institutionId),
          eq(assessment_attempt_answers.attempt_id, attemptId),
          eq(assessment_attempt_answers.question_id, questionId),
        ),
      )
      .limit(1);
    if (!existing[0]) return { removed: false };
    await db
      .delete(assessment_attempt_answer_choices)
      .where(
        and(
          eq(assessment_attempt_answer_choices.institution_id, institutionId),
          eq(assessment_attempt_answer_choices.attempt_answer_id, existing[0].id),
        ),
      );
    await db
      .delete(assessment_attempt_answers)
      .where(eq(assessment_attempt_answers.id, existing[0].id));
    return { removed: true };
  },

  async countAnswersForAttempt(
    db: DbExecutor,
    institutionId: string,
    attemptId: string,
  ): Promise<number> {
    const rows = await db.execute<{ c: number }>(sql`
      SELECT COUNT(*)::int as c FROM ${assessment_attempt_answers}
      WHERE institution_id = ${institutionId} AND attempt_id = ${attemptId}
    `);
    return rows[0]?.c ?? 0;
  },

  async listQuestionsForScoring(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
  ): Promise<
    Array<{
      id: string;
      question_type: "single_choice" | "multiple_choice" | "true_false";
      text: string;
      points: string;
      sequence: number;
      correct_boolean: boolean | null;
    }>
  > {
    return db.execute<ScoringQuestionRow>(sql`
      SELECT id, question_type, text, points, sequence, correct_boolean
      FROM ${assessment_questions}
      WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}
      ORDER BY sequence ASC
    `);
  },

  async listCorrectChoicesForScoring(
    db: DbExecutor,
    institutionId: string,
    questionIds: string[],
  ): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (questionIds.length === 0) return map;
    const rows = await db.select({
      question_id: assessment_question_choices.question_id,
      id: assessment_question_choices.id,
    }).from(assessment_question_choices).where(
      and(
        eq(assessment_question_choices.institution_id, institutionId),
        inArray(assessment_question_choices.question_id, questionIds),
        eq(assessment_question_choices.is_correct, true),
      ),
    ) as Array<{ question_id: string; id: string }>;
    for (const r of rows) {
      const list = map.get(r.question_id) ?? [];
      list.push(r.id);
      map.set(r.question_id, list);
    }
    return map;
  },
};


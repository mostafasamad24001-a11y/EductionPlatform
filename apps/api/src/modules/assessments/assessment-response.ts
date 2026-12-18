import type {
  AssessmentIdentitySummary,
  AssessmentOfferingSummary,
  ManagerAssessmentAvailability,
  ManagerAssessmentSummary,
  StudentAssessmentAvailability,
  StudentAssessmentSummary,
} from "@education-template/shared";
import type { AssessmentRow, OfferingSummaryRow } from "./assessment.repository.js";
import type { QuestionRow, ChoiceRow } from "./assessment-question.repository.js";
import type { AttemptRowFull } from "./assessment-attempt.repository.js";
import { iso } from "../../lib/timezone.js";
import {
  managerAssessmentAvailability,
  studentAssessmentAvailability,
} from "./assessment-time.js";

export function toOfferingSummary(row: OfferingSummaryRow): AssessmentOfferingSummary {
  return {
    id: row.offering_id,
    subject: { id: row.subject_id, name: row.subject_name, code: row.subject_code },
    cohort: { id: row.cohort_id, name: row.cohort_name },
    term: { id: row.term_id, name: row.term_name },
    academicYear: { id: row.year_id, name: row.year_name },
  };
}

export function toStudentAssessmentSummary(input: {
  row: AssessmentRow;
  offering: AssessmentOfferingSummary;
  attemptsUsed: number;
  hasInProgressAttempt: boolean;
  now: Date;
}): StudentAssessmentSummary {
  const { row, offering, attemptsUsed, hasInProgressAttempt, now } = input;
  const availability: StudentAssessmentAvailability = studentAssessmentAvailability(
    row.status === "draft" ? "published" : row.status,
    row.opens_at,
    row.closes_at,
    now,
  );
  return {
    id: row.id,
    subjectOffering: offering,
    title: row.title,
    status: row.status === "draft" ? "published" : row.status,
    availability,
    opensAt: iso(row.opens_at),
    dueAt: iso(row.due_at),
    closesAt: iso(row.closes_at),
    timeLimitMinutes: row.time_limit_minutes,
    maxAttempts: row.max_attempts,
    attemptsUsed,
    attemptsRemaining: Math.max(0, row.max_attempts - attemptsUsed),
    canStart:
      row.status === "published" &&
      !hasInProgressAttempt &&
      (row.opens_at === null || now >= row.opens_at) &&
      (row.closes_at === null || now < row.closes_at) &&
      attemptsUsed < row.max_attempts,
    hasInProgressAttempt,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toManagerAssessmentSummary(input: {
  row: AssessmentRow;
  offering: AssessmentOfferingSummary;
  attemptCount: number;
  now: Date;
}): ManagerAssessmentSummary {
  const { row, offering, attemptCount, now } = input;
  const availability: ManagerAssessmentAvailability = managerAssessmentAvailability(
    row.status,
    row.opens_at,
    row.closes_at,
    now,
  );
  return {
    id: row.id,
    subjectOffering: offering,
    title: row.title,
    status: row.status,
    availability,
    opensAt: iso(row.opens_at),
    dueAt: iso(row.due_at),
    closesAt: iso(row.closes_at),
    timeLimitMinutes: row.time_limit_minutes,
    maxAttempts: row.max_attempts,
    shuffleQuestions: row.shuffle_questions,
    attemptCount,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toIdentitySummary(
  membershipId: string,
  summary: { display_name: string | null; avatar_url: string | null } | undefined,
): AssessmentIdentitySummary {
  return {
    membershipId,
    displayName: summary?.display_name ?? null,
    avatarUrl: summary?.avatar_url ?? null,
  };
}

export function toManagerChoiceSummary(choice: ChoiceRow) {
  return {
    id: choice.id,
    sequence: choice.sequence,
    text: choice.text,
    isCorrect: choice.is_correct,
  };
}

export function toStudentChoiceSummary(choice: ChoiceRow) {
  return {
    id: choice.id,
    sequence: choice.sequence,
    text: choice.text,
  };
}

export function toManagerQuestion(input: {
  row: QuestionRow;
  choices: ChoiceRow[];
}) {
  const { row, choices } = input;
  const base = {
    id: row.id,
    sequence: row.sequence,
    questionType: row.question_type,
    text: row.text,
    points: Number(row.points),
    correctBoolean: row.correct_boolean,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
  if (row.question_type === "true_false") {
    return base;
  }
  return { ...base, choices: choices.map(toManagerChoiceSummary) };
}

export function toStudentQuestion(input: {
  row: QuestionRow;
  choices: ChoiceRow[];
}) {
  const { row, choices } = input;
  const base = {
    id: row.id,
    sequence: row.sequence,
    questionType: row.question_type,
    text: row.text,
  };
  if (row.question_type === "true_false") {
    return base;
  }
  return { ...base, choices: choices.map(toStudentChoiceSummary) };
}

export function attemptStatusToIso(value: Date | string | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function toInProgressAttemptSummary(row: AttemptRowFull) {
  return {
    id: row.id,
    attemptNumber: row.attempt_number,
    status: "in_progress" as const,
    startedAt: new Date(row.started_at).toISOString(),
    expiresAt: attemptStatusToIso(row.expires_at),
    submittedAt: null,
    score: null,
    maxScore: null,
  };
}

export function toSubmittedAttemptSummary(row: AttemptRowFull) {
  const score = Number(row.score ?? 0);
  const max = Number(row.max_score ?? 0);
  const percentage = max > 0 ? Math.round((score / max) * 10000) / 100 : 0;
  return {
    id: row.id,
    attemptNumber: row.attempt_number,
    status: "submitted" as const,
    startedAt: new Date(row.started_at).toISOString(),
    expiresAt: attemptStatusToIso(row.expires_at),
    submittedAt: new Date(row.submitted_at!).toISOString(),
    score,
    maxScore: max,
    percentage,
  };
}

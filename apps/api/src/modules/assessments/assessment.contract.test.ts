import { describe, expect, it } from "vitest";
import {
  createAssessmentRequestSchema,
  patchAssessmentRequestSchema,
  listStudentAssessmentsQuerySchema,
  listManagerAssessmentsQuerySchema,
  assessmentOfferingDiscoveryQuerySchema,
  studentAssessmentSummarySchema,
  managerAssessmentSummarySchema,
  createQuestionRequestSchema,
  patchQuestionRequestSchema,
  createChoiceRequestSchema,
  patchChoiceRequestSchema,
  saveAnswersRequestSchema,
  listManagerAttemptRosterQuerySchema,
} from "@education-template/shared";
import {
  AssessmentNotFoundError,
  AssessmentInvalidStateError,
  AssessmentNotEligibleError,
  AssessmentMaxAttemptsReachedError,
  AssessmentAttemptAlreadySubmittedError,
  AssessmentAttemptInProgressError,
  AssessmentNotOpenError,
  AssessmentClosedError,
  AssessmentConfigFrozenError,
  AssessmentQuestionNotFoundError,
  AssessmentChoiceNotFoundError,
  AssessmentAnswerInvalidError,
  AssessmentInvalidQuestionTypeError,
  AssessmentQuestionCountExceededError,
  AssessmentChoiceCountExceededError,
  AssessmentChoiceMinCountError,
  AssessmentNotDeletableError,
  AssessmentHasAttemptsError,
} from "./assessment-errors.js";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";
import {
  toDate,
  iso,
  validateDeadlines,
  managerAssessmentAvailability,
  studentAssessmentAvailability,
} from "./assessment-time.js";
import { toHundredths, fromHundredths, percentage } from "./assessment-scoring.js";

const id = "11111111-1111-4111-8111-111111111111";
const instant = "2026-09-01T10:00:00.000+00:00";

describe("assessment shared schema contracts", () => {
  it("freezes strict create, patch, list, and question input", () => {
    expect(createAssessmentRequestSchema.parse({ subjectOfferingId: id, title: " Quiz " }))
      .toMatchObject({ subjectOfferingId: id, title: "Quiz" });
    expect(() => createAssessmentRequestSchema.parse({ subjectOfferingId: id, title: "Q", status: "published" })).toThrow();
    expect(() => patchAssessmentRequestSchema.parse({})).toThrow();
    expect(() => patchAssessmentRequestSchema.parse({ status: "published", title: "No" })).toThrow();
    expect(listStudentAssessmentsQuerySchema.parse({})).toEqual({ status: "published", limit: 20, offset: 0 });
    expect(listManagerAssessmentsQuerySchema.parse({ q: "  Math  " })).toMatchObject({ q: "Math", limit: 20, offset: 0 });
    expect(assessmentOfferingDiscoveryQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
  });

  it("rejects offset-less timestamps and preserves privacy-minimal list summaries", () => {
    expect(() => createAssessmentRequestSchema.parse({ subjectOfferingId: id, title: "Q", opensAt: "2026-09-01T10:00:00" })).toThrow();
    const value = { id, subjectOffering: { id, subject: { id, name: "Math", code: null }, cohort: { id, name: "A" },
      term: { id, name: "Term" }, academicYear: { id, name: "Year" } }, title: "Quiz", status: "published",
      availability: "open", opensAt: null, dueAt: null, closesAt: null,
      timeLimitMinutes: null, maxAttempts: 1, attemptsUsed: 0, attemptsRemaining: 1,
      canStart: true, hasInProgressAttempt: false, createdAt: instant, updatedAt: instant };
    expect(studentAssessmentSummarySchema.parse(value)).toEqual(value);
    expect(() => studentAssessmentSummarySchema.parse({ ...value, instructions: "hidden" })).toThrow();
    const mgr = { id, subjectOffering: value.subjectOffering, title: "Quiz", status: "published", availability: "open",
      opensAt: null, dueAt: null, closesAt: null, timeLimitMinutes: null, maxAttempts: 1,
      shuffleQuestions: false, attemptCount: 0, createdAt: instant, updatedAt: instant };
    expect(managerAssessmentSummarySchema.parse(mgr)).toEqual(mgr);
  });

  it("validates question creation constraints", () => {
    const base = { questionType: "single_choice" as const, text: "Q?" };
    expect(() => createQuestionRequestSchema.parse({ ...base, choices: [{ text: "A", isCorrect: true }] })).toThrow();
    expect(() => createQuestionRequestSchema.parse({ ...base, choices: [{ text: "A", isCorrect: false }, { text: "B", isCorrect: false }] })).toThrow();
    expect(() => createQuestionRequestSchema.parse({ ...base, choices: [
      { text: "A", isCorrect: true }, { text: "B", isCorrect: true }, { text: "C", isCorrect: false },
    ] })).toThrow();
    expect(createQuestionRequestSchema.parse({ ...base, choices: [
      { text: "A", isCorrect: true }, { text: "B", isCorrect: false },
    ] })).toBeTruthy();
    expect(createQuestionRequestSchema.parse({ questionType: "true_false", text: "TF?", correctBoolean: true })).toBeTruthy();
    expect(() => createQuestionRequestSchema.parse({ questionType: "true_false", text: "TF?" })).toThrow();
    expect(() => createQuestionRequestSchema.parse({ questionType: "true_false", text: "TF?", correctBoolean: true, choices: [{ text: "A", isCorrect: true }] })).toThrow();
  });

  it("validates saveAnswers dedup and strictness", () => {
    expect(saveAnswersRequestSchema.parse({ answers: [{ questionId: id, selectedChoiceIds: [id], booleanAnswer: null }] })).toBeTruthy();
    expect(() => saveAnswersRequestSchema.parse({ answers: [{ questionId: id, selectedChoiceIds: [id] }, { questionId: id, selectedChoiceIds: [id] }] })).toThrow();
    expect(() => saveAnswersRequestSchema.parse({ answers: [] })).toThrow();
  });

  it("validates patchQuestion strictness", () => {
    expect(() => patchQuestionRequestSchema.parse({})).toThrow();
    expect(() => patchQuestionRequestSchema.parse({ correctBoolean: true, correctChoiceIds: [id] })).toThrow();
  });

  it("validates choice text-only patch and reorder", () => {
    expect(createChoiceRequestSchema.parse({ text: " New " })).toEqual({ text: "New" });
    expect(patchChoiceRequestSchema.parse({ text: " Updated " })).toEqual({ text: "Updated" });
    expect(() => patchChoiceRequestSchema.parse({ text: "A", isCorrect: true })).toThrow();
  });

  it("validates roster query defaults", () => {
    expect(listManagerAttemptRosterQuerySchema.parse({})).toEqual({ limit: 20, offset: 0 });
    expect(listManagerAttemptRosterQuerySchema.parse({ limit: "50", offset: "10" })).toEqual({ limit: 50, offset: 10 });
  });
});

describe("assessment policy", () => {
  it("derives broad management only from academics.manage", () => {
    expect(resolveAssessmentAccessPolicy(id, new Set(["assessments.manage"]))).toEqual({ callerMembershipId: id, broad: false });
    expect(resolveAssessmentAccessPolicy(id, new Set(["assessments.manage", "academics.manage"]))).toEqual({ callerMembershipId: id, broad: true });
  });
});

describe("assessment time helpers", () => {
  it("toDate converts undefined/null/string", () => {
    expect(toDate(undefined)).toBeUndefined();
    expect(toDate(null)).toBeNull();
    expect(toDate(instant)).toBeInstanceOf(Date);
  });
  it("iso converts Date/null/string", () => {
    expect(iso(null)).toBeNull();
    expect(iso(new Date(instant))).toBe(new Date(instant).toISOString());
    expect(iso(instant)).toBe(new Date(instant).toISOString());
  });
  it("validateDeadlines rejects invalid order", () => {
    const opens = new Date("2026-09-02T00:00:00Z");
    const due = new Date("2026-09-01T00:00:00Z");
    expect(() => validateDeadlines(opens, due, null)).toThrow();
    expect(() => validateDeadlines(null, null, null)).not.toThrow();
  });
  it("managerAssessmentAvailability derives exact boundary states", () => {
    const now = new Date("2026-09-01T10:00:00Z");
    expect(managerAssessmentAvailability("draft", null, null, now)).toBe("draft");
    expect(managerAssessmentAvailability("archived", null, null, now)).toBe("archived");
    expect(managerAssessmentAvailability("published", new Date("2026-09-01T11:00:00Z"), null, now)).toBe("not_open");
    expect(managerAssessmentAvailability("published", null, new Date("2026-09-01T10:00:00Z"), now)).toBe("closed");
    expect(managerAssessmentAvailability("published", null, null, now)).toBe("open");
  });
  it("studentAssessmentAvailability hides draft and shows archived", () => {
    const now = new Date("2026-09-01T10:00:00Z");
    expect(studentAssessmentAvailability("draft", null, null, now)).toBe("open");
    expect(studentAssessmentAvailability("archived", null, null, now)).toBe("archived");
    expect(studentAssessmentAvailability("published", new Date("2026-09-01T11:00:00Z"), null, now)).toBe("not_open");
    expect(studentAssessmentAvailability("published", null, new Date("2026-09-01T10:00:00Z"), now)).toBe("closed");
  });
});

describe("assessment scoring", () => {
  it("toHundredths/fromHundredths roundtrip", () => {
    expect(toHundredths(85.5)).toBe(8550);
    expect(fromHundredths(8550)).toBe(85.5);
    expect(fromHundredths(8551)).toBe(85.51);
  });
  it("percentage computes correctly", () => {
    expect(percentage(85, 100)).toBe(85);
    expect(percentage(1, 3)).toBe(33.33);
    expect(percentage(0, 0)).toBe(0);
  });
});

describe("assessment error classes", () => {
  it.each([
    [new AssessmentNotFoundError(), "ASSESSMENT_NOT_FOUND", 404],
    [new AssessmentInvalidStateError(), "ASSESSMENT_INVALID_STATE", 409],
    [new AssessmentNotEligibleError(), "ASSESSMENT_NOT_ELIGIBLE", 403],
    [new AssessmentMaxAttemptsReachedError(), "ASSESSMENT_MAX_ATTEMPTS_REACHED", 409],
    [new AssessmentAttemptAlreadySubmittedError(), "ASSESSMENT_ATTEMPT_ALREADY_SUBMITTED", 409],
    [new AssessmentAttemptInProgressError(), "ASSESSMENT_ATTEMPT_IN_PROGRESS", 409],
    [new AssessmentNotOpenError(), "ASSESSMENT_NOT_OPEN", 409],
    [new AssessmentClosedError(), "ASSESSMENT_CLOSED", 409],
    [new AssessmentConfigFrozenError(), "ASSESSMENT_CONFIG_FROZEN", 409],
    [new AssessmentQuestionNotFoundError(), "ASSESSMENT_QUESTION_NOT_FOUND", 404],
    [new AssessmentChoiceNotFoundError(), "ASSESSMENT_CHOICE_NOT_FOUND", 404],
    [new AssessmentAnswerInvalidError(), "ASSESSMENT_ANSWER_INVALID", 409],
    [new AssessmentInvalidQuestionTypeError(), "ASSESSMENT_INVALID_QUESTION_TYPE", 409],
    [new AssessmentQuestionCountExceededError(), "ASSESSMENT_QUESTION_COUNT_EXCEEDED", 409],
    [new AssessmentChoiceCountExceededError(), "ASSESSMENT_CHOICE_COUNT_EXCEEDED", 409],
    [new AssessmentChoiceMinCountError(), "ASSESSMENT_CHOICE_MIN_COUNT", 409],
    [new AssessmentNotDeletableError(), "ASSESSMENT_NOT_DELETABLE", 409],
    [new AssessmentHasAttemptsError(), "ASSESSMENT_HAS_ATTEMPTS", 409],
  ])("maps exact assessment error %s to %s/%d", (error, code, statusCode) => {
    expect(error).toMatchObject({ code, statusCode });
  });
});

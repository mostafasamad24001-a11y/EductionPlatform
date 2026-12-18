import { describe, it, expect, vi } from "vitest";

vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn().mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue([]),
    execute: vi.fn().mockResolvedValue([]),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    transaction: vi.fn().mockImplementation(async (fn: (...args: unknown[]) => unknown) => fn({
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      leftJoin: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      offset: vi.fn().mockReturnThis(),
      returning: vi.fn().mockResolvedValue([]),
      execute: vi.fn().mockResolvedValue([]),
      insert: vi.fn().mockReturnThis(),
      values: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
    })),
  }),
  closeDb: vi.fn(),
}));

describe("Assessment module structure", () => {
  it("exports management routes function", async () => {
    const mod = await import("./assessment-management.routes.js");
    expect(typeof mod.assessmentManagementRoutes).toBe("function");
  });

  it("exports student routes function", async () => {
    const mod = await import("./assessment-student.routes.js");
    expect(typeof mod.assessmentStudentRoutes).toBe("function");
  });

  it("exports management service with expected methods", async () => {
    const mod = await import("./assessment-management.service.js");
    expect(typeof mod.assessmentManagementService.list).toBe("function");
    expect(typeof mod.assessmentManagementService.discovery).toBe("function");
    expect(typeof mod.assessmentManagementService.getDetail).toBe("function");
    expect(typeof mod.assessmentManagementService.create).toBe("function");
    expect(typeof mod.assessmentManagementService.patch).toBe("function");
    expect(typeof mod.assessmentManagementService.delete).toBe("function");
    expect(typeof mod.assessmentManagementService.listStudentAssessments).toBe("function");
    expect(typeof mod.assessmentManagementService.getStudentDetail).toBe("function");
  });

  it("exports question management service with expected methods", async () => {
    const mod = await import("./assessment-question.service.js");
    expect(typeof mod.questionManagementService.listQuestions).toBe("function");
    expect(typeof mod.questionManagementService.createQuestion).toBe("function");
    expect(typeof mod.questionManagementService.patchQuestion).toBe("function");
    expect(typeof mod.questionManagementService.deleteQuestion).toBe("function");
    expect(typeof mod.questionManagementService.reorderQuestions).toBe("function");
    expect(typeof mod.questionManagementService.createChoice).toBe("function");
    expect(typeof mod.questionManagementService.patchChoice).toBe("function");
    expect(typeof mod.questionManagementService.deleteChoice).toBe("function");
  });

  it("exports attempt service with expected methods", async () => {
    const mod = await import("./assessment-attempt.service.js");
    expect(typeof mod.attemptService.start).toBe("function");
    expect(typeof mod.attemptService.get).toBe("function");
    expect(typeof mod.attemptService.saveAnswers).toBe("function");
    expect(typeof mod.attemptService.submit).toBe("function");
    expect(typeof mod.attemptService.listOwnHistory).toBe("function");
    expect(typeof mod.attemptService.listRoster).toBe("function");
    expect(typeof mod.attemptService.getManagerAttemptDetail).toBe("function");
  });

  it("exports assessment error classes", async () => {
    const mod = await import("./assessment-errors.js");
    expect(typeof mod.AssessmentNotFoundError).toBe("function");
    expect(typeof mod.AssessmentAttemptNotFoundError).toBe("function");
    expect(typeof mod.AssessmentNotEligibleError).toBe("function");
    expect(typeof mod.AssessmentMaxAttemptsReachedError).toBe("function");
    expect(typeof mod.AssessmentAttemptAlreadySubmittedError).toBe("function");
    expect(typeof mod.AssessmentAttemptInProgressError).toBe("function");
    expect(typeof mod.AssessmentNotOpenError).toBe("function");
    expect(typeof mod.AssessmentClosedError).toBe("function");
    expect(typeof mod.AssessmentInvalidStateError).toBe("function");
    expect(typeof mod.AssessmentConfigFrozenError).toBe("function");
    expect(typeof mod.AssessmentQuestionNotFoundError).toBe("function");
    expect(typeof mod.AssessmentChoiceNotFoundError).toBe("function");
    expect(typeof mod.AssessmentAnswerInvalidError).toBe("function");
    expect(typeof mod.AssessmentChoiceCountExceededError).toBe("function");
    expect(typeof mod.AssessmentChoiceMinCountError).toBe("function");
    expect(typeof mod.AssessmentQuestionCountExceededError).toBe("function");
    expect(typeof mod.AssessmentInvalidQuestionTypeError).toBe("function");
  });

  it("exports assessment policy", async () => {
    const mod = await import("./assessment-policy.js");
    expect(typeof mod.resolveAssessmentAccessPolicy).toBe("function");
  });

  it("exports assessment time helpers", async () => {
    const mod = await import("./assessment-time.js");
    expect(typeof mod.toDate).toBe("function");
    expect(typeof mod.iso).toBe("function");
    expect(typeof mod.validateDeadlines).toBe("function");
    expect(typeof mod.managerAssessmentAvailability).toBe("function");
    expect(typeof mod.studentAssessmentAvailability).toBe("function");
  });

  it("exports assessment scoring helpers", async () => {
    const mod = await import("./assessment-scoring.js");
    expect(typeof mod.toHundredths).toBe("function");
    expect(typeof mod.fromHundredths).toBe("function");
    expect(typeof mod.percentage).toBe("function");
  });

  it("exports response mappers", async () => {
    const mod = await import("./assessment-response.js");
    expect(typeof mod.toOfferingSummary).toBe("function");
    expect(typeof mod.toStudentAssessmentSummary).toBe("function");
    expect(typeof mod.toManagerAssessmentSummary).toBe("function");
    expect(typeof mod.toIdentitySummary).toBe("function");
    expect(typeof mod.toManagerQuestion).toBe("function");
    expect(typeof mod.toStudentQuestion).toBe("function");
    expect(typeof mod.toInProgressAttemptSummary).toBe("function");
    expect(typeof mod.toSubmittedAttemptSummary).toBe("function");
  });
});

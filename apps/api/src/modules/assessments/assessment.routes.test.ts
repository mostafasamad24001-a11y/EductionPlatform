import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const management = vi.hoisted(() => ({
  list: vi.fn(), discovery: vi.fn(), getDetail: vi.fn(), create: vi.fn(), patch: vi.fn(), delete: vi.fn(),
  listStudentAssessments: vi.fn(), getStudentDetail: vi.fn(),
}));
const questionService = vi.hoisted(() => ({
  listQuestions: vi.fn(), createQuestion: vi.fn(), patchQuestion: vi.fn(),
  deleteQuestion: vi.fn(), reorderQuestions: vi.fn(),
  createChoice: vi.fn(), patchChoice: vi.fn(), deleteChoice: vi.fn(),
}));
const attempt = vi.hoisted(() => ({
  start: vi.fn(), get: vi.fn(), saveAnswers: vi.fn(), submit: vi.fn(),
  listOwnHistory: vi.fn(), listRoster: vi.fn(), getManagerAttemptDetail: vi.fn(),
}));
const permission = vi.hoisted(() => vi.fn((_key: string) => vi.fn(async () => undefined)));

vi.mock("./assessment-management.service.js", () => ({ assessmentManagementService: management }));
vi.mock("./assessment-question.service.js", () => ({ questionManagementService: questionService }));
vi.mock("./assessment-attempt.service.js", () => ({ attemptService: attempt }));
vi.mock("../../authorization/require-identity.js", () => ({ requireIdentity: vi.fn(async () => undefined) }));
vi.mock("../../authorization/require-tenant.js", () => ({ requireTenant: vi.fn(async (request: Record<string, unknown>) => { request.tenant = { institution: { id: "11111111-1111-4111-8111-111111111111" }, membership: { id: "22222222-2222-4222-8222-222222222222" } }; }) }));
vi.mock("../../authorization/require-authorization.js", () => ({ requireAuthorization: vi.fn(async (request: Record<string, unknown>) => { request.authorization = { permissions: new Set(["assessments.read", "assessments.manage", "assessments.take"]), roles: ["admin"] }; }) }));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: permission }));

const { assessmentManagementRoutes } = await import("./assessment-management.routes.js");
const { assessmentStudentRoutes } = await import("./assessment-student.routes.js");

const id = "11111111-1111-4111-8111-111111111111";
const now = "2026-09-01T00:00:00.000Z";
const offering = { id, subject: { id, name: "Math", code: null }, cohort: { id, name: "A" }, term: { id, name: "T" }, academicYear: { id, name: "Y" } };
const managerSummary = { id, subjectOffering: offering, title: "Quiz", status: "draft", availability: "draft",
  opensAt: null, dueAt: null, closesAt: null, timeLimitMinutes: null, maxAttempts: 1,
  shuffleQuestions: false, attemptCount: 0, createdAt: now, updatedAt: now };

async function managerApp() {
  const instance = Fastify({ logger: false });
  instance.setErrorHandler((error, _req, reply) => reply.status(error instanceof ZodError ? 400 : 500).send());
  await instance.register(assessmentManagementRoutes);
  await instance.ready();
  return instance;
}

async function studentApp() {
  const instance = Fastify({ logger: false });
  instance.setErrorHandler((error, _req, reply) => reply.status(error instanceof ZodError ? 400 : 500).send());
  await instance.register(assessmentStudentRoutes);
  await instance.ready();
  return instance;
}

const INSTITUTION = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP = "22222222-2222-4222-8222-222222222222";
const PERMISSIONS = expect.any(Set) as unknown as ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">;

afterEach(() => vi.clearAllMocks());

describe("assessment route surface contract", () => {
  it("registers exactly 23 frozen routes and no forbidden fragments", async () => {
    const instance = Fastify({ logger: false });
    await instance.register(assessmentManagementRoutes);
    await instance.register(assessmentStudentRoutes);
    await instance.ready();

    const text = instance.printRoutes({ commonPrefix: false });
    const expected = [
      // student (7)
      "GET /api/v1/me/assessments",
      "GET /api/v1/me/assessments/:assessmentId",
      "POST /api/v1/me/assessments/:assessmentId/attempts",
      "GET /api/v1/me/assessments/:assessmentId/attempts",
      "GET /api/v1/me/attempts/:attemptId",
      "PUT /api/v1/me/attempts/:attemptId/answers",
      "POST /api/v1/me/attempts/:attemptId/submit",
      // manager (16)
      "GET /api/v1/assessments",
      "POST /api/v1/assessments",
      "GET /api/v1/assessments/discovery/offerings",
      "GET /api/v1/assessments/:assessmentId",
      "PATCH /api/v1/assessments/:assessmentId",
      "DELETE /api/v1/assessments/:assessmentId",
      "GET /api/v1/assessments/:assessmentId/questions",
      "POST /api/v1/assessments/:assessmentId/questions",
      "PATCH /api/v1/assessments/:assessmentId/questions/:questionId",
      "DELETE /api/v1/assessments/:assessmentId/questions/:questionId",
      "PATCH /api/v1/assessments/:assessmentId/questions/order",
      "POST /api/v1/assessments/:assessmentId/questions/:questionId/choices",
      "PATCH /api/v1/assessments/:assessmentId/questions/:questionId/choices/:choiceId",
      "DELETE /api/v1/assessments/:assessmentId/questions/:questionId/choices/:choiceId",
      "GET /api/v1/assessments/:assessmentId/attempts",
      "GET /api/v1/assessments/:assessmentId/attempts/:attemptId",
    ].sort();

    const stack: string[] = [];
    const routes: string[] = [];
    for (const rawLine of text.split("\n")) {
      const line = rawLine.replace(/\r$/, "");
      const match = line.match(/^([│\s]*)[├└]──\s*(\S.*)\s+\(([A-Z,\s]+)\)$/);
      if (!match) continue;
      const depth = match[1]!.length / 4;
      const nodePath = match[2]!;
      while (stack.length > depth) stack.pop();
      stack.push(nodePath);
      const fullPath = stack.join("");
      const methods = match[3]!.split(",").map((m) => m.trim()).filter((m) => m !== "HEAD");
      for (const method of methods) routes.push(`${method} ${fullPath}`);
    }
    routes.sort();

    expect(routes).toEqual(expected);
    expect(routes).toHaveLength(23);
    for (const fragment of ["/student", "/manager", "/ping", "/unpublish", "/grade"]) {
      expect(text).not.toContain(fragment);
    }
    await instance.close();
  });
});

describe("assessment management HTTP contracts", () => {
  it("strictly parses manager list defaults", async () => {
    management.list.mockResolvedValueOnce({ assessments: [], institutionTimezone: "UTC", limit: 20, offset: 0, hasMore: false });
    const instance = await managerApp();
    const res = await instance.inject({ method: "GET", url: "/api/v1/assessments" });
    expect(res.statusCode).toBe(200);
    expect(management.list).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, PERMISSIONS, expect.objectContaining({ limit: 20, offset: 0 }));
    expect((await instance.inject({ method: "GET", url: "/api/v1/assessments?unknown=x" })).statusCode).toBe(400);
    await instance.close();
  });

  it("creates a strict draft assessment and forbids server-owned fields", async () => {
    management.create.mockResolvedValueOnce({ assessment: managerSummary, institutionTimezone: "UTC" });
    const instance = await managerApp();
    expect((await instance.inject({ method: "POST", url: "/api/v1/assessments", payload: { subjectOfferingId: id, title: " Quiz " } })).statusCode).toBe(201);
    expect(management.create).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, expect.any(Set), expect.objectContaining({ title: "Quiz" }), expect.objectContaining({ institutionId: INSTITUTION, actorMembershipId: MEMBERSHIP }));
    expect((await instance.inject({ method: "POST", url: "/api/v1/assessments", payload: { subjectOfferingId: id, title: "Q", status: "published" } })).statusCode).toBe(400);
    await instance.close();
  });

  it("strictly parses discovery query defaults at /discovery/offerings", async () => {
    management.discovery.mockResolvedValueOnce({ offerings: [], institutionTimezone: "UTC", limit: 50, offset: 0, hasMore: false });
    const instance = await managerApp();
    expect((await instance.inject({ method: "GET", url: "/api/v1/assessments/discovery/offerings" })).statusCode).toBe(200);
    expect(management.discovery).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, PERMISSIONS, expect.objectContaining({ limit: 50, offset: 0 }));
    expect((await instance.inject({ method: "GET", url: "/api/v1/assessments/discovery" })).statusCode).toBe(400);
    await instance.close();
  });

  it("rejects non-UUID assessmentId params", async () => {
    const instance = await managerApp();
    expect((await instance.inject({ method: "GET", url: "/api/v1/assessments/not-a-uuid" })).statusCode).toBe(400);
    expect((await instance.inject({ method: "PATCH", url: "/api/v1/assessments/not-a-uuid", payload: {} })).statusCode).toBe(400);
    await instance.close();
  });

  it("creates a question with valid body", async () => {
    questionService.createQuestion.mockResolvedValueOnce({ id, sequence: 1, questionType: "single_choice", text: "Q?", points: 1, correctBoolean: null, createdAt: now, updatedAt: now });
    const instance = await managerApp();
    expect((await instance.inject({ method: "POST", url: `/api/v1/assessments/${id}/questions`, payload: { questionType: "single_choice", text: "Q?", choices: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }] } })).statusCode).toBe(201);
    expect(questionService.createQuestion).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, PERMISSIONS, id, expect.any(Object), expect.objectContaining({ institutionId: INSTITUTION, actorMembershipId: MEMBERSHIP }));
    await instance.close();
  });

  it("rejects bad question body (missing choices)", async () => {
    const instance = await managerApp();
    expect((await instance.inject({ method: "POST", url: `/api/v1/assessments/${id}/questions`, payload: { questionType: "single_choice", text: "Q?" } })).statusCode).toBe(400);
    await instance.close();
  });

  it("reorders questions only via PATCH on /questions/order", async () => {
    questionService.reorderQuestions.mockResolvedValueOnce([]);
    const instance = await managerApp();
    expect((await instance.inject({ method: "PATCH", url: `/api/v1/assessments/${id}/questions/order`, payload: { questionIds: [id] } })).statusCode).toBe(200);
    expect(questionService.reorderQuestions).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, PERMISSIONS, id, [id], expect.objectContaining({ institutionId: INSTITUTION, actorMembershipId: MEMBERSHIP }));
    expect((await instance.inject({ method: "PUT", url: `/api/v1/assessments/${id}/questions/order`, payload: { questionIds: [id] } })).statusCode).toBe(404);
    await instance.close();
  });

  it("lists attempt roster and reads manager attempt detail", async () => {
    attempt.listRoster.mockResolvedValueOnce({ rows: [], hasMore: false, limit: 50, offset: 0 });
    attempt.getManagerAttemptDetail.mockResolvedValueOnce({ id, attemptNumber: 1, status: "submitted", startedAt: now, expiresAt: null, submittedAt: now, score: 1, maxScore: 1, percentage: 100 });
    const instance = await managerApp();
    expect((await instance.inject({ method: "GET", url: `/api/v1/assessments/${id}/attempts` })).statusCode).toBe(200);
    expect(attempt.listRoster).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, PERMISSIONS, id, 20, 0);
    expect((await instance.inject({ method: "GET", url: `/api/v1/assessments/${id}/attempts/${id}` })).statusCode).toBe(200);
    expect(attempt.getManagerAttemptDetail).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, PERMISSIONS, id, id);
    await instance.close();
  });
});

describe("assessment student HTTP contracts", () => {
  it("strictly parses student list defaults", async () => {
    management.listStudentAssessments.mockResolvedValueOnce({ assessments: [], institutionTimezone: "UTC", limit: 20, offset: 0, hasMore: false });
    const instance = await studentApp();
    expect((await instance.inject({ method: "GET", url: "/api/v1/me/assessments" })).statusCode).toBe(200);
    expect(management.listStudentAssessments).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, expect.objectContaining({ status: "published", limit: 20, offset: 0 }));
    expect((await instance.inject({ method: "GET", url: "/api/v1/me/assessments?unknown=x" })).statusCode).toBe(400);
    await instance.close();
  });

  it("reads a single published assessment", async () => {
    management.getStudentDetail.mockResolvedValueOnce({ assessment: managerSummary, institutionTimezone: "UTC" });
    const instance = await studentApp();
    const res = await instance.inject({ method: "GET", url: `/api/v1/me/assessments/${id}` });
    expect(res.statusCode).toBe(200);
    expect(management.getStudentDetail).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, id);
    await instance.close();
  });

  it("starts an attempt with POST (201)", async () => {
    attempt.start.mockResolvedValueOnce({ attempt: { id, attemptNumber: 1, status: "in_progress", startedAt: now, expiresAt: null }, questions: [], currentAnswers: [] });
    const instance = await studentApp();
    const res = await instance.inject({ method: "POST", url: `/api/v1/me/assessments/${id}/attempts` });
    expect(res.statusCode).toBe(201);
    expect(attempt.start).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, id, expect.any(Date), expect.objectContaining({ institutionId: INSTITUTION, actorMembershipId: MEMBERSHIP }));
    await instance.close();
  });

  it("reads an owned attempt (readBase)", async () => {
    attempt.get.mockResolvedValueOnce({ id, attemptNumber: 1, status: "in_progress", startedAt: now, expiresAt: null, questions: [], currentAnswers: [], result: null });
    const instance = await studentApp();
    const res = await instance.inject({ method: "GET", url: `/api/v1/me/attempts/${id}` });
    expect(res.statusCode).toBe(200);
    expect(attempt.get).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, id, expect.any(Date));
    await instance.close();
  });

  it("saves answers with PUT on /me/attempts/:attemptId/answers", async () => {
    attempt.saveAnswers.mockResolvedValueOnce({ savedQuestionIds: [id], clearedQuestionIds: [], unchangedQuestionIds: [] });
    const instance = await studentApp();
    const res = await instance.inject({ method: "PUT", url: `/api/v1/me/attempts/${id}/answers`, payload: { answers: [{ questionId: id, selectedChoiceIds: [id] }] } });
    expect(res.statusCode).toBe(200);
    expect(attempt.saveAnswers).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, id, expect.objectContaining({ answers: [{ questionId: id, selectedChoiceIds: [id] }] }), expect.any(Date), expect.objectContaining({ institutionId: INSTITUTION, actorMembershipId: MEMBERSHIP }));
    expect((await instance.inject({ method: "PATCH", url: `/api/v1/me/attempts/${id}/answers`, payload: { answers: [{ questionId: id, selectedChoiceIds: [id] }] } })).statusCode).toBe(404);
    await instance.close();
  });

  it("submits with POST", async () => {
    attempt.submit.mockResolvedValueOnce({ id, attemptNumber: 1, status: "submitted", startedAt: now, expiresAt: null, submittedAt: now, score: 1, maxScore: 1, percentage: 100 });
    const instance = await studentApp();
    const res = await instance.inject({ method: "POST", url: `/api/v1/me/attempts/${id}/submit` });
    expect(res.statusCode).toBe(200);
    expect(attempt.submit).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, id, expect.any(Date), expect.objectContaining({ institutionId: INSTITUTION, actorMembershipId: MEMBERSHIP }));
    await instance.close();
  });

  it("lists history under /me/assessments/:assessmentId/attempts", async () => {
    attempt.listOwnHistory.mockResolvedValueOnce([]);
    const instance = await studentApp();
    const res = await instance.inject({ method: "GET", url: `/api/v1/me/assessments/${id}/attempts` });
    expect(res.statusCode).toBe(200);
    expect(attempt.listOwnHistory).toHaveBeenCalledWith(INSTITUTION, MEMBERSHIP, id);
    expect(res.json().data).toEqual({ assessmentId: id, attempts: [] });
    await instance.close();
  });

  it("rejects bad answer body (empty answers)", async () => {
    const instance = await studentApp();
    expect((await instance.inject({ method: "PUT", url: `/api/v1/me/attempts/${id}/answers`, payload: { answers: [] } })).statusCode).toBe(400);
    await instance.close();
  });
});
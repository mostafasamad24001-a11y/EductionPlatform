import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { StudentAttemptPage } from "./StudentAttemptPage";
import { appLifecycleStore } from "@/lib/app-lifecycle";
import { canProceedWithNativeLeave } from "@/lib/native-navigation-state";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mocks.api(...args),
}));
vi.mock("./assessment-gate", () => ({
  useAssessmentGate: () => ({
    applicationUserId: "33333333-3333-4333-8333-333333333333",
    institutionMembershipId: "22222222-2222-4222-8222-222222222222",
    institutionId: "11111111-1111-4111-8111-111111111111",
  }),
}));
vi.mock("@/features/institution-settings/institution-settings", () => ({
  useInstitutionDateFormatters: () => ({
    formatStamp: (value: string) => value,
  }),
}));

const assessmentId = "44444444-4444-4444-8444-444444444444";
const attemptId = "55555555-5555-4555-8555-555555555555";
const questionId = "66666666-6666-4666-8666-666666666666";
const serverChoiceId = "77777777-7777-4777-8777-777777777777";
const localChoiceId = "88888888-8888-4888-8888-888888888888";

function activeAttempt() {
  return {
    attempt: { id: attemptId, attemptNumber: 1, expiresAt: null },
    questions: [{
      id: questionId,
      text: "Choose one",
      questionType: "single_choice",
      choices: [
        { id: serverChoiceId, text: "Server choice" },
        { id: localChoiceId, text: "Local choice" },
      ],
    }],
    currentAnswers: [{
      questionId,
      selectedChoiceIds: [serverChoiceId],
      booleanAnswer: null,
    }],
  };
}

function renderAttempt() {
  return render(
    <MemoryRouter initialEntries={[`/assessments/${assessmentId}/attempt/${attemptId}`]}>
      <Routes>
        <Route
          path="/assessments/:assessmentId/attempt/:attemptId"
          element={<StudentAttemptPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("StudentAttemptPage lifecycle reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.api.mockImplementation(async (path: string) => {
      if (path === `/me/attempts/${attemptId}`) return activeAttempt();
      throw new Error(`Unexpected request ${path}`);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps locally edited answers when resume returns stale server answers", async () => {
    renderAttempt();
    const localChoice = await screen.findByRole("radio", { name: "Local choice" });
    fireEvent.click(localChoice);
    expect(localChoice).toBeChecked();

    for (let pass = 0; pass < 2; pass += 1) {
      act(() => {
        appLifecycleStore.transition(false, "native");
        appLifecycleStore.transition(true, "native");
      });
      await waitFor(() =>
        expect(mocks.api).toHaveBeenCalledTimes(pass + 2),
      );
    }

    expect(localChoice).toBeChecked();
    expect(mocks.api.mock.calls.every(([path]) => path === `/me/attempts/${attemptId}`)).toBe(true);
  });

  it("saves the latest answer before a confirmed leave without submitting or replacing the attempt", async () => {
    let savedAnswers: unknown;
    mocks.api.mockImplementation(async (
      path: string,
      _institution: string,
      options?: { method?: string; body?: string },
    ) => {
      if (path === `/me/attempts/${attemptId}` && !options?.method) {
        return activeAttempt();
      }
      if (path === `/me/attempts/${attemptId}/answers` && options?.method === "PUT") {
        savedAnswers = JSON.parse(options.body ?? "{}");
        return { saved: true };
      }
      throw new Error(`Unexpected request ${options?.method ?? "GET"} ${path}`);
    });
    const confirm = vi.spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const view = renderAttempt();
    const localChoice = await screen.findByRole("radio", { name: "Local choice" });
    fireEvent.click(localChoice);

    let firstLeave: boolean | Promise<boolean> = false;
    await act(async () => {
      firstLeave = canProceedWithNativeLeave();
      expect(await firstLeave).toBe(false);
    });
    expect(localChoice).toBeChecked();
    expect(savedAnswers).toEqual({
      answers: [{
        questionId,
        selectedChoiceIds: [localChoiceId],
        booleanAnswer: null,
      }],
    });
    expect(confirm).toHaveBeenCalledWith(
      "Leave this active attempt? Your saved answers will remain available to resume. The attempt will not be submitted.",
    );

    await act(async () => {
      expect(await canProceedWithNativeLeave()).toBe(true);
    });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(mocks.api.mock.calls.filter(([path]) =>
      path === `/me/attempts/${attemptId}/answers`,
    )).toHaveLength(1);
    expect(mocks.api.mock.calls.some(([path]) => path.endsWith("/submit"))).toBe(false);
    expect(mocks.api.mock.calls.some(([path]) => path.includes("/start"))).toBe(false);

    view.unmount();
    expect(canProceedWithNativeLeave()).toBe(true);
  });

  it("reconciles an uncertain submit to the server result without resending", async () => {
    const submittedResult = {
      attemptId,
      attemptNumber: 1,
      submittedAt: "2026-10-28T12:00:00.000Z",
      score: "1",
      maxScore: "1",
      percentage: "100",
    };
    let attemptReads = 0;
    mocks.api.mockImplementation(async (path: string, _institution: string, options?: { method?: string }) => {
      if (path === `/me/attempts/${attemptId}` && !options?.method) {
        attemptReads += 1;
        return attemptReads === 1
          ? activeAttempt()
          : { submitted: true, result: submittedResult };
      }
      if (path === `/me/attempts/${attemptId}/submit` && options?.method === "POST") {
        throw new Error("submission committed but response was lost");
      }
      throw new Error(`Unexpected request ${options?.method ?? "GET"} ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAttempt();

    fireEvent.click(await screen.findByRole("button", { name: "Submit Attempt" }));
    expect(await screen.findByText("Attempt Submitted")).toBeInTheDocument();
    await waitFor(() => expect(
      mocks.api.mock.calls.filter(
        ([path, , options]) =>
          path === `/me/attempts/${attemptId}/submit` &&
          (options as { method?: string } | undefined)?.method === "POST",
      ),
    ).toHaveLength(1));
    expect(mocks.api).toHaveBeenCalledWith(
      `/me/attempts/${attemptId}`,
      "11111111-1111-4111-8111-111111111111",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("allows a user retry only after a safe read confirms the same attempt is active", async () => {
    const submittedResult = {
      attemptId,
      attemptNumber: 1,
      submittedAt: "2026-10-28T12:00:00.000Z",
      score: "1",
      maxScore: "1",
      percentage: "100",
    };
    let attemptReads = 0;
    let submitCalls = 0;
    mocks.api.mockImplementation(async (path: string, _institution: string, options?: { method?: string }) => {
      if (path === `/me/attempts/${attemptId}` && !options?.method) {
        attemptReads += 1;
        if (attemptReads === 2) throw new Error("status temporarily unavailable");
        return attemptReads >= 4
          ? { submitted: true, result: submittedResult }
          : activeAttempt();
      }
      if (path === `/me/attempts/${attemptId}/submit` && options?.method === "POST") {
        submitCalls += 1;
        if (submitCalls === 1) throw new Error("submit response lost");
        return submittedResult;
      }
      throw new Error(`Unexpected request ${options?.method ?? "GET"} ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAttempt();

    fireEvent.click(await screen.findByRole("button", { name: "Submit Attempt" }));
    const statusButton = await screen.findByRole("button", { name: "Check submission status" });
    fireEvent.click(statusButton);
    expect(await screen.findByText(/server confirms this attempt is still in progress/i)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Submit Attempt" }));

    expect(await screen.findByText("Attempt Submitted")).toBeInTheDocument();
    expect(submitCalls).toBe(2);
    expect(attemptReads).toBe(3);
  });

  it("uses the server expiry after a long background return and never reopens the attempt", async () => {
    const now = Date.now();
    const expiresAt = new Date(now + 60_000).toISOString();
    const submittedResult = {
      attemptId,
      attemptNumber: 1,
      submittedAt: new Date(now + 60_000).toISOString(),
      score: "1",
      maxScore: "1",
      percentage: "100",
    };
    let attemptReads = 0;
    vi.spyOn(Date, "now").mockReturnValue(now);
    mocks.api.mockImplementation(async (path: string) => {
      if (path === `/me/attempts/${attemptId}`) {
        attemptReads += 1;
        if (attemptReads === 1) {
          return {
            ...activeAttempt(),
            attempt: { ...activeAttempt().attempt, expiresAt },
          };
        }
        return { submitted: true, result: submittedResult };
      }
      throw new Error(`Unexpected request ${path}`);
    });
    renderAttempt();
    expect(await screen.findByText("1:00")).toBeInTheDocument();

    act(() => {
      appLifecycleStore.transition(false, "native", now);
    });
    vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    act(() => {
      appLifecycleStore.transition(true, "native", now + 61_000);
    });

    expect(await screen.findByText("Attempt Submitted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit Attempt" })).not.toBeInTheDocument();
    expect(mocks.api.mock.calls.filter(([path]) => path === `/me/attempts/${attemptId}`)).toHaveLength(2);
  });
});

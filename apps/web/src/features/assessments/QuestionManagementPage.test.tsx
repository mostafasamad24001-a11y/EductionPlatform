import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api-client";

const mocks = vi.hoisted(() => ({
  tenantApiClient: vi.fn(),
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return { ...actual, useParams: () => ({ assessmentId: "assess-1" }) };
});

vi.mock("./use-assessment-management", () => ({
  useAssessmentQuestions: () => ({
    data: { questions: [], choices: [] },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("./assessment-gate", () => ({
  useAssessmentGate: () => ({ institutionId: "inst-1", canManage: true }),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: mocks.tenantApiClient,
}));

import { QuestionManagementPage } from "./QuestionManagementPage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={["/assessments/manage/assess-1/questions"]}>
      <QueryClientProvider client={client}>
        <QuestionManagementPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("QuestionManagementPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tenantApiClient.mockResolvedValue({ question: { id: "q1" }, choices: [] });
  });

  it("associates visible labels with the authoring fields", () => {
    renderPage();
    expect(screen.getByLabelText("Question type")).toBeInTheDocument();
    expect(screen.getByLabelText("Question text")).toBeInTheDocument();
    expect(screen.getByLabelText("Points")).toBeInTheDocument();
  });

  it("blocks empty question text with a visible alert and no request", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: /add question/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Question text is required.");
    expect(mocks.tenantApiClient).not.toHaveBeenCalled();
  });

  it("submits a valid question payload once and resets the editor", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText("Question text"), "What is 2 + 2?");
    await user.click(screen.getByRole("button", { name: /add question/i }));
    await waitFor(() => expect(mocks.tenantApiClient).toHaveBeenCalledTimes(1));
    const [path, institutionId, init] = mocks.tenantApiClient.mock.calls[0] as [
      string,
      string,
      { method: string; body: string },
    ];
    expect(path).toBe("/assessments/assess-1/questions");
    expect(institutionId).toBe("inst-1");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toMatchObject({
      questionType: "single_choice",
      text: "What is 2 + 2?",
      points: 1,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Question text")).toHaveValue(""),
    );
  });

  it("surfaces server failures as a form-level alert", async () => {
    const user = userEvent.setup();
    mocks.tenantApiClient.mockRejectedValue(
      new ApiClientError(403, { code: "FORBIDDEN", message: "Forbidden" }),
    );
    renderPage();
    await user.type(screen.getByLabelText("Question text"), "Secret question");
    await user.click(screen.getByRole("button", { name: /add question/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "You do not have permission to perform this action.",
      ),
    );
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { ScheduledSessionDetailDrawer } from "./ScheduledSessionDetailDrawer";
import { ApiClientError } from "@/lib/api-client";
import type { ScheduledSessionResponse } from "@education-template/shared";

const {
  mockTenantApiClient,
  mockUseInstitution,
  mockUseAuthorization,
  mockUseAuth,
  mockUseMeBootstrap,
} = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseAuthorization: vi.fn(),
  mockUseAuth: vi.fn(),
  mockUseMeBootstrap: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));
vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mockUseInstitution(),
}));
vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
}));
vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mockUseAuth(),
}));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => mockUseMeBootstrap(),
}));

const USER = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
const INST = "33333333-3333-3333-3333-333333333333";
const SESSION = "55555555-5555-5555-5555-555555555555";

function ws(over: Partial<ScheduledSessionResponse> = {}): ScheduledSessionResponse {
  return {
    id: SESSION,
    institutionId: INST,
    subjectOfferingId: "44444444-4444-4444-4444-444444444444",
    date: "2026-02-02",
    startTime: "09:00",
    endTime: "10:00",
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
    location: "Room 101",
    notes: "Bring laptops",
    status: "scheduled",
    subject: { id: "s1", code: "CS", name: "Computer Science" },
    cohort: { id: "c1", name: "Cohort A" },
    term: { id: "t1", name: "Term 1" },
    academicYear: { id: "y1", name: "2025/26" },
    teachers: [{ membershipId: "a", displayName: "Ada Lovelace", avatarUrl: null }],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

function allowAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST,
    selectedInstitution: { membershipId: MEMBER },
    isReady: true,
  });
  mockUseMeBootstrap.mockReturnValue({ applicationUser: { id: USER } });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read",
  });
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></MemoryRouter>
    );
  };
}

describe("ScheduledSessionDetailDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("renders detail rows for a loaded session", async () => {
    mockTenantApiClient.mockResolvedValue(ws());
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={() => {}} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText("Session details");
    await screen.findByText("Computer Science");
    expect(screen.getByText("CS")).toBeInTheDocument();
    expect(screen.getByText(/9:00 AM – 10:00 AM|09:00 – 10:00/)).toBeInTheDocument();
    expect(screen.getByText("Cohort A")).toBeInTheDocument();
    expect(screen.getByText("Term 1")).toBeInTheDocument();
    expect(screen.getByText("2025/26")).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Room 101")).toBeInTheDocument();
    expect(screen.getByText("Bring laptops")).toBeInTheDocument();
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
  });

  it("does not render raw UUIDs", async () => {
    mockTenantApiClient.mockResolvedValue(ws());
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={() => {}} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText("Computer Science");
    expect(screen.queryByText(SESSION)).toBeNull();
    expect(screen.queryByText(INST)).toBeNull();
    expect(screen.queryByText("44444444-4444-4444-4444-444444444444")).toBeNull();
  });

  it("shows safe not-found message on 404", async () => {
    mockTenantApiClient.mockRejectedValue(
      new ApiClientError(404, { code: "NOT_FOUND", message: "nope" }),
    );
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={() => {}} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText(
      "Session not found or no longer accessible.",
      {},
      { timeout: 5000 },
    );
    expect(screen.queryByText(/nope/)).toBeNull();
  });

  it("shows a friendly error and Retry on other failures", async () => {
    mockTenantApiClient.mockRejectedValue(
      new ApiClientError(500, { code: "INTERNAL", message: "boom" }),
    );
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={() => {}} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText(
      "Unable to load the timetable. Please try again.",
      {},
      { timeout: 5000 },
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("is an accessible modal dialog", async () => {
    mockTenantApiClient.mockResolvedValue(ws());
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={() => {}} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText("Session details");
    const dialog = screen.getByRole("dialog", { name: "Session details" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("closes on Escape", async () => {
    mockTenantApiClient.mockResolvedValue(ws());
    const onClose = vi.fn();
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={onClose} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText("Session details");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("closes via the close button", async () => {
    mockTenantApiClient.mockResolvedValue(ws());
    const onClose = vi.fn();
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={onClose} />,
      { wrapper: createWrapper() },
    );
    await screen.findByText("Session details");
    await userEvent.click(
      screen.getByRole("button", { name: "Close session details" }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("renders a skeleton while pending", () => {
    mockTenantApiClient.mockReturnValue(
      new Promise<ScheduledSessionResponse>(() => {}),
    );
    render(
      <ScheduledSessionDetailDrawer sessionId={SESSION} onClose={() => {}} />,
      { wrapper: createWrapper() },
    );
    expect(document.querySelector(".animate-pulse")).not.toBeNull();
  });
});

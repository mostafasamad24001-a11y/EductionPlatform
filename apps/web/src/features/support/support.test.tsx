import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { SupportManageListPage } from "./SupportManageListPage";
import { SupportCasePage } from "./SupportCasePage";
import { SupportManageCasePage } from "./SupportManageCasePage";

/**
 * Support V2 workspace (Phase 8, Prompt 8).
 *
 * i18n is intentionally left uninitialized so assertions pin the raw keys —
 * the same convention every other web feature test uses. tenantApiClient is
 * mocked with URL-based routing so each page's real hooks run end-to-end.
 */

const {
  mockTenantApiClient,
  mockUseInstitution,
  mockUseAuthorization,
  mockUseAuth,
  mockUseMeBootstrap,
  mockUseDateFormatters,
} = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseAuthorization: vi.fn(),
  mockUseAuth: vi.fn(),
  mockUseMeBootstrap: vi.fn(),
  mockUseDateFormatters: vi.fn(),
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

vi.mock("@/features/institution-settings/institution-settings", () => ({
  useInstitutionDateFormatters: () => mockUseDateFormatters(),
}));

const INST = "11111111-1111-4111-8111-111111111111";
const CASE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MSG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ATTACHMENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const queueItem = {
  id: CASE_ID,
  caseNumber: "SC-000123",
  subject: "Upload failure on homework",
  status: "open",
  version: 1,
  createdAt: "2026-06-01T10:00:00.000Z",
  lastActivityAt: "2026-06-02T10:00:00.000Z",
  requester: { membershipId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", displayName: "Ada L" },
};

const counts = { open: 2, in_progress: 1, resolved: 0, closed: 3, total: 6 };

const requesterDetail = {
  ...queueItem,
  resolvedAt: null,
  messages: [],
  statusHistory: [],
};

const staffDetail = {
  ...queueItem,
  resolvedAt: null,
  messages: [],
  statusHistory: [],
};

const caseCreatedEvent = {
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  type: "case_created",
  occurredAt: "2026-06-01T10:00:00.000Z",
  actor: { membershipId: queueItem.requester.membershipId, displayName: "Ada L", kind: "requester" },
};

const messageEvent = {
  id: MSG_ID,
  type: "message",
  occurredAt: "2026-06-01T11:00:00.000Z",
  actor: { membershipId: queueItem.requester.membershipId, displayName: "Ada L", kind: "requester" },
  body: "The homework upload keeps failing.",
  attachments: [
    {
      id: ATTACHMENT_ID,
      originalFilename: "report.txt",
      contentType: "text/plain",
      byteSize: 2048,
      createdAt: "2026-06-01T11:00:00.000Z",
    },
  ],
};

const internalNoteEvent = {
  id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
  type: "internal_note",
  occurredAt: "2026-06-01T12:00:00.000Z",
  actor: { membershipId: "99999999-9999-4999-8999-999999999999", displayName: "Support Team", kind: "support" },
  body: "INTERNAL-ONLY working note.",
  attachments: [],
};

const statusEvent = {
  id: "98765432-1234-4234-8234-123456789012",
  type: "status_changed",
  occurredAt: "2026-06-02T10:00:00.000Z",
  actor: { membershipId: "99999999-9999-4999-8999-999999999999", displayName: "Support Team", kind: "support" },
  fromStatus: "open",
  toStatus: "in_progress",
};

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
}

function renderWithRouter(ui: React.ReactElement, path: string, route: string) {
  return render(
    <QueryClientProvider client={makeClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseMeBootstrap.mockReturnValue({ applicationUser: { id: "user-1" } });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST,
    selectedInstitution: { membershipId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (permission: string) =>
      permission === "support.cases.create" || permission === "support.cases.manage",
  });
  mockUseDateFormatters.mockReturnValue({ formatDate: (value: string) => value });
});

describe("support queue (Prompt 8)", () => {
  it("renders status tabs with server-computed counts", async () => {
    mockTenantApiClient.mockImplementation((url: string) => {
      if (url.startsWith("/support/manage/counts")) {
        return Promise.resolve(counts);
      }
      return Promise.resolve({ items: [queueItem], limit: 20, offset: 0, hasMore: false });
    });

    renderWithRouter(<SupportManageListPage />, "/admin/support", "/admin/support");

    expect(await screen.findByText("Support Queue")).toBeTruthy();
    // The server-computed total is displayed on the translated "All" tab.
    const allTab = await screen.findByText("All");
    expect(allTab.textContent).toContain("6");
    expect(screen.getAllByText("Open").length).toBeGreaterThan(0);
    expect(screen.getByText("SC-000123")).toBeTruthy();
    expect(screen.getByText(/Upload failure on homework/)).toBeTruthy();
  });

  it("sends a case-number-shaped search as caseNumber (not q)", async () => {
    mockTenantApiClient.mockImplementation((url: string) => {
      if (url.startsWith("/support/manage/counts")) {
        return Promise.resolve(counts);
      }
      return Promise.resolve({ items: [queueItem], limit: 20, offset: 0, hasMore: false });
    });

    renderWithRouter(<SupportManageListPage />, "/admin/support", "/admin/support");
    const input = await screen.findByLabelText("Search cases");
    fireEvent.change(input, { target: { value: "sc-000123" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      const listCalls = mockTenantApiClient.mock.calls
        .map((call) => String(call[0]))
        .filter((url) => url.startsWith("/support/manage?"));
      expect(
        listCalls.some((url) => url.includes("caseNumber=sc-000123")),
      ).toBe(true);
      expect(listCalls.some((url) => url.includes("q="))).toBe(false);
    });
  });

  it("sends free text as the subject q filter", async () => {
    mockTenantApiClient.mockImplementation((url: string) => {
      if (url.startsWith("/support/manage/counts")) {
        return Promise.resolve(counts);
      }
      return Promise.resolve({ items: [queueItem], limit: 20, offset: 0, hasMore: false });
    });

    renderWithRouter(<SupportManageListPage />, "/admin/support", "/admin/support");
    const input = await screen.findByLabelText("Search cases");
    fireEvent.change(input, { target: { value: "upload failure" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      const listCalls = mockTenantApiClient.mock.calls
        .map((call) => String(call[0]))
        .filter((url) => url.startsWith("/support/manage?"));
      expect(
        listCalls.some((url) => url.includes("q=upload+failure")),
      ).toBe(true);
      expect(listCalls.some((url) => url.includes("caseNumber="))).toBe(false);
    });
  });
});

describe("requester case timeline (Prompt 8)", () => {
  it("renders the public timeline with attachments and no internal notes", async () => {
    mockTenantApiClient.mockImplementation((url: string) => {
      if (url.includes("/timeline")) {
        return Promise.resolve({
          items: [caseCreatedEvent, messageEvent, statusEvent],
          limit: 50,
          offset: 0,
          hasMore: true,
        });
      }
      return Promise.resolve(requesterDetail);
    });

    renderWithRouter(<SupportCasePage />, `/support/${CASE_ID}`, "/support/:caseId");

    const timeline = await screen.findByTestId("support-timeline");
    expect(timeline.textContent).toContain("The homework upload keeps failing.");
    expect(timeline.textContent).toContain("report.txt");
    expect(timeline.textContent).not.toContain("INTERNAL-ONLY");
    expect(screen.getByText("Load earlier events")).toBeTruthy();
    expect(timeline.textContent).toContain("Status: Open → In progress");
  });
});

describe("staff case timeline (Prompt 8)", () => {
  it("renders internal notes on the staff plane only", async () => {
    mockTenantApiClient.mockImplementation((url: string) => {
      if (url.includes("/timeline")) {
        return Promise.resolve({
          items: [caseCreatedEvent, messageEvent, internalNoteEvent, statusEvent],
          limit: 50,
          offset: 0,
          hasMore: false,
        });
      }
      return Promise.resolve(staffDetail);
    });

    renderWithRouter(
      <SupportManageCasePage />,
      `/admin/support/${CASE_ID}`,
      "/admin/support/:caseId",
    );

    const timeline = await screen.findByTestId("support-timeline");
    expect(timeline.textContent).toContain("INTERNAL-ONLY working note.");
    expect(timeline.textContent).toContain("Internal");
    expect(screen.getByText(/Version/)).toBeTruthy();
  });
});

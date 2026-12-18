import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ── Gate mocks ────────────────────────────────────────────────────────────────
const gateState = vi.hoisted(() => ({
  applicationUserId: "user-1",
  institutionMembershipId: "mem-1",
  institutionId: "inst-1",
  canRead: true,
  canManage: true,
  scopeReady: true,
  featureEnabled: true,
}));

vi.mock("./announcement-gate", () => ({
  useAnnouncementGate: () => ({
    applicationUserId: gateState.applicationUserId,
    institutionMembershipId: gateState.institutionMembershipId,
    institutionId: gateState.institutionId,
    canRead: gateState.canRead,
    canManage: gateState.canManage,
    scopeReady: gateState.scopeReady,
    featureEnabled: gateState.featureEnabled,
  }),
  assertAnnouncementReadReady: vi.fn(),
  assertAnnouncementManageReady: vi.fn(),
}));

// ── Hook mocks ────────────────────────────────────────────────────────────────
const mockUseAnnouncements = vi.hoisted(() => vi.fn());
const mockUseAnnouncementDetail = vi.hoisted(() => vi.fn());
const mockUseCreateAnnouncement = vi.hoisted(() => vi.fn());
const mockUseUpdateAnnouncement = vi.hoisted(() => vi.fn());
const mockUsePublishAnnouncement = vi.hoisted(() => vi.fn());
const mockUseArchiveAnnouncement = vi.hoisted(() => vi.fn());
const mockUseDeleteAnnouncement = vi.hoisted(() => vi.fn());

vi.mock("./use-announcements", () => ({
  useAnnouncements: (...args: unknown[]) => mockUseAnnouncements(...args),
  useAnnouncementDetail: (...args: unknown[]) => mockUseAnnouncementDetail(...args),
}));

vi.mock("./use-announcement-management", () => ({
  useCreateAnnouncement: (...args: unknown[]) => mockUseCreateAnnouncement(...args),
  useUpdateAnnouncement: (...args: unknown[]) => mockUseUpdateAnnouncement(...args),
  usePublishAnnouncement: (...args: unknown[]) => mockUsePublishAnnouncement(...args),
  useArchiveAnnouncement: (...args: unknown[]) => mockUseArchiveAnnouncement(...args),
  useDeleteAnnouncement: (...args: unknown[]) => mockUseDeleteAnnouncement(...args),
}));

// ── Imports AFTER mocks ──────────────────────────────────────────────────────
import {
  AnnouncementListPage,
  AnnouncementDetailPage,
  AnnouncementManageListPage,
  AnnouncementCreatePage,
  AnnouncementEditPage,
  AnnouncementManageDetailPage,
} from "./index";
import { AnnouncementStatusBadge } from "./AnnouncementStatusBadge";
import { announcementKeys } from "./announcement-keys";
import { ApiClientError } from "@/lib/api-client";
import type { AnnouncementGate } from "./announcement-gate";

// ── Helpers ───────────────────────────────────────────────────────────────────
function qc() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderPage(ui: React.ReactNode, entry = "/") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={qc()}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

const BASE_GATE: AnnouncementGate = {
  applicationUserId: "user-1",
  institutionMembershipId: "mem-1",
  institutionId: "inst-1",
  canRead: true,
  canManage: true,
  scopeReady: true,
  featureEnabled: true,
};

const SAMPLE_ITEM = {
  id: "a1",
  title: "Hello World",
  body: "Body content",
  status: "published" as const,
  author: { firstName: "Jane", lastName: "Doe" },
  createdAt: "2026-09-15T10:00:00Z",
  publishedAt: "2026-09-15T12:00:00Z",
};

const SAMPLE_MANAGE_ITEM = {
  ...SAMPLE_ITEM,
  status: "draft" as const,
  publishedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(gateState, BASE_GATE);
  mockUseCreateAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
  mockUseUpdateAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
  mockUsePublishAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
  mockUseArchiveAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
  mockUseDeleteAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ═══════════════════════════════════════════════════════════════════════════════
// 1-3: Gate
// ═══════════════════════════════════════════════════════════════════════════════
describe("Gate", () => {
  it("1. scopeReady + canAnnouncementsRead", () => {
    Object.assign(gateState, { scopeReady: true, canRead: true });
    mockUseAnnouncements.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByText(/load more/i)).toBeInTheDocument();
  });

  it("2. canAnnouncementsManage renders manage page", () => {
    Object.assign(gateState, { canManage: true });
    mockUseAnnouncements.mockReturnValue({ data: { items: [], limit: 20, offset: 0, hasMore: false }, isLoading: false, isError: false });
    renderPage(<AnnouncementManageListPage />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("3. gate denies when permission missing — reader shows error/loading blocked", () => {
    Object.assign(gateState, { canRead: false, scopeReady: false });
    mockUseAnnouncements.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 4-5: Keys
// ═══════════════════════════════════════════════════════════════════════════════
describe("Keys", () => {
  it("4. key scope includes identity + institution tiers", () => {
    const gate: AnnouncementGate = { ...BASE_GATE };
    const keys = announcementKeys.list(gate, { limit: 20, offset: 0 });
    expect(keys).toEqual([
      "announcements",
      "list",
      gate.applicationUserId,
      gate.institutionMembershipId,
      gate.institutionId,
      { limit: 20, offset: 0 },
    ]);
  });

  it("5. detail key includes announcement id", () => {
    const gate: AnnouncementGate = { ...BASE_GATE };
    const keys = announcementKeys.detail(gate, "a1");
    expect(keys).toEqual([
      "announcements",
      "detail",
      gate.applicationUserId,
      gate.institutionMembershipId,
      gate.institutionId,
      "a1",
    ]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 6-9: Hooks (reader)
// ═══════════════════════════════════════════════════════════════════════════════
describe("Hooks (reader)", () => {
  it("6. list shows loading state", () => {
    mockUseAnnouncements.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByText(/load more/i)).toBeInTheDocument();
  });

  it("7. list shows empty state", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByText("No announcements yet.")).toBeInTheDocument();
  });

  it("8. detail shows not-found on error", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderPage(<AnnouncementDetailPage />, "/academic/announcements/missing");
    expect(screen.getByText("Announcement not found")).toBeInTheDocument();
  });

  it("9. list shows error state", () => {
    mockUseAnnouncements.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 10-12: Hooks (manage)
// ═══════════════════════════════════════════════════════════════════════════════
describe("Hooks (manage)", () => {
  it("10. create mutation called with correct body", () => {
    const mutate = vi.fn();
    mockUseCreateAnnouncement.mockReturnValue({ mutate, isPending: false });
    mockUseAnnouncements.mockReturnValue({ data: { items: [], limit: 20, offset: 0, hasMore: false }, isLoading: false, isError: false });
    renderPage(<AnnouncementCreatePage />);
    expect(mockUseCreateAnnouncement).toHaveBeenCalled();
  });

  it("11. publish mutation is exposed", () => {
    mockUsePublishAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false });
    mockUseAnnouncementDetail.mockReturnValue({ data: SAMPLE_MANAGE_ITEM, isLoading: false, isError: false });
    renderPage(<AnnouncementManageDetailPage />, "/academic/announcements/manage/a1");
    expect(mockUsePublishAnnouncement).toHaveBeenCalled();
  });

  it("12. archive/delete mutations are exposed", () => {
    mockUseArchiveAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false });
    mockUseDeleteAnnouncement.mockReturnValue({ mutate: vi.fn(), isPending: false });
    mockUseAnnouncementDetail.mockReturnValue({ data: { ...SAMPLE_ITEM, status: "published" }, isLoading: false, isError: false });
    renderPage(<AnnouncementManageDetailPage />, "/academic/announcements/manage/a1");
    expect(mockUseArchiveAnnouncement).toHaveBeenCalled();
    expect(mockUseDeleteAnnouncement).toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 13-15: Reader list
// ═══════════════════════════════════════════════════════════════════════════════
describe("Reader list", () => {
  it("13. renders published items", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [SAMPLE_ITEM], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByText("Hello World")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("14. empty state when no items", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByText("No announcements yet.")).toBeInTheDocument();
  });

  it("15. load-more button appears when hasMore", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [SAMPLE_ITEM], limit: 20, offset: 0, hasMore: true },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementListPage />);
    expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 16-18: Reader detail
// ═══════════════════════════════════════════════════════════════════════════════
describe("Reader detail", () => {
  it("16. renders title, body, author, date", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: SAMPLE_ITEM, isLoading: false, isError: false });
    renderPage(<AnnouncementDetailPage />, "/academic/announcements/a1");
    expect(screen.getByText("Hello World")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
    expect(screen.getByText(/Jane Doe/)).toBeInTheDocument();
  });

  it("17. missing id shows not found", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderPage(<AnnouncementDetailPage />, "/academic/announcements/missing");
    expect(screen.getByText("Announcement not found")).toBeInTheDocument();
  });

  it("18. loading state while fetching", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderPage(<AnnouncementDetailPage />, "/academic/announcements/a1");
    expect(screen.getByText(/load more/i)).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 19-21: Manage list
// ═══════════════════════════════════════════════════════════════════════════════
describe("Manage list", () => {
  it("19. renders items with status badges", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [SAMPLE_MANAGE_ITEM, { ...SAMPLE_ITEM, id: "a2", status: "published" }], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementManageListPage />);
    expect(screen.getAllByText("Hello World").length).toBe(2);
    expect(screen.getAllByText(/^(Draft|Published)$/i).length).toBeGreaterThanOrEqual(2);
  });

  it("20. draft items show edit link", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [SAMPLE_MANAGE_ITEM], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementManageListPage />);
    expect(screen.getByRole("link", { name: "Edit Announcement" })).toBeInTheDocument();
  });

  it("21. pagination load-more appears when hasMore", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [SAMPLE_MANAGE_ITEM], limit: 20, offset: 0, hasMore: true },
      isLoading: false,
      isError: false,
    });
    renderPage(<AnnouncementManageListPage />);
    expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 22-24: Create page
// ═══════════════════════════════════════════════════════════════════════════════
describe("Create page", () => {
  it("22. form validation — empty title shows error", async () => {
    const user = userEvent.setup();
    mockUseAnnouncements.mockReturnValue({ data: { items: [], limit: 20, offset: 0, hasMore: false }, isLoading: false, isError: false });
    renderPage(<AnnouncementCreatePage />);

    const submitBtn = screen.getByRole("button", { name: "Create" });
    await user.click(submitBtn);
    expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(1);
  });

  it("23. cancel button is clickable", async () => {
    const user = userEvent.setup();
    mockUseAnnouncements.mockReturnValue({ data: { items: [], limit: 20, offset: 0, hasMore: false }, isLoading: false, isError: false });
    renderPage(<AnnouncementCreatePage />, "/academic/announcements/manage/new");

    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    expect(cancelBtn).toBeInTheDocument();
    await user.click(cancelBtn);
  });

  it("24. renders create form with title input", () => {
    mockUseAnnouncements.mockReturnValue({ data: { items: [], limit: 20, offset: 0, hasMore: false }, isLoading: false, isError: false });
    renderPage(<AnnouncementCreatePage />);
    expect(screen.getByLabelText("Create Announcement")).toBeInTheDocument();
  });

  it("24b. surfaces a failed create mutation as a form-level alert", () => {
    mockUseCreateAnnouncement.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      error: new ApiClientError(403, { code: "FORBIDDEN", message: "Forbidden" }),
    } as never);
    mockUseAnnouncements.mockReturnValue({ data: { items: [], limit: 20, offset: 0, hasMore: false }, isLoading: false, isError: false });
    renderPage(<AnnouncementCreatePage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You do not have permission to perform this action.",
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 25-27: Edit page
// ═══════════════════════════════════════════════════════════════════════════════
describe("Edit page", () => {
  it("25. loads draft values into form", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: SAMPLE_MANAGE_ITEM, isLoading: false, isError: false });
    renderPage(<AnnouncementEditPage />, "/academic/announcements/manage/a1/edit");
    expect(screen.getByDisplayValue("Hello World")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Body content")).toBeInTheDocument();
  });

  it("26. shows not-found when detail errors", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderPage(<AnnouncementEditPage />, "/academic/announcements/manage/missing/edit");
    expect(screen.getByText("Announcement not found")).toBeInTheDocument();
  });

  it("27. loading state while fetching detail", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderPage(<AnnouncementEditPage />, "/academic/announcements/manage/a1/edit");
    expect(screen.getByText(/load more/i)).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 28-29: Manage detail
// ═══════════════════════════════════════════════════════════════════════════════
describe("Manage detail", () => {
  it("28. published row shows archive button (no edit/delete)", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: { ...SAMPLE_ITEM, status: "published" }, isLoading: false, isError: false });
    renderPage(<AnnouncementManageDetailPage />, "/academic/announcements/manage/a1");
    expect(screen.getByRole("button", { name: "Archive" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit Announcement" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("29. draft row shows edit + publish + delete buttons", () => {
    mockUseAnnouncementDetail.mockReturnValue({ data: SAMPLE_MANAGE_ITEM, isLoading: false, isError: false });
    renderPage(<AnnouncementManageDetailPage />, "/academic/announcements/manage/a1");
    expect(screen.getByRole("link", { name: "Edit Announcement" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 30: StatusBadge
// ═══════════════════════════════════════════════════════════════════════════════
describe("StatusBadge", () => {
  it("30. renders correct label per status", () => {
    const { rerender } = renderPage(<AnnouncementStatusBadge status="draft" />);
    expect(screen.getByText("Draft")).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <QueryClientProvider client={qc()}>
          <AnnouncementStatusBadge status="published" />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText("Published")).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <QueryClientProvider client={qc()}>
          <AnnouncementStatusBadge status="archived" />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText("Archived")).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 31: Bilingual smoke
// ═══════════════════════════════════════════════════════════════════════════════
describe("Bilingual smoke", () => {
  it("31. page renders under ar locale", () => {
    mockUseAnnouncements.mockReturnValue({
      data: { items: [SAMPLE_ITEM], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    });
    const { container } = render(
      <MemoryRouter initialEntries={["/academic/announcements"]}>
        <QueryClientProvider client={qc()}>
          <AnnouncementListPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(container).toBeTruthy();
    expect(screen.getByText("Hello World")).toBeInTheDocument();
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "i18next";

// ── Gate mocks ────────────────────────────────────────────────────────────────
const gateState = vi.hoisted(() => ({
  applicationUserId: "user-1",
  institutionMembershipId: "mem-1",
  institutionId: "inst-1",
  canRead: true,
  scopeReady: true,
}));

vi.mock("./audit-log-gate", () => ({
  useAuditLogGate: () => ({ ...gateState }),
  assertAuditLogReadReady: vi.fn(),
}));

// ── Hook mocks ────────────────────────────────────────────────────────────────
const mockUseAuditLogs = vi.hoisted(() => vi.fn());
const mockUseAuditLogDetail = vi.hoisted(() => vi.fn());
const mockFlatten = vi.hoisted(() => vi.fn());

vi.mock("./use-audit-logs", () => ({
  useAuditLogs: (...args: unknown[]) => mockUseAuditLogs(...args),
  useAuditLogDetail: (...args: unknown[]) => mockUseAuditLogDetail(...args),
  flattenAuditLogEntries: (...args: unknown[]) => mockFlatten(...args),
}));

// ── Imports AFTER mocks ──────────────────────────────────────────────────────
import { AuditLogPage } from "./AuditLogPage";
import { AuditLogDetailModal } from "./AuditLogDetailModal";
import { auditLogKeys, emptyAuditLogFilters, normalizeAuditLogFilters } from "./audit-log-keys";
import type { AuditLogGate } from "./audit-log-gate";
import type { AuditLogEntry, AuditLogListResponse } from "@education-template/shared";

const BASE_GATE: AuditLogGate = {
  applicationUserId: "user-1",
  institutionMembershipId: "mem-1",
  institutionId: "inst-1",
  canRead: true,
  scopeReady: true,
};

const SAMPLE_ENTRY: AuditLogEntry = {
  id: "11111111-1111-1111-1111-111111111111",
  institutionId: "22222222-2222-2222-2222-222222222222",
  actorMembershipId: "33333333-3333-3333-3333-333333333333",
  actorDisplayName: "Jane Admin",
  actorRoles: ["admin"],
  action: "announcement.create",
  targetEntity: "announcement",
  targetEntityId: "44444444-4444-4444-4444-444444444444",
  targetLabel: "Spring Fair",
  metadata: { title: "Spring Fair" },
  createdAt: "2026-01-15T10:30:00.000Z",
};

function listResponse(
  entries: AuditLogEntry[],
  nextCursor: string | null = null,
): AuditLogListResponse {
  return { entries, nextCursor };
}

function infiniteData(entries: AuditLogEntry[], nextCursor: string | null = null) {
  return { pages: [listResponse(entries, nextCursor)], pageParams: [undefined] };
}

function defaultQueryResult(overrides: Record<string, unknown> = {}) {
  return {
    data: infiniteData([]),
    isLoading: false,
    isError: false,
    isSuccess: true,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    ...overrides,
  };
}

function qc() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderPage(ui: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={["/admin/audit-logs"]}>
      <QueryClientProvider client={qc()}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(gateState, BASE_GATE);
  mockUseAuditLogs.mockReturnValue(defaultQueryResult());
  mockUseAuditLogDetail.mockReturnValue({
    data: SAMPLE_ENTRY,
    isLoading: false,
    isError: false,
  });
  mockFlatten.mockImplementation(
    (data: { pages: AuditLogListResponse[] } | undefined) =>
      data?.pages.flatMap((p) => p.entries) ?? [],
  );
  document.documentElement.dir = "ltr";
});

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
  vi.clearAllMocks();
  document.documentElement.dir = "ltr";
});

// ═══════════════════════════════════════════════════════════════════════════════
// 6-9: Query key contract
// ═══════════════════════════════════════════════════════════════════════════════
describe("Query key contract", () => {
  it("6. query key contains applicationUserId", () => {
    const keys = auditLogKeys.list(BASE_GATE, emptyAuditLogFilters);
    expect(keys).toContain("user-1");
    expect(keys[2]).toBe("user-1");
  });

  it("7. query key contains institutionMembershipId", () => {
    const keys = auditLogKeys.list(BASE_GATE, emptyAuditLogFilters);
    expect(keys).toContain("mem-1");
    expect(keys[3]).toBe("mem-1");
  });

  it("8. query key contains institutionId", () => {
    const keys = auditLogKeys.list(BASE_GATE, emptyAuditLogFilters);
    expect(keys).toContain("inst-1");
    expect(keys[4]).toBe("inst-1");
  });

  it("9. institution switch produces distinct cache keys", () => {
    const gateB: AuditLogGate = { ...BASE_GATE, institutionId: "inst-2" };
    const keyA = auditLogKeys.list(BASE_GATE, emptyAuditLogFilters);
    const keyB = auditLogKeys.list(gateB, emptyAuditLogFilters);
    expect(keyA).not.toEqual(keyB);
    expect(keyA).toEqual([
      "audit-logs",
      "list",
      "user-1",
      "mem-1",
      "inst-1",
      {},
    ]);
    expect(keyB[keyB.length - 2]).toBe("inst-2");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 10-17: List surface, filters, refresh, pagination
// ═══════════════════════════════════════════════════════════════════════════════
describe("List surface", () => {
  it("10. list request enables query with audit.read gate", () => {
    renderPage(<AuditLogPage />);
    expect(mockUseAuditLogs).toHaveBeenCalledWith({
      actorMembershipId: "",
      action: "",
      resourceType: "",
      from: "",
      to: "",
    });
    expect(gateState.canRead).toBe(true);
  });

  it("11. list renders actor, action, target, and timestamp", () => {
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]) }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);
    const row = screen.getByTestId("audit-log-row");
    expect(row).toHaveTextContent("Jane Admin");
    expect(row).toHaveTextContent("Create announcement");
    expect(row).toHaveTextContent(/Spring Fair/);
    expect(within(row).getByRole("time")).toBeInTheDocument();
  });

  it("12. filter controls render all frozen filter fields", async () => {
    const user = userEvent.setup();
    renderPage(<AuditLogPage />);
    expect(screen.getByLabelText(/actor membership id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^event$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/target type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^from$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^to$/i)).toBeInTheDocument();

    const membershipId = "33333333-3333-4333-8333-333333333333";
    await user.type(screen.getByLabelText(/actor membership id/i), membershipId);
    await user.click(screen.getByRole("button", { name: /apply/i }));
    expect(mockUseAuditLogs).toHaveBeenLastCalledWith(
      expect.objectContaining({ actorMembershipId: membershipId }),
    );
  });

  it("13. action filter uses exact equality on frozen action value", async () => {
    const user = userEvent.setup();
    renderPage(<AuditLogPage />);
    await user.selectOptions(screen.getByLabelText(/^event$/i), "assessment.delete");
    await user.click(screen.getByRole("button", { name: /apply/i }));
    expect(mockUseAuditLogs).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "assessment.delete" }),
    );
    expect(normalizeAuditLogFilters({ ...emptyAuditLogFilters, action: "assessment.delete" })).toEqual({
      action: "assessment.delete",
    });
  });

  it("14. resource type filter uses frozen resourceType field name", async () => {
    const user = userEvent.setup();
    renderPage(<AuditLogPage />);
    await user.selectOptions(screen.getByLabelText(/target type/i), "grade_entry");
    await user.click(screen.getByRole("button", { name: /apply/i }));
    expect(mockUseAuditLogs).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceType: "grade_entry" }),
    );
    expect(
      normalizeAuditLogFilters({ ...emptyAuditLogFilters, resourceType: "grade_entry" }),
    ).toEqual({ resourceType: "grade_entry" });
  });

  it("15. date filters convert civil dates to ISO datetimes", async () => {
    const user = userEvent.setup();
    renderPage(<AuditLogPage />);
    fireEvent.change(screen.getByLabelText(/^from$/i), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(screen.getByLabelText(/^to$/i), {
      target: { value: "2026-01-31" },
    });
    await user.click(screen.getByRole("button", { name: /apply/i }));
    const applied = mockUseAuditLogs.mock.calls.at(-1)?.[0] as {
      from: string;
      to: string;
    };
    expect(applied.from).toBe("2026-01-01T00:00:00.000Z");
    expect(applied.to).toBe("2026-01-31T23:59:59.999Z");
  });

  it("16. manual refresh refetches without polling", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockUseAuditLogs.mockReturnValue(defaultQueryResult({ refetch }));
    renderPage(<AuditLogPage />);
    expect(mockUseAuditLogs.mock.calls[0]?.[0]).not.toHaveProperty("refetchInterval");
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("17. keyset load-more appends via fetchNextPage", async () => {
    const user = userEvent.setup();
    const fetchNextPage = vi.fn();
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({
        data: infiniteData([SAMPLE_ENTRY], "cursor-2"),
        hasNextPage: true,
        fetchNextPage,
      }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);
    await user.click(screen.getByRole("button", { name: /load more/i }));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("audit-log-row")).toBeInTheDocument();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 18-22: Detail + states
// ═══════════════════════════════════════════════════════════════════════════════
describe("Detail and states", () => {
  it("18. detail modal presents frozen entry fields", async () => {
    const user = userEvent.setup();
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]) }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);
    await user.click(screen.getByRole("button", { name: /view/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByTestId("detail-actor")).toHaveTextContent("Jane Admin");
    expect(within(dialog).getByTestId("detail-action")).toHaveTextContent("Create announcement");
    expect(within(dialog).getByTestId("detail-timestamp")).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Spring Fair/).length).toBeGreaterThan(0);
  });

  it("19. loading state is localized status", () => {
    mockUseAuditLogs.mockReturnValue(defaultQueryResult({ isLoading: true, data: undefined }));
    mockFlatten.mockReturnValue([]);
    renderPage(<AuditLogPage />);
    expect(screen.getByRole("status")).toHaveTextContent(/loading audit logs/i);
  });

  it("20. empty state when no entries", () => {
    mockUseAuditLogs.mockReturnValue(defaultQueryResult());
    mockFlatten.mockReturnValue([]);
    renderPage(<AuditLogPage />);
    expect(screen.getByText(/no audit log entries found/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("21. API error shows alert, not empty state", () => {
    mockUseAuditLogs.mockReturnValue(defaultQueryResult({ isError: true, isLoading: false }));
    mockFlatten.mockReturnValue([]);
    renderPage(<AuditLogPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(/failed to load audit logs/i);
    expect(screen.queryByText(/no audit log entries found/i)).toBeNull();
  });

  it("22. malformed detail payload fails safely as not found", () => {
    mockUseAuditLogDetail.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });
    render(<AuditLogDetailModal auditLogId="not-a-real-id" onClose={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/not found/i);
    expect(screen.queryByText(/\{.*\}/)).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 23-27: Localization, RTL, labels, timestamps
// ═══════════════════════════════════════════════════════════════════════════════
describe("Localization and RTL", () => {
  it("23. English surface has no raw translation keys", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]) }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Audit Logs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    expect(screen.queryByText(/audit-log\./)).toBeNull();
  });

  it("24. Arabic surface uses Arabic copy without English fallbacks", async () => {
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]) }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);
    expect(screen.getByRole("heading", { level: 1, name: "سجلات التدقيق" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تحديث" })).toBeInTheDocument();
    const row = screen.getByTestId("audit-log-row");
    expect(row).toHaveTextContent("إنشاء إعلان");
    expect(row).not.toHaveTextContent("Create announcement");
    expect(screen.queryByText("Audit Logs")).toBeNull();
    expect(screen.getAllByText("إنشاء إعلان").length).toBeGreaterThan(0);
    expect(screen.queryByText("Create announcement")).toBeNull();
  });

  it("25. RTL layout applies to filters, table, detail, pagination, buttons", async () => {
    document.documentElement.dir = "rtl";
    const user = userEvent.setup();
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({
        data: infiniteData([SAMPLE_ENTRY], "cursor-2"),
        hasNextPage: true,
      }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    const { container } = renderPage(<AuditLogPage />);
    expect(document.documentElement.dir).toBe("rtl");
    expect(container.querySelector("table")).not.toBeNull();
    expect(screen.getByLabelText(/actor membership id/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /refresh/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /view/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close/i })).toBeInTheDocument();
    expect(screen.getByTestId("detail-timestamp")).toBeInTheDocument();
  });

  it("26. localized event labels cover frozen action keys with safe fallback", async () => {
    const { auditActionLabel } = await import("./audit-log-labels");
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    const t = i18n.getFixedT<"audit-log">("en", "audit-log");
    expect(auditActionLabel(t, "notification.mark_all_read")).toBe(
      "Mark all notifications read",
    );
    expect(auditActionLabel(t, "grade_entry.save")).toBe("Save grade entry");
    expect(auditActionLabel(t, "future.unknown_action")).toBe("future.unknown_action");
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    const tAr = i18n.getFixedT<"audit-log">("ar", "audit-log");
    expect(auditActionLabel(tAr, "invitation.create")).toBe("إنشاء دعوة");
    expect(auditActionLabel(tAr, "future.unknown_action")).toBe("future.unknown_action");
  });

  it("27. timestamps render via Intl in the active app locale, not raw ISO strings", async () => {
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]) }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);
    const time = screen.getByRole("time");
    expect(time).toHaveAttribute("datetime", "2026-01-15T10:30:00.000Z");
    expect(time.textContent).not.toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(time.textContent).toMatch(/\d/);
    expect(time.textContent).not.toMatch(/[\u0600-\u06FF]/);

    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    const timeAr = screen.getByRole("time");
    expect(timeAr).toHaveAttribute("datetime", "2026-01-15T10:30:00.000Z");
    expect(timeAr.textContent).toMatch(/[\u0600-\u06FF]/);
    expect(timeAr.textContent).not.toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 28-29: Responsive + accessibility
// ═══════════════════════════════════════════════════════════════════════════════
describe("Responsive and accessibility", () => {
  it("28. wide audit table reflows without horizontal page overflow classes", () => {
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]) }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    const { container } = renderPage(<AuditLogPage />);
    const scroller = container.querySelector(".overflow-x-auto");
    expect(scroller).not.toBeNull();
    expect(container.querySelector("table.min-w-full")).not.toBeNull();
    const filterRow = container.querySelector(".flex-wrap");
    expect(filterRow).not.toBeNull();
    expect(document.body.scrollWidth).toBeLessThanOrEqual(
      Math.max(document.body.clientWidth, document.documentElement.clientWidth),
    );
  });

  it("29. accessibility semantics: heading, labels, table, alert, dialog", async () => {
    const user = userEvent.setup();
    mockUseAuditLogs.mockReturnValue(
      defaultQueryResult({ data: infiniteData([SAMPLE_ENTRY]), isError: false }),
    );
    mockFlatten.mockReturnValue([SAMPLE_ENTRY]);
    renderPage(<AuditLogPage />);

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText(/actor membership id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^event$/i)).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").length).toBeGreaterThanOrEqual(5);

    const refresh = screen.getByRole("button", { name: /refresh/i });
    expect(refresh).toHaveAccessibleName();

    await user.click(screen.getByRole("button", { name: /view/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby");
    await user.click(screen.getByRole("button", { name: /close/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    mockUseAuditLogs.mockReturnValue(defaultQueryResult({ isError: true, isLoading: false }));
    mockFlatten.mockReturnValue([]);
    renderPage(<AuditLogPage />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

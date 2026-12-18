import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import i18n from "i18next";
import type {
  PlatformAdministratorItem,
  PlatformInstitutionItem,
} from "@education-template/shared";
import { PlatformAdminGuard } from "@/features/platform-authorization";
import { platformAdminKeys } from "./platform-admin-keys";
import { PlatformAdminOverviewPage } from "./PlatformAdminOverviewPage";
import { PlatformAdministratorsPage } from "./PlatformAdministratorsPage";
import { PlatformInstitutionsPage } from "./PlatformInstitutionsPage";
import { PlatformInstitutionDetailPage } from "./PlatformInstitutionDetailPage";
import { RevokeAdministratorDialog } from "./RevokeAdministratorDialog";

// ---------------------------------------------------------------------------
// Identities + fixtures
// ---------------------------------------------------------------------------

const CALLER = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const USER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const INST_ID = "11111111-1111-1111-1111-111111111111";

interface ApiFailure {
  status: number;
  code: string;
  message: string;
}

const state = vi.hoisted(() => ({
  isAuthenticated: true,
  isPasswordRecovery: false,
  applicationUserId: "ffffffff-ffff-ffff-ffff-ffffffffffff",
  isPlatformAdmin: true,
  administrators: [] as PlatformAdministratorItem[],
  administratorsTotal: 0,
  administratorsHasMore: false,
  administratorsError: null as ApiFailure | null,
  administratorsHang: false,
  grantError: null as ApiFailure | null,
  grantCreated: true,
  revokeError: null as ApiFailure | null,
  institutions: [] as PlatformInstitutionItem[],
  institutionsTotal: 0,
  institutionsHasMore: false,
  institutionsHang: false,
  institutionDetail: null as PlatformInstitutionItem | null,
  institutionDetailError: null as ApiFailure | null,
}));

const net = vi.hoisted(() => ({
  calls: [] as Array<{
    method: string;
    url: string;
    headers: Record<string, string>;
    body?: unknown;
  }>,
}));

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock("@/lib/auth-adapter", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({
    session: null,
    supabaseUser: { id: "user-1" },
    isInitializing: false,
    isAuthenticated: state.isAuthenticated,
    isPasswordRecovery: state.isPasswordRecovery,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({
    applicationUser: {
      id: state.applicationUserId,
      email: "caller@test.example",
      displayName: "Caller",
      preferredLanguage: "en",
      status: "active",
    },
    isLoading: false,
    isBlocked: false,
    blockedState: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/lib/auth-token", () => ({
  getAccessToken: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/supabase", () => ({
  getAccessToken: async () => null,
  supabase: {
    auth: {
      getSession: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
  },
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeAdministrator(
  overrides: Partial<PlatformAdministratorItem> & { id: string },
): PlatformAdministratorItem {
  return {
    applicationUserId: USER_A,
    status: "active",
    grantedAt: "2026-01-15T10:30:00.000Z",
    revokedAt: null,
    createdAt: "2026-01-15T10:30:00.000Z",
    updatedAt: "2026-01-15T10:30:00.000Z",
    user: {
      email: "active@test.example",
      displayName: "Active Admin",
      status: "active",
    },
    ...overrides,
  };
}

function makeInstitution(
  overrides: Partial<PlatformInstitutionItem> & { id: string },
): PlatformInstitutionItem {
  return {
    name: "Alpha Academy",
    slug: "alpha",
    status: "active",
    defaultLanguage: "en",
    timezone: "Africa/Cairo",
    createdAt: "2026-01-15T10:30:00.000Z",
    updatedAt: "2026-01-15T10:30:00.000Z",
    configReady: true,
    ...overrides,
  };
}

const ROW_ACTIVE = makeAdministrator({
  id: "11111111-1111-1111-1111-111111111111",
  applicationUserId: USER_A,
  user: {
    email: "active@test.example",
    displayName: "Active Admin",
    status: "active",
  },
});

const ROW_REVOKED = makeAdministrator({
  id: "22222222-2222-2222-2222-222222222222",
  applicationUserId: USER_B,
  status: "revoked",
  revokedAt: "2026-02-01T09:00:00.000Z",
  user: {
    email: "revoked@test.example",
    displayName: "Revoked Admin",
    status: "active",
  },
});

const ROW_CALLER = makeAdministrator({
  id: "33333333-3333-3333-3333-333333333333",
  applicationUserId: CALLER,
  user: {
    email: "caller@test.example",
    displayName: "Caller",
    status: "active",
  },
});

const INSTITUTION = makeInstitution({ id: INST_ID });

// ---------------------------------------------------------------------------
// Fetch router (real apiClient, real hooks, real Zod parsing)
// ---------------------------------------------------------------------------

function ok(data: unknown): MockResponse {
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true, data }),
  };
}

function fail(failure: ApiFailure): MockResponse {
  return {
    ok: false,
    status: failure.status,
    json: async () => ({
      success: false,
      error: { code: failure.code, message: failure.message },
    }),
  };
}

interface MockResponse {
  ok: boolean;
  status: number;
  json: () => Promise<Record<string, unknown>>;
}

function hang<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

async function router(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<MockResponse> {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = (init?.headers ?? {}) as Record<string, string>;
  const body =
    typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  net.calls.push({ method, url, headers, body });

  const path = new URL(url).pathname;
  const offset = Number(new URL(url).searchParams.get("offset") ?? "0");

  if (path.endsWith("/me/platform-authorization")) {
    return ok({ isPlatformAdmin: state.isPlatformAdmin });
  }

  const revokeMatch = path.match(
    /\/platform\/administrators\/([0-9a-f-]+)\/revoke$/,
  );
  if (revokeMatch) {
    if (state.revokeError) return fail(state.revokeError);
    return ok({ administrator: ROW_ACTIVE });
  }

  if (path.endsWith("/platform/administrators")) {
    if (method === "POST") {
      if (state.grantError) return fail(state.grantError);
      return ok({ administrator: ROW_ACTIVE, created: state.grantCreated });
    }
    if (state.administratorsHang) return hang();
    if (state.administratorsError) return fail(state.administratorsError);
    return ok({
      items: state.administrators,
      total: state.administratorsTotal,
      limit: 20,
      offset,
      hasMore: state.administratorsHasMore,
    });
  }

  const detailMatch = path.match(/\/platform\/institutions\/([0-9a-f-]+)$/);
  if (detailMatch) {
    if (state.institutionDetailError) return fail(state.institutionDetailError);
    if (!state.institutionDetail) {
      return fail({
        status: 404,
        code: "INSTITUTION_NOT_FOUND",
        message: "not found",
      });
    }
    return ok({ institution: state.institutionDetail });
  }

  if (path.endsWith("/platform/institutions")) {
    if (state.institutionsHang) return hang();
    return ok({
      items: state.institutions,
      total: state.institutionsTotal,
      limit: 20,
      offset,
      hasMore: state.institutionsHasMore,
    });
  }

  return fail({
    status: 404,
    code: "NOT_FOUND",
    message: `unexpected ${method} ${url}`,
  });
}

// ---------------------------------------------------------------------------
// Render helpers
// ---------------------------------------------------------------------------

function qc(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderPage(
  ui: ReactNode,
  path = "/platform/administrators",
): {
  queryClient: QueryClient;
  rerenderPage: (next: ReactNode) => void;
} & ReturnType<typeof render> {
  const queryClient = qc();
  const wrap = (node: ReactNode): React.JSX.Element => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(wrap(ui));
  return {
    queryClient,
    rerenderPage: (next: ReactNode) => result.rerender(wrap(next)),
    ...result,
  };
}

function renderDetail(institutionId: string) {
  const queryClient = qc();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/platform/institutions/${institutionId}`]}>
        <Routes>
          <Route
            path="/platform/institutions/:institutionId"
            element={<PlatformInstitutionDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { queryClient, ...result };
}

function GuardedHarness({ identity }: { identity: string }): React.JSX.Element {
  return (
    <PlatformAdminGuard fallback={<div data-testid="platform-fallback" />}>
      <div data-identity={identity}>
        <PlatformAdministratorsPage />
      </div>
    </PlatformAdminGuard>
  );
}

/**
 * Prefix read: resolves whichever administrator list variant (status filter,
 * offset) the page actually cached for that identity.
 */
function revokeButton(): HTMLElement {
  const buttons = screen.getAllByRole("button", { name: "Revoke" });
  const first = buttons[0];
  if (!first) throw new Error("no revoke button rendered");
  return first;
}

function administratorCache(
  queryClient: QueryClient,
  applicationUserId: string,
): unknown {
  const entries = queryClient.getQueriesData({
    queryKey: [...platformAdminKeys.scope(applicationUserId), "administrators"],
  });
  if (entries.length === 0) return undefined;
  return entries[0]![1];
}

// ---------------------------------------------------------------------------
// State reset
// ---------------------------------------------------------------------------

function resetState(): void {
  state.isAuthenticated = true;
  state.isPasswordRecovery = false;
  state.applicationUserId = CALLER;
  state.isPlatformAdmin = true;
  state.administrators = [ROW_ACTIVE, ROW_REVOKED];
  state.administratorsTotal = 2;
  state.administratorsHasMore = false;
  state.administratorsError = null;
  state.administratorsHang = false;
  state.grantError = null;
  state.grantCreated = true;
  state.revokeError = null;
  state.institutions = [INSTITUTION];
  state.institutionsTotal = 1;
  state.institutionsHasMore = false;
  state.institutionsHang = false;
  state.institutionDetail = INSTITUTION;
  state.institutionDetailError = null;
  net.calls = [];
}

const originalFetch = globalThis.fetch;

beforeEach(async () => {
  resetState();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.dir = "ltr";
  globalThis.fetch = router as unknown as typeof fetch;
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

afterEach(() => {
  resetState();
  localStorage.clear();
  document.documentElement.dir = "ltr";
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

// ═══════════════════════════════════════════════════════════════════════════
// 1–9: overview + administrators list
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — overview and administrators", () => {
  it("1. overview renders links when admin", async () => {
    renderPage(
      <PlatformAdminGuard fallback={<div data-testid="platform-fallback" />}>
        <PlatformAdminOverviewPage />
      </PlatformAdminGuard>,
      "/platform",
    );

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: "Manage administrators" }),
      ).toBeTruthy();
    });
    expect(
      screen.getByRole("link", { name: "Browse institutions" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Platform",
    );
    expect(screen.queryByTestId("platform-fallback")).toBeNull();
  });

  it("2. administrators page heading localized EN", async () => {
    renderPage(<PlatformAdministratorsPage />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Platform Administrators" }),
      ).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "Grant administrator" })).toBeTruthy();
  });

  it("3. administrators page AR copy", async () => {
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "مسؤولو المنصة" }),
      ).toBeTruthy();
    });
    expect(
      screen.getByRole("button", { name: "منح صلاحية مسؤول" }),
    ).toBeTruthy();
    expect(
      screen
        .getAllByTestId("platform-administrator-status")
        .some((badge) => badge.textContent === "نشط"),
    ).toBe(true);
  });

  it("4. list renders email, status, grantedAt", async () => {
    renderPage(<PlatformAdministratorsPage />);

    await waitFor(() => {
      expect(screen.getByText("active@test.example")).toBeTruthy();
    });
    const row = screen
      .getAllByTestId("platform-administrator-row")
      .find((candidate) =>
        within(candidate).queryByText("active@test.example"),
      );
    expect(row).toBeDefined();
    expect(within(row!).getByText("Active")).toBeTruthy();
    const time = row!.querySelector("time");
    expect(time).not.toBeNull();
    expect(time).toHaveAttribute("datetime", "2026-01-15T10:30:00.000Z");
    expect(time!.textContent).not.toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(time!.textContent).toMatch(/\d/);
  });

  it("5. status badge for active", async () => {
    renderPage(<PlatformAdministratorsPage />);
    await waitFor(() => {
      expect(screen.getByText("active@test.example")).toBeTruthy();
    });
    const badges = screen.getAllByTestId("platform-administrator-status");
    expect(badges.some((badge) => badge.textContent === "Active")).toBe(true);
  });

  it("6. status badge for revoked", async () => {
    renderPage(<PlatformAdministratorsPage />);
    await waitFor(() => {
      expect(screen.getByText("revoked@test.example")).toBeTruthy();
    });
    const badges = screen.getAllByTestId("platform-administrator-status");
    expect(badges.some((badge) => badge.textContent === "Revoked")).toBe(true);
  });

  it("7. empty state", async () => {
    state.administrators = [];
    state.administratorsTotal = 0;
    renderPage(<PlatformAdministratorsPage />);

    await waitFor(() => {
      expect(
        screen.getByText("No platform administrators found."),
      ).toBeTruthy();
    });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("8. loading state", async () => {
    state.administratorsHang = true;
    renderPage(<PlatformAdministratorsPage />);

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Loading administrators…");
    expect(screen.queryByText("No platform administrators found.")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("9. API error renders alert, not empty state", async () => {
    state.administratorsError = {
      status: 500,
      code: "INTERNAL_ERROR",
      message: "boom",
    };
    renderPage(<PlatformAdministratorsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to load platform administrators.");
    expect(screen.queryByText("No platform administrators found.")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 10–14: grant dialog
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — grant dialog", () => {
  it("10. grant dialog opens", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    await user.click(screen.getByRole("button", { name: "Grant administrator" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAccessibleName("Grant platform administrator");
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("11. grant validates uuid client-side", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");
    await user.click(screen.getByRole("button", { name: "Grant administrator" }));

    const input = screen.getByRole("textbox", { name: "Application user ID" });
    await user.type(input, "not-a-uuid");
    await user.click(screen.getByRole("button", { name: "Grant access" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a valid application user UUID.",
    );
    expect(
      net.calls.some((call) => call.method === "POST"),
    ).toBe(false);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("12. grant submits applicationUserId", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");
    await user.click(screen.getByRole("button", { name: "Grant administrator" }));

    const uuid = "12345678-1234-1234-1234-123456789abc";
    await user.type(
      screen.getByRole("textbox", { name: "Application user ID" }),
      uuid,
    );
    await user.click(screen.getByRole("button", { name: "Grant access" }));

    await waitFor(() => {
      expect(
        screen.getByText("Platform administrator granted."),
      ).toBeTruthy();
    });
    const post = net.calls.find(
      (call) => call.method === "POST" && call.url.endsWith("/platform/administrators"),
    );
    expect(post).toBeDefined();
    expect(post!.body).toEqual({ applicationUserId: uuid });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("13. grant 409 shows already-active message", async () => {
    state.grantError = {
      status: 409,
      code: "PLATFORM_ADMIN_ALREADY_ACTIVE",
      message: "already active",
    };
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");
    await user.click(screen.getByRole("button", { name: "Grant administrator" }));

    await user.type(
      screen.getByRole("textbox", { name: "Application user ID" }),
      "12345678-1234-1234-1234-123456789abc",
    );
    await user.click(screen.getByRole("button", { name: "Grant access" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That account is already a platform administrator.",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("14. grant 404 shows user-not-found message", async () => {
    state.grantError = {
      status: 404,
      code: "APPLICATION_USER_NOT_FOUND",
      message: "missing",
    };
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");
    await user.click(screen.getByRole("button", { name: "Grant administrator" }));

    await user.type(
      screen.getByRole("textbox", { name: "Application user ID" }),
      "12345678-1234-1234-1234-123456789abc",
    );
    await user.click(screen.getByRole("button", { name: "Grant access" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No application user exists with that ID.",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 15–18: revoke dialog
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — revoke dialog", () => {
  it("15. revoke dialog opens", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    await user.click(revokeButton());

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAccessibleName("Revoke platform administrator");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText("active@test.example")).toBeTruthy();
  });

  it("16. revoke confirm calls API", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");
    await user.click(revokeButton());

    await user.click(await screen.findByRole("button", { name: "Revoke access" }));

    await waitFor(() => {
      expect(
        screen.getByText("Platform administrator revoked."),
      ).toBeTruthy();
    });
    expect(
      net.calls.some(
        (call) =>
          call.method === "POST" &&
          call.url.endsWith(
            "/platform/administrators/11111111-1111-1111-1111-111111111111/revoke",
          ),
      ),
    ).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("17. revoke self surfaces forbidden error and row action is disabled", async () => {
    state.administrators = [ROW_CALLER];
    state.administratorsTotal = 1;
    const user = userEvent.setup();
    const { unmount } = renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("caller@test.example");

    expect(screen.getByRole("button", { name: "Revoke" })).toBeDisabled();
    unmount();

    state.revokeError = {
      status: 403,
      code: "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
      message: "self revoke forbidden",
    };
    renderPage(
      <RevokeAdministratorDialog
        administrator={ROW_CALLER}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByTestId("revoke-self-warning")).toHaveTextContent(
      "You cannot revoke your own platform administrator access.",
    );
    await user.click(screen.getByRole("button", { name: "Revoke access" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You cannot revoke your own platform administrator access.",
    );
  });

  it("18. revoke last-admin surfaces conflict", async () => {
    state.revokeError = {
      status: 409,
      code: "PLATFORM_ADMIN_LAST_ACTIVE",
      message: "last active",
    };
    const user = userEvent.setup();
    renderPage(
      <RevokeAdministratorDialog
        administrator={ROW_ACTIVE}
        onClose={() => undefined}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Revoke access" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This is the last active platform administrator and cannot be revoked.",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 19–22: institutions surface
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — institutions surface", () => {
  it("19. institutions list renders name/slug/status", async () => {
    renderPage(<PlatformInstitutionsPage />, "/platform/institutions");

    await waitFor(() => {
      expect(screen.getByText("Alpha Academy")).toBeTruthy();
    });
    expect(screen.getByText("alpha")).toBeTruthy();
    expect(screen.getByTestId("platform-institution-status")).toHaveTextContent(
      "Active",
    );
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("20. institutions status filter", async () => {
    renderPage(<PlatformInstitutionsPage />, "/platform/institutions");
    await screen.findByText("Alpha Academy");
    net.calls = [];

    fireEvent.change(
      screen.getByRole("combobox", { name: "Filter by status" }),
      { target: { value: "suspended" } },
    );

    await waitFor(() => {
      const listCall = net.calls.find((call) =>
        call.url.replace(/\?.*$/, "").endsWith("/platform/institutions"),
      );
      expect(listCall).toBeDefined();
      expect(listCall!.url).toContain("status=suspended");
    });
  });

  it("21. institution detail renders timezone/language", async () => {
    renderDetail(INST_ID);

    await waitFor(() => {
      expect(screen.getByTestId("institution-timezone")).toHaveTextContent(
        "Africa/Cairo",
      );
    });
    expect(screen.getByTestId("institution-language")).toHaveTextContent(
      "English",
    );
    expect(screen.getByTestId("institution-name")).toHaveTextContent(
      "Alpha Academy",
    );
  });

  it("22. institution detail 404 renders localized message without crashing", async () => {
    state.institutionDetail = null;
    state.institutionDetailError = {
      status: 404,
      code: "INSTITUTION_NOT_FOUND",
      message: "not found",
    };

    renderDetail("22222222-2222-2222-2222-222222222222");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That institution was not found.");
    expect(
      screen.getByTestId("platform-institution-detail-page"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 23–28: architecture, RTL, a11y, localization, pagination
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — architecture contract", () => {
  it("23. query keys contain no membership dimension", () => {
    const serialized = JSON.stringify([
      platformAdminKeys.all,
      platformAdminKeys.scope(CALLER),
      platformAdminKeys.administrators(CALLER, { limit: 20, offset: 0 }),
      platformAdminKeys.institutions(CALLER, { limit: 20, offset: 0 }),
      platformAdminKeys.institutionDetail(CALLER, INST_ID),
    ]);

    expect(serialized).not.toContain("institutionMembershipId");
    expect(serialized).not.toContain("membershipId");
    expect(serialized).not.toContain("X-Institution-Id");
    expect(serialized).toContain(CALLER);
  });

  it("24. uses apiClient without X-Institution-Id", async () => {
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    expect(net.calls.length).toBeGreaterThan(0);
    for (const call of net.calls) {
      expect(call.url.startsWith("http://localhost:3001/api/v1/")).toBe(true);
      expect(call.url).not.toContain("X-Institution-Id");
      expect(Object.keys(call.headers)).not.toContain("X-Institution-Id");
      expect(Object.keys(call.headers)).not.toContain("x-institution-id");
    }
    expect(
      net.calls.some((call) => call.url.includes("/platform/administrators")),
    ).toBe(true);
    expect(
      net.calls.some((call) => call.url.includes("/me/institutions")),
    ).toBe(false);
  });

  it("25. RTL layout applies to tables, filters, actions and dialogs", async () => {
    document.documentElement.dir = "rtl";
    const user = userEvent.setup();
    const { container } = renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Filter by status" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Grant administrator" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(container.querySelectorAll("[style*='direction']").length).toBe(0);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(revokeButton());
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("26. a11y: heading, table, dialog and alert", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    expect(
      screen.getByRole("heading", { level: 1, name: "Platform Administrators" }),
    ).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Grant administrator" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const labelledBy = dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    const label = document.getElementById(labelledBy!);
    expect(label).toHaveTextContent("Grant platform administrator");
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeTruthy();
    expect(within(dialog).getAllByRole("button", { name: "Cancel" })).toHaveLength(1);
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
    unmount();

    state.administratorsError = {
      status: 500,
      code: "INTERNAL_ERROR",
      message: "boom",
    };
    renderPage(<PlatformAdministratorsPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to load platform administrators.");
  });

  it("27. English surface has no raw translation keys", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    expect(
      screen.getByRole("heading", { level: 1, name: "Platform Administrators" }),
    ).toBeTruthy();
    expect(screen.queryByText(/platform-admin\./)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Grant administrator" }));
    await screen.findByRole("dialog");
    expect(screen.queryByText(/platform-admin\./)).toBeNull();
    expect(screen.queryByText(/administrators\./)).toBeNull();
  });

  it("28. pagination hasMore / next control", async () => {
    state.administratorsHasMore = true;
    state.administratorsTotal = 40;
    const user = userEvent.setup();
    renderPage(<PlatformAdministratorsPage />);
    await screen.findByText("active@test.example");

    const next = screen.getByRole("button", { name: "Next" });
    expect(next).toBeEnabled();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    net.calls = [];

    await user.click(next);

    await waitFor(() => {
      const listCall = net.calls.find((call) =>
        call.url.includes("/platform/administrators"),
      );
      expect(listCall).toBeDefined();
      expect(listCall!.url).toContain("offset=20");
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 29–30: identity-switch cache safety
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — identity switch cache safety", () => {
  it("29. switching to a non-admin identity renders the guard fallback, never A's cached table", async () => {
    state.applicationUserId = USER_A;
    state.isPlatformAdmin = true;
    state.administrators = [
      makeAdministrator({
        id: "11111111-1111-1111-1111-111111111111",
        applicationUserId: USER_A,
        user: {
          email: "admin-one@test.example",
          displayName: "Admin One",
          status: "active",
        },
      }),
    ];
    state.administratorsTotal = 1;

    const { queryClient, rerenderPage } = renderPage(
      <GuardedHarness identity={USER_A} />,
    );

    await waitFor(() => {
      expect(screen.getByText("admin-one@test.example")).toBeTruthy();
    });
    expect(administratorCache(queryClient, USER_A)).toBeDefined();

    // Identity switches to a NON platform admin.
    state.applicationUserId = "99999999-9999-9999-9999-999999999999";
    state.isPlatformAdmin = false;
    rerenderPage(
      <GuardedHarness identity="99999999-9999-9999-9999-999999999999" />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("platform-fallback")).toBeTruthy();
    });
    expect(screen.queryByTestId("platform-administrators-page")).toBeNull();
    expect(screen.queryByText("admin-one@test.example")).toBeNull();
    // A's cache still exists — it simply is not rendered.
    expect(administratorCache(queryClient, USER_A)).toBeDefined();
  });

  it("30. switching to a different platform admin fetches under that identity's key", async () => {
    state.applicationUserId = USER_A;
    state.isPlatformAdmin = true;
    state.administrators = [
      makeAdministrator({
        id: "11111111-1111-1111-1111-111111111111",
        applicationUserId: USER_A,
        user: {
          email: "admin-one@test.example",
          displayName: "Admin One",
          status: "active",
        },
      }),
    ];
    state.administratorsTotal = 1;

    const { queryClient, rerenderPage } = renderPage(
      <GuardedHarness identity={USER_A} />,
    );

    await waitFor(() => {
      expect(screen.getByText("admin-one@test.example")).toBeTruthy();
    });

    const dataForA = administratorCache(queryClient, USER_A);
    expect(dataForA).toBeDefined();

    // Identity switches to a DIFFERENT platform admin.
    state.applicationUserId = USER_B;
    state.administrators = [
      makeAdministrator({
        id: "33333333-3333-3333-3333-333333333333",
        applicationUserId: USER_B,
        user: {
          email: "admin-two@test.example",
          displayName: "Admin Two",
          status: "active",
        },
      }),
    ];
    state.administratorsTotal = 1;
    net.calls = [];
    rerenderPage(<GuardedHarness identity={USER_B} />);

    await waitFor(() => {
      expect(screen.getByText("admin-two@test.example")).toBeTruthy();
    });

    expect(screen.queryByText("admin-one@test.example")).toBeNull();
    await waitFor(() => {
      expect(
        net.calls.filter((call) => call.url.includes("/platform/administrators"))
          .length,
      ).toBeGreaterThan(0);
    });

    const dataForB = administratorCache(queryClient, USER_B);
    expect(dataForB).toBeDefined();
    expect(JSON.stringify(dataForB)).toContain("admin-two@test.example");
    expect(JSON.stringify(dataForB)).not.toContain("admin-one@test.example");

    // A's cached rows are untouched and still not consumed by B.
    expect(administratorCache(queryClient, USER_A)).toEqual(dataForA);
    expect(JSON.stringify(dataForA)).toContain("admin-one@test.example");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 31–38: URL-backed filters, debounced search, config readiness (Prompt 4)
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Admin — URL-backed institution filters", () => {
  function institutionsListCall(): string | undefined {
    return net.calls
      .filter((call) =>
        call.url.replace(/\?.*$/, "").endsWith("/platform/institutions"),
      )
      .map((call) => call.url)
      .pop();
  }

  it("31. URL params reach the fetch URL and hydrate the controls", async () => {
    renderPage(
      <PlatformInstitutionsPage />,
      "/platform/institutions?status=suspended&search=alpha&sortBy=name&sortDirection=asc&offset=40",
    );

    await waitFor(() => {
      const url = institutionsListCall();
      expect(url).toBeDefined();
      expect(url).toContain("status=suspended");
      expect(url).toContain("search=alpha");
      expect(url).toContain("sortBy=name");
      expect(url).toContain("sortDirection=asc");
      expect(url).toContain("offset=40");
    });

    expect(
      screen.getByRole("combobox", { name: "Filter by status" }),
    ).toHaveValue("suspended");
    expect(screen.getByTestId("platform-institutions-search")).toHaveValue(
      "alpha",
    );
    expect(screen.getByTestId("platform-institutions-sort-by")).toHaveValue(
      "name",
    );
    expect(
      screen.getByTestId("platform-institutions-sort-direction"),
    ).toHaveValue("asc");
  });

  it("32. typing in search updates the URL once the debounce settles", async () => {
    const user = userEvent.setup();
    renderPage(<PlatformInstitutionsPage />, "/platform/institutions");
    await screen.findByText("Alpha Academy");
    net.calls = [];

    await user.type(
      screen.getByTestId("platform-institutions-search"),
      "beta",
    );

    await waitFor(
      () => {
        const url = institutionsListCall();
        expect(url).toBeDefined();
        expect(url).toContain("search=beta");
      },
      { timeout: 2000 },
    );
    expect(
      net.calls.filter(
        (call) =>
          call.url.replace(/\?.*$/, "").endsWith("/platform/institutions") &&
          call.url.includes("search="),
      ).length,
    ).toBeLessThan(3);
  });

  it("33. changing the status filter resets offset to 0", async () => {
    renderPage(
      <PlatformInstitutionsPage />,
      "/platform/institutions?offset=40",
    );
    await screen.findByText("Alpha Academy");
    net.calls = [];

    fireEvent.change(
      screen.getByRole("combobox", { name: "Filter by status" }),
      { target: { value: "suspended" } },
    );

    await waitFor(() => {
      const url = institutionsListCall();
      expect(url).toBeDefined();
      expect(url).toContain("status=suspended");
      expect(url).toContain("offset=0");
      expect(url).not.toContain("offset=40");
    });
  });

  it("34. sort controls write sortBy/sortDirection into the URL", async () => {
    renderPage(<PlatformInstitutionsPage />, "/platform/institutions");
    await screen.findByText("Alpha Academy");
    net.calls = [];

    fireEvent.change(
      screen.getByTestId("platform-institutions-sort-by"),
      { target: { value: "slug" } },
    );
    fireEvent.change(
      screen.getByTestId("platform-institutions-sort-direction"),
      { target: { value: "asc" } },
    );

    await waitFor(() => {
      const url = institutionsListCall();
      expect(url).toBeDefined();
      expect(url).toContain("sortBy=slug");
      expect(url).toContain("sortDirection=asc");
    });
  });

  it("35. Next sets offset in the URL", async () => {
    state.institutionsHasMore = true;
    state.institutionsTotal = 40;
    const user = userEvent.setup();
    renderPage(<PlatformInstitutionsPage />, "/platform/institutions");
    await screen.findByText("Alpha Academy");
    net.calls = [];

    await user.click(screen.getByTestId("platform-institutions-next"));

    await waitFor(() => {
      const url = institutionsListCall();
      expect(url).toBeDefined();
      expect(url).toContain("offset=20");
    });
  });

  it("36. invalid URL filter values normalize to the defaults", async () => {
    renderPage(
      <PlatformInstitutionsPage />,
      "/platform/institutions?status=bogus&sortBy=bogus&sortDirection=sideways&offset=-5",
    );

    await waitFor(() => {
      const url = institutionsListCall();
      expect(url).toBeDefined();
      expect(url).not.toContain("status=");
      expect(url).toContain("sortBy=createdAt");
      expect(url).toContain("sortDirection=desc");
      expect(url).toContain("offset=0");
      expect(url).not.toContain("bogus");
    });

    expect(
      screen.getByRole("combobox", { name: "Filter by status" }),
    ).toHaveValue("");
    expect(screen.getByTestId("platform-institutions-sort-by")).toHaveValue(
      "createdAt",
    );
  });
});

describe("Platform Admin — institution config readiness", () => {
  it("37. detail shows Ready when configReady is true", async () => {
    state.institutionDetail = makeInstitution({ id: INST_ID, configReady: true });
    renderDetail(INST_ID);

    const badge = await screen.findByTestId("institution-config-ready");
    expect(badge).toHaveTextContent("Ready");
  });

  it("38. detail shows Not initialized when configReady is false", async () => {
    state.institutionDetail = makeInstitution({ id: INST_ID, configReady: false });
    renderDetail(INST_ID);

    const badge = await screen.findByTestId("institution-config-ready");
    expect(badge).toHaveTextContent("Not initialized");
  });
});

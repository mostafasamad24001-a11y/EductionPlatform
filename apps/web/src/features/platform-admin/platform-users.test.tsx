import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import { render, screen, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import i18n from "i18next";
import type { PlatformUserDetail, PlatformUserItem } from "@education-template/shared";
import { platformAdminKeys } from "./platform-admin-keys";
import { PlatformUsersPage } from "./PlatformUsersPage";
import { PlatformUserDetailPage } from "./PlatformUserDetailPage";

// ---------------------------------------------------------------------------
// Identities + fixtures
// ---------------------------------------------------------------------------

const CALLER = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const USER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

interface ApiFailure {
  status: number;
  code: string;
  message: string;
}

const state = vi.hoisted(() => ({
  isAuthenticated: true,
  isPasswordRecovery: false,
  applicationUserId: "ffffffff-ffff-ffff-ffff-ffffffffffff",
  users: [] as PlatformUserItem[],
  usersTotal: 0,
  usersHasMore: false,
  usersError: null as ApiFailure | null,
  userDetail: null as PlatformUserDetail | null,
  userDetailError: null as ApiFailure | null,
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

function makeUser(overrides: Partial<PlatformUserItem> & { id: string }): PlatformUserItem {
  return {
    email: "user@test.example",
    displayName: "Test User",
    status: "active",
    preferredLanguage: "en",
    membershipCount: 1,
    activeMembershipCount: 1,
    createdAt: "2026-01-15T10:30:00.000Z",
    updatedAt: "2026-02-01T09:00:00.000Z",
    ...overrides,
  };
}

function makeMembership(
  overrides: Partial<PlatformUserDetail["memberships"][number]> & {
    membershipId: string;
  },
): PlatformUserDetail["memberships"][number] {
  return {
    status: "active",
    joinedAt: "2026-01-20T08:00:00.000Z",
    roles: ["teacher"],
    institution: {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Alpha Academy",
      slug: "alpha",
      status: "active",
    },
    ...overrides,
  };
}

const USER_ROW_A = makeUser({ id: USER_A, email: "ada@test.example", displayName: "Ada Lovelace" });
const USER_ROW_B = makeUser({ id: USER_B, email: "bob@test.example", displayName: "Bob Farouk" });

const USER_DETAIL: PlatformUserDetail = {
  ...USER_ROW_A,
  membershipCount: 2,
  activeMembershipCount: 1,
  memberships: [
    makeMembership({ membershipId: "11111111-1111-1111-1111-111111111111" }),
    makeMembership({
      membershipId: "22222222-2222-2222-2222-222222222222",
      status: "suspended",
      roles: ["student"],
      institution: {
        id: "33333333-3333-3333-3333-333333333333",
        name: "Beta Institute",
        slug: "beta",
        status: "suspended",
      },
    }),
  ],
};

// ---------------------------------------------------------------------------
// Fetch router (real apiClient, real hooks, real Zod parsing)
// ---------------------------------------------------------------------------

interface MockResponse {
  ok: boolean;
  status: number;
  json: () => Promise<Record<string, unknown>>;
}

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
  net.calls.push({ method, url, headers });

  const path = new URL(url).pathname;
  const offset = Number(new URL(url).searchParams.get("offset") ?? "0");

  if (path.endsWith("/me/platform-authorization")) {
    return ok({ isPlatformAdmin: true });
  }

  const detailMatch = path.match(/\/platform\/users\/([0-9a-f-]+)$/);
  if (detailMatch) {
    if (state.userDetailError) return fail(state.userDetailError);
    if (!state.userDetail) {
      return fail({
        status: 404,
        code: "APPLICATION_USER_NOT_FOUND",
        message: "not found",
      });
    }
    return ok({ user: state.userDetail });
  }

  if (path.endsWith("/platform/users")) {
    if (state.usersError) return fail(state.usersError);
    return ok({
      items: state.users,
      total: state.usersTotal,
      limit: 20,
      offset,
      hasMore: state.usersHasMore,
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

function renderList(search = "") {
  const queryClient = qc();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/platform/users${search}`]}>
        <Routes>
          <Route path="/platform/users" element={<PlatformUsersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { queryClient, ...result };
}

function renderDetail(userId: string) {
  const queryClient = qc();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/platform/users/${userId}`]}>
        <Routes>
          <Route
            path="/platform/users/:applicationUserId"
            element={<PlatformUserDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { queryClient, ...result };
}

/** Every directory request this test has issued. */
function directoryCalls(): Array<(typeof net.calls)[number]> {
  return net.calls.filter((call) =>
    new URL(call.url).pathname.includes("/platform/users"),
  );
}

function listCallUrls(): string[] {
  return directoryCalls()
    .filter((call) => !new URL(call.url).pathname.match(/\/platform\/users\/[0-9a-f-]+$/))
    .map((call) => call.url);
}

function resetState(): void {
  state.isAuthenticated = true;
  state.isPasswordRecovery = false;
  state.applicationUserId = CALLER;
  state.users = [USER_ROW_A, USER_ROW_B];
  state.usersTotal = 2;
  state.usersHasMore = false;
  state.usersError = null;
  state.userDetail = USER_DETAIL;
  state.userDetailError = null;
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
// A — global user directory list
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Users — directory list", () => {
  it("1: renders rows with email, name, status and membership summary", async () => {
    renderList();
    const page = await screen.findByTestId("platform-users-page");
    expect(page).toBeInTheDocument();

    const rows = await screen.findAllByTestId("platform-user-row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("ada@test.example")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("1 active of 1 institution memberships")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("Bob Farouk")).toBeInTheDocument();
  });

  it("2: row View link targets the frozen detail route", async () => {
    renderList();
    const rows = await screen.findAllByTestId("platform-user-row");
    const link = within(rows[0]!).getByRole("link", { name: "View" });
    expect(link).toHaveAttribute("href", `/platform/users/${USER_A}`);
  });

  it("3: issues a single GET with defaults and no tenant header", async () => {
    renderList();
    await screen.findAllByTestId("platform-user-row");

    const calls = directoryCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("GET");
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get("limit")).toBe("20");
    expect(url.searchParams.get("offset")).toBe("0");
    expect(url.searchParams.get("sortBy")).toBe("createdAt");
    expect(url.searchParams.get("sortDirection")).toBe("desc");
    expect(url.searchParams.get("status")).toBeNull();
    expect(url.searchParams.get("search")).toBeNull();
    const headerNames = Object.keys(calls[0]!.headers).map((h) => h.toLowerCase());
    expect(headerNames).not.toContain("x-institution-id");
  });

  it("4: empty directory renders the localized empty state", async () => {
    state.users = [];
    state.usersTotal = 0;
    renderList();
    expect(await screen.findByText("No users found.")).toBeInTheDocument();
    expect(screen.queryByTestId("platform-user-row")).not.toBeInTheDocument();
  });

  it("5: list failure renders a localized alert and Retry refetches", async () => {
    state.usersError = { status: 500, code: "BOOM", message: "boom" };
    renderList();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to load users.");

    state.usersError = null;
    state.users = [USER_ROW_A];
    state.usersTotal = 1;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findAllByTestId("platform-user-row")).toHaveLength(1);
    expect(listCallUrls()).toHaveLength(2);
  });

  it("6: status filter change sends status and resets offset", async () => {
    renderList("?offset=40");
    await screen.findAllByTestId("platform-user-row");

    await userEvent.selectOptions(screen.getByTestId("platform-users-status"), "active");
    await waitFor(() => {
      const urls = listCallUrls();
      const last = new URL(urls[urls.length - 1]!);
      expect(last.searchParams.get("status")).toBe("active");
      expect(last.searchParams.get("offset")).toBe("0");
    });
  });

  it("7: debounced search reaches the request only once the input settles", async () => {
    renderList();
    await screen.findAllByTestId("platform-user-row");

    const input = screen.getByTestId("platform-users-search");
    await userEvent.type(input, "ada");
    expect(listCallUrls().every((u) => new URL(u).searchParams.get("search") !== "ada")).toBe(true);

    await waitFor(
      () => {
        const urls = listCallUrls();
        const last = new URL(urls[urls.length - 1]!);
        expect(last.searchParams.get("search")).toBe("ada");
      },
      { timeout: 3000 },
    );
    expect(listCallUrls().filter((u) => new URL(u).searchParams.get("search") === "ada")).toHaveLength(1);
  });

  it("8: sort controls are reflected in the request", async () => {
    renderList();
    await screen.findAllByTestId("platform-user-row");

    await userEvent.selectOptions(screen.getByTestId("platform-users-sort-by"), "email");
    await userEvent.selectOptions(
      screen.getByTestId("platform-users-sort-direction"),
      "asc",
    );
    await waitFor(() => {
      const urls = listCallUrls();
      const last = new URL(urls[urls.length - 1]!);
      expect(last.searchParams.get("sortBy")).toBe("email");
      expect(last.searchParams.get("sortDirection")).toBe("asc");
    });
  });

  it("9: pagination summary and Next page offset", async () => {
    state.usersTotal = 3;
    state.usersHasMore = true;
    renderList();
    await screen.findAllByTestId("platform-user-row");

    expect(await screen.findByText("Showing 1–2 of 3")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("platform-users-next"));
    await waitFor(() => {
      const urls = listCallUrls();
      const last = new URL(urls[urls.length - 1]!);
      expect(last.searchParams.get("offset")).toBe("20");
    });
  });

  it("10: malformed URL params fall back to safe defaults", async () => {
    state.usersHasMore = false;
    renderList("?sortBy=bogus&sortDirection=sideways&status=nope&offset=-5");
    await screen.findAllByTestId("platform-user-row");

    const urls = listCallUrls();
    const last = new URL(urls[urls.length - 1]!);
    expect(last.searchParams.get("sortBy")).toBe("createdAt");
    expect(last.searchParams.get("sortDirection")).toBe("desc");
    expect(last.searchParams.get("status")).toBeNull();
    expect(last.searchParams.get("offset")).toBe("0");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// B — user detail
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Users — detail", () => {
  it("11: renders identity fields and membership counts", async () => {
    renderDetail(USER_A);
    await screen.findByTestId("platform-user-email");
    const page = screen.getByTestId("platform-user-detail-page");
    expect(within(page).getByTestId("platform-user-email")).toHaveTextContent(
      "ada@test.example",
    );
    expect(within(page).getByTestId("platform-user-display-name")).toHaveTextContent(
      "Ada Lovelace",
    );
    expect(within(page).getByTestId("platform-user-language")).toHaveTextContent(
      "English",
    );
    expect(
      within(page).getByTestId("platform-user-membership-count"),
    ).toHaveTextContent("1 active of 2 institution memberships");
  });

  it("12: renders one row per membership with institution and role keys", async () => {
    renderDetail(USER_A);
    await screen.findAllByTestId("platform-user-membership-row");
    const rows = screen.getAllByTestId("platform-user-membership-row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByTestId("membership-institution")).toHaveTextContent(
      "Alpha Academy",
    );
    expect(within(rows[0]!).getByTestId("membership-roles")).toHaveTextContent("teacher");
    expect(within(rows[1]!).getByTestId("membership-institution")).toHaveTextContent(
      "Beta Institute",
    );
    expect(within(rows[1]!).getByTestId("membership-status")).toHaveTextContent(
      "Suspended",
    );
  });

  it("13: detail request is a GET for the target id with no tenant header", async () => {
    renderDetail(USER_A);
    await screen.findByTestId("platform-user-email");

    const calls = directoryCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("GET");
    expect(new URL(calls[0]!.url).pathname).toMatch(
      new RegExp(`/platform/users/${USER_A}$`),
    );
    const headerNames = Object.keys(calls[0]!.headers).map((h) => h.toLowerCase());
    expect(headerNames).not.toContain("x-institution-id");
  });

  it("14: detail is cached under the target-scoped query key", async () => {
    const { queryClient } = renderDetail(USER_A);
    await screen.findByTestId("platform-user-email");
    await waitFor(() => {
      expect(
        queryClient.getQueryData(platformAdminKeys.userDetail(CALLER, USER_A)),
      ).toBeDefined();
    });
    expect(
      queryClient.getQueryData(platformAdminKeys.userDetail(CALLER, USER_B)),
    ).toBeUndefined();
  });

  it("15: missing user renders the localized not-found alert", async () => {
    state.userDetailError = {
      status: 404,
      code: "APPLICATION_USER_NOT_FOUND",
      message: "not found",
    };
    renderDetail(USER_B);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No application user exists with that ID.");
    expect(screen.queryByTestId("platform-user-membership-row")).not.toBeInTheDocument();
  });

  it("16: a user with no memberships renders the empty overview copy", async () => {
    state.userDetail = { ...USER_ROW_A, memberships: [] };
    renderDetail(USER_A);
    await screen.findByText("This user has no institution memberships.");
    expect(screen.queryByTestId("platform-user-membership-row")).not.toBeInTheDocument();
  });

  it("17: back link returns to the directory route", async () => {
    renderDetail(USER_A);
    const page = await screen.findByTestId("platform-user-detail-page");
    expect(within(page).getByRole("link", { name: "Back to users" })).toHaveAttribute(
      "href",
      "/platform/users",
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// C — read-only architecture contract
// ═══════════════════════════════════════════════════════════════════════════
describe("Platform Users — read-only architecture contract", () => {
  it("18: the whole directory flow issues only GET requests", async () => {
    renderList();
    await screen.findAllByTestId("platform-user-row");
    renderDetail(USER_A);
    await screen.findByTestId("platform-user-email");

    expect(net.calls.length).toBeGreaterThan(0);
    for (const call of net.calls) {
      expect(call.method).toBe("GET");
      expect(call.body).toBeUndefined();
    }
  });

  it("19: no mutation, impersonation or export control is rendered", async () => {
    renderList();
    await screen.findAllByTestId("platform-user-row");

    expect(
      screen.queryByRole("button", {
        name: /suspend|revoke|impersonate|login as|reset password|export|delete/i,
      }),
    ).not.toBeInTheDocument();
    expect(document.querySelectorAll("form")).toHaveLength(0);

    renderDetail(USER_A);
    await screen.findByTestId("platform-user-email");
    expect(
      screen.queryByRole("button", {
        name: /suspend|revoke|impersonate|login as|reset password|export|delete/i,
      }),
    ).not.toBeInTheDocument();
    expect(document.querySelectorAll("form")).toHaveLength(0);
  });

  it("20: roles render as keys only — never a permission list", async () => {
    renderDetail(USER_A);
    const roles = await screen.findAllByTestId("membership-roles");
    const text = roles.map((node) => node.textContent).join(" ");
    expect(text).toContain("teacher");
    expect(text).toContain("student");
    expect(text).not.toMatch(/\./);
  });
});

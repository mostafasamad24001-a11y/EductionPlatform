import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentStatusBadge } from "./ContentStatusBadge";
import { useContentGate, assertContentWriteReady } from "./content-gate";
import { contentKeys } from "./content-keys";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  auth: vi.fn(),
  institution: vi.fn(),
  me: vi.fn(),
  authorization: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mocks.api(...args),
}));
vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mocks.auth(),
}));
vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mocks.institution(),
}));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => mocks.me(),
}));
vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => mocks.authorization(),
}));

const institutionId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const offeringId = "55555555-5555-4555-8555-555555555555";

function setPermissions(keys: string[]) {
  const can = (permission: string) => keys.includes(permission);
  mocks.auth.mockReturnValue({ isAuthenticated: true });
  mocks.institution.mockReturnValue({
    selectedInstitutionId: institutionId,
    selectedInstitution: { membershipId },
    isReady: true,
  });
  mocks.me.mockReturnValue({ applicationUser: { id: userId } });
  mocks.authorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can,
    canAll: (values: string[]) => values.every(can),
    canAny: (values: string[]) => values.some(can),
    authorization: {
      institutionId,
      membershipId,
      roles: [],
      permissions: keys,
      enabledFeatures: ["announcements", "reports", "content"],
    },
  });
}

function setUnauthenticated() {
  mocks.auth.mockReturnValue({ isAuthenticated: false });
  mocks.institution.mockReturnValue({
    selectedInstitutionId: null,
    selectedInstitution: null,
    isReady: false,
  });
  mocks.me.mockReturnValue({ applicationUser: null });
  mocks.authorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: () => false,
    canAll: () => false,
    canAny: () => false,
  });
}

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function wrapper(queryClient: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function renderAt(path: string, element: React.ReactNode) {
  const queryClient = client();
  return {
    queryClient,
    ...render(
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={queryClient}>
          {element}
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  setPermissions(["content.read", "content.manage", "academics.manage"]);
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    if (String(path).includes("/content/student/offerings") && !init?.method) {
      return { offerings: [], limit: 20, offset: 0, hasMore: false };
    }
    if (String(path).includes("/content/management/offerings") && !init?.method) {
      return { offerings: [], limit: 20, offset: 0, hasMore: false };
    }
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ContentStatusBadge", () => {
  it("renders correct styles for draft", () => {
    render(<ContentStatusBadge value="draft" />);
    const span = screen.getByText("Draft");
    expect(span).toBeInTheDocument();
    expect(span.className).toContain("bg-yellow-100");
    expect(span.className).toContain("text-yellow-800");
  });

  it("renders correct styles for published", () => {
    render(<ContentStatusBadge value="published" />);
    const span = screen.getByText("Published");
    expect(span).toBeInTheDocument();
    expect(span.className).toContain("bg-green-100");
    expect(span.className).toContain("text-green-800");
  });

  it("renders correct styles for archived", () => {
    render(<ContentStatusBadge value="archived" />);
    const span = screen.getByText("Archived");
    expect(span).toBeInTheDocument();
    expect(span.className).toContain("bg-gray-100");
    expect(span.className).toContain("text-gray-800");
  });

  it("falls back to gray for unknown status", () => {
    render(<ContentStatusBadge value="unknown" />);
    const span = screen.getByText("Unknown");
    expect(span).toBeInTheDocument();
    expect(span.className).toContain("bg-gray-100");
  });
});

describe("useContentGate", () => {
  it("fail-closed when not authenticated", () => {
    setUnauthenticated();
    const { result } = renderHook(() => useContentGate(), {
      wrapper: wrapper(client()),
    });
    expect(result.current.canRead).toBe(false);
    expect(result.current.canManage).toBe(false);
    expect(result.current.broadManageScope).toBe(false);
    expect(result.current.scopeReady).toBe(false);
    expect(result.current.applicationUserId).toBeNull();
    expect(result.current.institutionId).toBeNull();
  });

  it("returns correct gate when authenticated with all permissions", () => {
    setPermissions(["content.read", "content.manage", "academics.manage"]);
    const { result } = renderHook(() => useContentGate(), {
      wrapper: wrapper(client()),
    });
    expect(result.current.canRead).toBe(true);
    expect(result.current.canManage).toBe(true);
    expect(result.current.broadManageScope).toBe(true);
    expect(result.current.scopeReady).toBe(true);
    expect(result.current.applicationUserId).toBe(userId);
    expect(result.current.institutionId).toBe(institutionId);
  });

  it("broadManageScope is false without academics.manage", () => {
    setPermissions(["content.read", "content.manage"]);
    const { result } = renderHook(() => useContentGate(), {
      wrapper: wrapper(client()),
    });
    expect(result.current.broadManageScope).toBe(false);
    expect(result.current.canManage).toBe(true);
  });
});

describe("contentKeys", () => {
  const gate = {
    applicationUserId: userId,
    institutionMembershipId: membershipId,
    institutionId,
    canRead: true,
    canManage: true,
    broadManageScope: false,
    scopeReady: true,
    featureEnabled: true,
  };

  it("student detail key includes applicationUserId", () => {
    const key = contentKeys.studentDetail(gate, "item-1");
    expect(key).toContain(userId);
    expect(key).toContain("item-1");
  });

  it("student and management detail keys cannot collide", () => {
    const studentKey = contentKeys.studentDetail(gate, "item-1");
    const manageKey = contentKeys.manageDetail(gate, "item-1");
    expect(studentKey).not.toEqual(manageKey);
  });

  it("student offering page1 cache key ≠ page2", () => {
    const page1 = contentKeys.studentOfferings(gate, { limit: 20, offset: 0 });
    const page2 = contentKeys.studentOfferings(gate, { limit: 20, offset: 20 });
    expect(page1).not.toEqual(page2);
  });

  it("management offering page1 cache key ≠ page2", () => {
    const page1 = contentKeys.manageOfferings(gate, { limit: 20, offset: 0 });
    const page2 = contentKeys.manageOfferings(gate, { limit: 20, offset: 20 });
    expect(page1).not.toEqual(page2);
  });

  it("broad vs scoped management keys differ", () => {
    const scoped = contentKeys.manageDetail(gate, "item-1");
    const broad = contentKeys.manageDetail({ ...gate, broadManageScope: true }, "item-1");
    expect(scoped).not.toEqual(broad);
  });

  it("different institution IDs produce different keys", () => {
    const other = contentKeys.studentDetail({ ...gate, institutionId: "other-id" }, "item-1");
    const base = contentKeys.studentDetail(gate, "item-1");
    expect(other).not.toEqual(base);
  });

  it("different membership IDs produce different keys", () => {
    const other = contentKeys.studentDetail({ ...gate, institutionMembershipId: "other-mem" }, "item-1");
    const base = contentKeys.studentDetail(gate, "item-1");
    expect(other).not.toEqual(base);
  });
});

describe("Mutation hooks zero request without gate", () => {
  it("useCreateContent does not fire request when gate is not ready", async () => {
    setPermissions([]);
    const { useCreateContent } = await import("./use-content-management");
    const qc = client();
    const { result } = renderHook(() => useCreateContent(), { wrapper: wrapper(qc) });
    act(() => {
      result.current.mutate({ title: "Test", contentType: "file", subjectOfferingId: offeringId });
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("usePatchContent does not fire request when gate is not ready", async () => {
    setPermissions([]);
    const { usePatchContent } = await import("./use-content-management");
    const qc = client();
    const { result } = renderHook(() => usePatchContent("item-1"), { wrapper: wrapper(qc) });
    act(() => {
      result.current.mutate({ title: "Updated" });
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.api).not.toHaveBeenCalled();
  });
});

describe("Permission-gated page rendering", () => {
  it("ContentStudentListPage: /content requires content.read", async () => {
    const { ContentStudentListPage } = await import("./ContentStudentListPage");
    setPermissions(["content.read"]);
    mocks.api.mockResolvedValue({ offerings: [], limit: 20, offset: 0, hasMore: false });
    const { unmount } = renderAt("/content", <ContentStudentListPage />);
    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalled();
    });
    unmount();
  });

  it("ContentManageListPage: /content/manage requires content.manage", async () => {
    const { ContentManageListPage } = await import("./ContentManageListPage");
    setPermissions(["content.manage"]);
    mocks.api.mockResolvedValue({ offerings: [], limit: 20, offset: 0, hasMore: false });
    const { unmount } = renderAt("/content/manage", <ContentManageListPage />);
    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalled();
    });
    unmount();
  });

  it("filters and searches real course resources while preserving pagination", async () => {
    const { ContentStudentListPage } = await import("./ContentStudentListPage");
    setPermissions(["content.read"]);
    mocks.api.mockImplementation(async (path: string) => {
      if (path === "/content/student/offerings?limit=20&offset=0") {
        return {
          offerings: [{
            subjectOfferingId: offeringId,
            subjectName: "Mathematics",
            termName: "Term 1",
            publishedCount: 1,
          }],
          limit: 20,
          offset: 0,
          hasMore: false,
        };
      }
      if (path.startsWith(`/content/student/offerings/${offeringId}/items?`)) {
        const isExternal = path.includes("contentType=url");
        return {
          items: [{
            id: "66666666-6666-4666-8666-666666666666",
            title: "Lesson notes",
            description: "Reference material",
            contentType: isExternal ? "url" : "file",
            externalUrl: isExternal ? "https://example.edu/lesson" : null,
            createdAt: "2026-10-28T00:00:00.000Z",
          }],
          limit: 20,
          offset: 0,
          hasMore: true,
        };
      }
      throw new Error(`Unexpected request GET ${path}`);
    });

    renderAt(`/content?offering=${offeringId}`, <ContentStudentListPage />);
    expect(await screen.findByRole("heading", { name: "Lesson notes" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search course resources"), {
      target: { value: "lesson" },
    });
    fireEvent.submit(screen.getByRole("search"));
    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalledWith(
        `/content/student/offerings/${offeringId}/items?limit=20&offset=0&q=lesson`,
        institutionId,
        expect.anything(),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "External URL" }));
    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalledWith(
        `/content/student/offerings/${offeringId}/items?limit=20&offset=0&contentType=url&q=lesson`,
        institutionId,
        expect.anything(),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalledWith(
        `/content/student/offerings/${offeringId}/items?limit=20&offset=20&contentType=url&q=lesson`,
        institutionId,
        expect.anything(),
      );
    });
  });
});

describe("content attachment UI", () => {
  it("creates a file item, uploads through the existing reservation, and confirms it", async () => {
    const contentItemId = "66666666-6666-4666-8666-666666666666";
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    mocks.api.mockImplementation(
      async (path: string, _institution: string, init?: { method?: string }) => {
        if (path === "/content/management/offerings?limit=20&offset=0") {
          return { offerings: [], limit: 20, offset: 0, hasMore: false };
        }
        if (
          path === `/content/management/offerings/${offeringId}/items` &&
          init?.method === "POST"
        ) {
          return {
            id: contentItemId,
            subjectOfferingId: offeringId,
            title: "Lesson",
            description: null,
            contentType: "file",
            externalUrl: null,
            status: "draft",
            attachment: null,
            createdAt: "2026-10-28T00:00:00.000Z",
            updatedAt: "2026-10-28T00:00:00.000Z",
          };
        }
        if (path === `/content/management/items/${contentItemId}`) {
          return {
            id: contentItemId,
            subjectOfferingId: offeringId,
            title: "Lesson",
            description: null,
            contentType: "file",
            externalUrl: null,
            status: "draft",
            attachment: null,
            createdAt: "2026-10-28T00:00:00.000Z",
            updatedAt: "2026-10-28T00:00:00.000Z",
          };
        }
        if (
          path === `/content/management/items/${contentItemId}/attachment` &&
          init?.method === "POST"
        ) {
          return {
            attachmentId: "77777777-7777-4777-8777-777777777777",
            uploadUrl: "/api/v1/dev-storage/write/capability",
            expiresAt: "2026-10-28T02:00:00.000Z",
            requiredHeaders: { "content-type": "application/pdf" },
          };
        }
        if (
          path === `/content/management/items/${contentItemId}/attachment/confirm` &&
          init?.method === "POST"
        ) {
          return {
            id: "77777777-7777-4777-8777-777777777777",
            contentItemId,
            originalFilename: "lesson.pdf",
            mimeType: "application/pdf",
            byteSize: 3,
            storageState: "ready",
            createdAt: "2026-10-28T00:00:00.000Z",
          };
        }
        throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
      },
    );

    const [{ ContentCreatePage }, { ContentManageDetailPage }] =
      await Promise.all([
        import("./ContentCreatePage"),
        import("./ContentManageDetailPage"),
      ]);
    const queryClient = client();
    const { unmount } = render(
      <MemoryRouter initialEntries={[`/content/create?offering=${offeringId}`]}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route
              path="/content/create"
              element={<ContentCreatePage />}
            />
            <Route
              path="/content/manage/:contentItemId"
              element={<ContentManageDetailPage />}
            />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Lesson" },
    });
    fireEvent.click(screen.getByLabelText("Choose a file"));
    fireEvent.change(screen.getByLabelText("Choose a file"), {
      target: {
        files: [new File(["pdf"], "lesson.pdf", { type: "application/pdf" })],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create and continue" }));

    await screen.findByRole("button", { name: "Upload file" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(await screen.findByLabelText("Choose a file"));
    fireEvent.change(await screen.findByLabelText("Choose a file"), {
      target: {
        files: [
          new File(["pdf"], "lesson-again.pdf", { type: "application/pdf" }),
        ],
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Upload file" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        `/content/management/items/${contentItemId}/attachment/confirm`,
        institutionId,
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      "/api/v1/dev-storage/write/capability",
    );
    unmount();
  });

  it("rejects a file returned after the account changes while its picker is open", async () => {
    const { ContentCreatePage } = await import("./ContentCreatePage");
    const path = `/content/create?offering=${offeringId}`;
    const rendered = renderAt(path, <ContentCreatePage />);
    const input = screen.getByLabelText("Choose a file") as HTMLInputElement;
    fireEvent.click(input);

    mocks.me.mockReturnValue({ applicationUser: { id: "44444444-4444-4444-8444-444444444444" } });
    rendered.rerender(
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={rendered.queryClient}>
          <ContentCreatePage />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const returnedInput = screen.getByLabelText("Choose a file") as HTMLInputElement;
    fireEvent.change(returnedInput, {
      target: {
        files: [new File(["private"], "private.pdf", { type: "application/pdf" })],
      },
    });
    expect(returnedInput.value).toBe("");
    expect(screen.queryByText("private.pdf")).not.toBeInTheDocument();
    expect(mocks.api).not.toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("Content list navigation state", () => {
  it("keeps offering and item offsets separate and rejects invalid offsets", async () => {
    const { contentListSearchSuffix, readContentOffset } = await import(
      "./content-list-state"
    );
    const params = new URLSearchParams(
      `offering=${offeringId}&offeringsOffset=40&itemsOffset=20&status=published`,
    );

    expect(readContentOffset(params, "offeringsOffset")).toBe(40);
    expect(readContentOffset(params, "itemsOffset")).toBe(20);
    expect(
      readContentOffset(new URLSearchParams("itemsOffset=-1"), "itemsOffset"),
    ).toBe(0);
    expect(contentListSearchSuffix(params)).toBe(
      `?offering=${offeringId}&offeringsOffset=40&itemsOffset=20&status=published`,
    );
  });

  it("requests the selected student and management pages using URL offsets", async () => {
    setPermissions(["content.read", "content.manage"]);
    mocks.api.mockResolvedValue({
      offerings: [],
      items: [],
      limit: 20,
      offset: 20,
      hasMore: false,
    });

    const [
      { useStudentOfferings, useStudentContentItems },
      { useManageOfferings },
    ] = await Promise.all([
      import("./use-student-content"),
      import("./use-content-management"),
    ]);

    renderHook(() => useStudentOfferings(20), { wrapper: wrapper(client()) });
    renderHook(() => useStudentContentItems(offeringId, 40), {
      wrapper: wrapper(client()),
    });
    renderHook(() => useManageOfferings(60), { wrapper: wrapper(client()) });

    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalledWith(
        "/content/student/offerings?limit=20&offset=20",
        institutionId,
        expect.anything(),
      );
      expect(mocks.api).toHaveBeenCalledWith(
        `/content/student/offerings/${offeringId}/items?limit=20&offset=40`,
        institutionId,
        expect.anything(),
      );
      expect(mocks.api).toHaveBeenCalledWith(
        "/content/management/offerings?limit=20&offset=60",
        institutionId,
        expect.anything(),
      );
    });
  });

  it("requests resource type and search filters from the authorized content endpoint", async () => {
    setPermissions(["content.read"]);
    const { useStudentContentItems } = await import("./use-student-content");
    mocks.api.mockResolvedValue({
      items: [],
      limit: 20,
      offset: 20,
      hasMore: false,
    });

    renderHook(
      () => useStudentContentItems(offeringId, 20, { contentType: "url", q: "lesson 2" }),
      { wrapper: wrapper(client()) },
    );

    await waitFor(() => {
      expect(mocks.api).toHaveBeenCalledWith(
        `/content/student/offerings/${offeringId}/items?limit=20&offset=20&contentType=url&q=lesson+2`,
        institutionId,
        expect.anything(),
      );
    });
  });

  it("returns from content details to the same safe list context", async () => {
    setPermissions(["content.read", "content.manage"]);
    const { ContentStudentDetailPage } = await import(
      "./ContentStudentDetailPage"
    );
    const { ContentManageDetailPage } = await import(
      "./ContentManageDetailPage"
    );

    const studentPath = `/content/item-1?offering=${offeringId}&itemsOffset=40`;
    const student = renderAt(studentPath, <ContentStudentDetailPage />);
    expect(
      student.container.querySelector(
        `a[href="/content?offering=${offeringId}&itemsOffset=40"]`,
      ),
    ).not.toBeNull();
    student.unmount();

    const managePath =
      `/content/manage/item-1?offering=${offeringId}` +
      "&status=published&itemsOffset=20";
    const management = renderAt(managePath, <ContentManageDetailPage />);
    expect(
      management.container.querySelector(
        `a[href="/content/manage?offering=${offeringId}&status=published&itemsOffset=20"]`,
      ),
    ).not.toBeNull();
    management.unmount();
  });
});

describe("assertContentWriteReady", () => {
  it("throws when gate is not ready", () => {
    expect(() =>
      assertContentWriteReady({
        scopeReady: false,
        canManage: false,
        applicationUserId: null,
        institutionMembershipId: null,
        institutionId: null,
        canRead: false,
        broadManageScope: false,
        featureEnabled: false,
      }),
    ).toThrow("Content write is unavailable");
  });

  it("passes when gate is fully ready", () => {
    expect(() =>
      assertContentWriteReady({
        scopeReady: true,
        canManage: true,
        applicationUserId: userId,
        institutionMembershipId: membershipId,
        institutionId,
        canRead: true,
        broadManageScope: false,
        featureEnabled: true,
      }),
    ).not.toThrow();
  });
});

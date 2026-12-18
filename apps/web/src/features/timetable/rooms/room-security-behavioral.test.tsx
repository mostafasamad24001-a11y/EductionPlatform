import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessDenied, PermissionGuard } from "@/features/authorization";
import { TimetableHeader } from "../TimetableHeader";
import { RoomSelector } from "../RoomSelector";
import { RoomFormDrawer } from "./RoomFormDrawer";
import { RoomManagementPage } from "./RoomManagementPage";

const mocks = vi.hoisted(() => ({ api: vi.fn(), auth: vi.fn(), institution: vi.fn(), me: vi.fn(), authorization: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mocks.institution() }));
vi.mock("@/features/auth/useMeBootstrap", () => ({ useMeBootstrap: () => mocks.me() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mocks.authorization() }));

const institutionId = "33333333-3333-4333-8333-333333333333";
const membershipId = "22222222-2222-4222-8222-222222222222";
const userId = "11111111-1111-4111-8111-111111111111";
const room = { id: "44444444-4444-4444-8444-444444444444", institutionId, name: "Science Lab", code: "SL-1",
  building: null, floor: null, status: "active" as const, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };

function setPermissions(manage: boolean) {
  const can = (permission: string) => permission === "timetable.read" || (manage && permission === "timetable.manage");
  mocks.auth.mockReturnValue({ isAuthenticated: true });
  mocks.institution.mockReturnValue({ selectedInstitutionId: institutionId, selectedInstitution: { membershipId }, isReady: true });
  mocks.me.mockReturnValue({ applicationUser: { id: userId } });
  mocks.authorization.mockReturnValue({ isLoading: false, isError: false, can,
    canAll: (permissions: string[]) => permissions.every(can), canAny: (permissions: string[]) => permissions.some(can) });
}
function client() { return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
function shell(children: ReactNode, initialEntry = "/timetable/rooms") {
  const queryClient = client();
  return { queryClient, ...render(<MemoryRouter initialEntries={[initialEntry]}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></MemoryRouter>) };
}

beforeEach(() => {
  vi.clearAllMocks(); setPermissions(true);
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    if (path.startsWith("/rooms?") && init?.method === "GET") return { rooms: [room], limit: 50, offset: 0, hasMore: false };
    if (path === "/rooms" && init?.method === "POST") return room;
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
});

describe("room rendered authorization behavior", () => {
  it("manages and selects rooms with timetable permissions and no academics permissions or requests", async () => {
    const user = userEvent.setup();
    const view = shell(<PermissionGuard permission="timetable.manage" fallback={<AccessDenied />}><RoomManagementPage /></PermissionGuard>);
    expect(await screen.findByRole("heading", { name: "Rooms" })).toBeInTheDocument();
    expect(await screen.findByText("Science Lab")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Room register" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Room" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New room" }));
    await user.type(screen.getByLabelText("Name"), "New Lab");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith("/rooms", institutionId, expect.objectContaining({ method: "POST" })));
    expect(mocks.api.mock.calls.every(([path]) => String(path).startsWith("/rooms"))).toBe(true);
    view.unmount(); vi.clearAllMocks(); setPermissions(true);
    mocks.api.mockResolvedValue({ rooms: [room], limit: 50, offset: 0, hasMore: false });
    const onChange = vi.fn(); shell(<RoomSelector value={null} onChange={onChange} />);
    await user.click(await screen.findByRole("button", { name: /Science Lab/ }));
    expect(onChange).toHaveBeenCalledWith(room);
    expect(mocks.api.mock.calls.every(([path]) => String(path).startsWith("/rooms"))).toBe(true);
  });

  it("keeps status filtering and pagination bounded to the server query", async () => {
    const user = userEvent.setup();
    mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
      if (path.startsWith("/rooms?") && (!init?.method || init.method === "GET")) {
        const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
        const offset = Number(params.get("offset") ?? 0);
        if (params.get("status") === "archived") {
          return { rooms: [], limit: 50, offset, hasMore: false };
        }
        return { rooms: [room], limit: 50, offset, hasMore: offset === 0 };
      }
      throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
    });

    shell(<PermissionGuard permission="timetable.manage" fallback={<AccessDenied />}><RoomManagementPage /></PermissionGuard>);
    expect(await screen.findByText("Science Lab")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 · up to 50 rooms")).toBeInTheDocument();
    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith(
      expect.stringContaining("offset=50"),
      institutionId,
      expect.objectContaining({ method: "GET" }),
    ));

    await user.selectOptions(screen.getByRole("combobox", { name: "Room status" }), "archived");
    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith(
      expect.stringMatching(/status=archived.*offset=0/),
      institutionId,
      expect.objectContaining({ method: "GET" }),
    ));
    expect(await screen.findByRole("heading", { name: "No rooms match these filters" })).toBeInTheDocument();
  });

  it("fails the room-management route closed for timetable.read-only with zero room network", async () => {
    setPermissions(false);
    shell(<><TimetableHeader view="day" date="2026-09-01" onViewChange={() => {}} onPrevious={() => {}} onNext={() => {}} onToday={() => {}} canManage={false} onNewSession={() => {}} />
      <Routes><Route path="/timetable/rooms" element={<PermissionGuard permission="timetable.manage" fallback={<AccessDenied />}><RoomManagementPage /></PermissionGuard>} /></Routes></>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Rooms" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Rooms" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New room" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reactivate" })).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0)); expect(mocks.api).not.toHaveBeenCalled();
  });

  it("rechecks permission from an open room form and sends zero writes after loss", async () => {
    const user = userEvent.setup(); const onClose = vi.fn();
    const view = shell(<RoomFormDrawer onClose={onClose} />);
    await user.type(screen.getByLabelText("Name"), "Permission Lost Lab");
    setPermissions(false); view.rerender(<MemoryRouter><QueryClientProvider client={view.queryClient}><RoomFormDrawer onClose={onClose} /></QueryClientProvider></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(mocks.api).not.toHaveBeenCalled(); expect(onClose).not.toHaveBeenCalled();
  });
});

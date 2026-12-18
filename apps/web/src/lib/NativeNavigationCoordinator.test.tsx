import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReducer } from "react";
import { NativeNavigationCoordinator } from "./NativeNavigationCoordinator";
import {
  registerNativeBackOverlay,
  registerNativeLeaveGuard,
} from "./native-navigation-state";
import { useDirtyNavigationGuard } from "./forms/use-dirty-guard";

const mocks = vi.hoisted(() => ({
  native: true,
  platform: "android",
  backHandler: undefined as (() => void) | undefined,
  remove: vi.fn(),
  addListener: vi.fn(),
  authenticated: true,
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => mocks.native,
    getPlatform: () => mocks.platform,
  },
}));

vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (...args: unknown[]) => mocks.addListener(...args),
  },
}));

vi.mock("./auth-adapter", () => ({
  useAuth: () => ({ isAuthenticated: mocks.authenticated }),
}));

function RouteControls({
  onLogout,
}: {
  onLogout?: () => void;
}): React.JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="route">{location.pathname}</output>
      <output data-testid="route-search">{location.search}</output>
      <button
        type="button"
        onClick={() =>
          navigate("/list?filter=active&page=2&sort=name")
        }
      >
        List
      </button>
      <button type="button" onClick={() => navigate("/detail")}>Detail</button>
      <button type="button" onClick={() => navigate("/dirty")}>Dirty form</button>
      {location.pathname === "/detail" && (
        <button type="button" onClick={() => navigate("/detail/child")}>
          Nested detail
        </button>
      )}
      {onLogout ? (
        <button type="button" onClick={onLogout}>Log out</button>
      ) : null}
    </>
  );
}

function CoordinatorHarness(): React.JSX.Element {
  const [, rerender] = useReducer((value: number) => value + 1, 0);
  const logout = () => {
    mocks.authenticated = false;
    rerender();
  };
  return (
    <>
      <NativeNavigationCoordinator />
      <RouteControls onLogout={logout} />
      <DirtyRouteGuard />
    </>
  );
}

function DirtyRouteGuard(): null {
  const location = useLocation();
  useDirtyNavigationGuard(location.pathname === "/dirty");
  return null;
}

function renderCoordinator(initialEntry: string | { pathname: string; state?: unknown } = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CoordinatorHarness />
    </MemoryRouter>,
  );
}

describe("NativeNavigationCoordinator", () => {
  beforeEach(() => {
    mocks.native = true;
    mocks.platform = "android";
    mocks.authenticated = true;
    mocks.remove.mockReset();
    mocks.addListener.mockReset();
    mocks.addListener.mockImplementation(
      async (event: string, handler: () => void) => {
        if (event === "backButton") mocks.backHandler = handler;
        return { remove: mocks.remove };
      },
    );
    mocks.backHandler = undefined;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("routes Android Back through React Router history", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    expect(screen.getByTestId("route")).toHaveTextContent("/detail");

    act(() => mocks.backHandler?.());
    expect(screen.getByTestId("route")).toHaveTextContent("/list");
    expect(mocks.addListener).toHaveBeenCalledOnce();
    expect(mocks.addListener).toHaveBeenCalledWith("backButton", expect.any(Function));
  });

  it("restores the prior route query state when navigating Back", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getByTestId("route-search")).toHaveTextContent(
      "?filter=active&page=2&sort=name",
    );
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));

    act(() => mocks.backHandler?.());

    expect(screen.getByTestId("route")).toHaveTextContent("/list");
    expect(screen.getByTestId("route-search")).toHaveTextContent(
      "?filter=active&page=2&sort=name",
    );
  });

  it("clears the previous account's route history when authentication ends", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    act(() => mocks.backHandler?.());

    expect(screen.getByTestId("route")).toHaveTextContent("/detail");
  });

  it("closes the registered top overlay before route history", async () => {
    const close = vi.fn();
    const overlayId = Symbol("test-overlay");
    const view = renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const remove = registerNativeBackOverlay(overlayId, close);

    act(() => mocks.backHandler?.());
    expect(close).toHaveBeenCalledOnce();
    expect(screen.getByTestId("route")).toHaveTextContent("/list");

    remove();
    view.unmount();
  });

  it("uses the dirty-form confirmation before Android Back changes routes", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    const navigate = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Dirty form" }));

    act(() => mocks.backHandler?.());
    expect(navigate).toHaveBeenCalledWith("You have unsaved changes. Discard them?");
    expect(screen.getByTestId("route")).toHaveTextContent("/dirty");

    navigate.mockReturnValue(true);
    act(() => mocks.backHandler?.());
    expect(screen.getByTestId("route")).toHaveTextContent("/detail");
  });

  it("waits for an asynchronous leave check and ignores duplicate Back events", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    let resolveLeave!: (allowed: boolean) => void;
    const guard = vi.fn(() => new Promise<boolean>((resolve) => {
      resolveLeave = resolve;
    }));
    const unregister = registerNativeLeaveGuard(Symbol("async-page"), guard);

    act(() => mocks.backHandler?.());
    act(() => mocks.backHandler?.());
    expect(guard).toHaveBeenCalledOnce();
    expect(screen.getByTestId("route")).toHaveTextContent("/detail");

    await act(async () => {
      resolveLeave(true);
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId("route")).toHaveTextContent("/list"));
    unregister();
  });

  it("does not bypass the dirty-form confirmation on a deep-link fallback", async () => {
    renderCoordinator({
      pathname: "/dirty",
      state: { nativeDeepLinkFallback: true },
    });
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    act(() => mocks.backHandler?.());
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByTestId("route")).toHaveTextContent("/dirty");

    confirm.mockReturnValue(true);
    act(() => mocks.backHandler?.());
    expect(screen.getByTestId("route")).toHaveTextContent("/");
  });

  it("dismisses an overlay before asking whether to leave a dirty page", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    fireEvent.click(screen.getByRole("button", { name: "Dirty form" }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const closeOverlay = vi.fn();
    const unregister = registerNativeBackOverlay(
      Symbol("dirty-form-dialog"),
      closeOverlay,
    );

    act(() => mocks.backHandler?.());
    expect(closeOverlay).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByTestId("route")).toHaveTextContent("/dirty");

    unregister();
    act(() => mocks.backHandler?.());
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByTestId("route")).toHaveTextContent("/dirty");
  });

  it("uses the canonical home route for a cold deep-link entry", async () => {
    renderCoordinator({
      pathname: "/assignments/task-1",
      state: { nativeDeepLinkFallback: true },
    });
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    act(() => mocks.backHandler?.());
    expect(screen.getByTestId("route")).toHaveTextContent("/");
  });

  it("does not exit or pop unrelated WebView history at the ordinary root", async () => {
    renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    act(() => mocks.backHandler?.());
    expect(screen.getByTestId("route")).toHaveTextContent("/");
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("does not register Android Back handling on web or iOS", async () => {
    mocks.native = false;
    const view = renderCoordinator();
    await waitFor(() => expect(mocks.addListener).not.toHaveBeenCalled());
    view.unmount();

    mocks.native = true;
    mocks.platform = "ios";
    renderCoordinator();
    await waitFor(() => expect(mocks.addListener).not.toHaveBeenCalled());
  });

  it("removes the one system-back listener on unmount", async () => {
    const view = renderCoordinator();
    await waitFor(() => expect(mocks.backHandler).toBeDefined());
    view.unmount();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });
});

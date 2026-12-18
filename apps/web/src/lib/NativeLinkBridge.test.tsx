import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigationType } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeLinkBridge } from "./NativeLinkBridge";
import { registerNativeLeaveGuard } from "./native-navigation-state";

const mocks = vi.hoisted(() => ({
    mockNative: true,
    mockAuth: {
      isAuthenticated: false,
      isInitializing: false,
      supabaseUser: null as { id: string } | null,
    },
    mockLaunchUrl: undefined as string | undefined,
    mockLaunchPromise: undefined as
      | Promise<{ url: string } | undefined>
      | undefined,
    mockListenerHandler: undefined as
      | ((event: { url: string }) => void)
      | undefined,
    mockRemove: vi.fn(),
  }));

vi.mock("@capacitor/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@capacitor/core")>();
  return {
    ...actual,
    Capacitor: {
      ...actual.Capacitor,
      isNativePlatform: () => mocks.mockNative,
    },
  };
});

vi.mock("@capacitor/app", () => ({
  App: {
    addListener: vi.fn(
      async (_event: string, handler: (event: { url: string }) => void) => {
        mocks.mockListenerHandler = handler;
        return { remove: mocks.mockRemove };
      },
    ),
    getLaunchUrl: vi.fn(
      () =>
        mocks.mockLaunchPromise ??
        Promise.resolve(
          mocks.mockLaunchUrl ? { url: mocks.mockLaunchUrl } : undefined,
        ),
    ),
  },
}));

vi.mock("./auth-adapter", () => ({
  useAuth: () => mocks.mockAuth,
}));

function CurrentRoute(): React.JSX.Element {
  const location = useLocation();
  const navigationType = useNavigationType();
  const from = (
    location.state as { from?: { pathname?: string } } | null
  )?.from?.pathname;
  const hasFallback = Boolean(
    (location.state as { nativeDeepLinkFallback?: boolean } | null)
      ?.nativeDeepLinkFallback,
  );
  return (
    <>
      <output data-testid="current-route">
        {location.pathname}|{from ?? ""}|fallback:{String(hasFallback)}
      </output>
      <output data-testid="navigation-type">{navigationType}</output>
      <output data-testid="route-key">{location.key}</output>
    </>
  );
}

function renderBridge(): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <NativeLinkBridge />
      <CurrentRoute />
    </MemoryRouter>,
  );
}

describe("NativeLinkBridge", () => {
  beforeEach(() => {
    mocks.mockNative = true;
    mocks.mockAuth.isAuthenticated = false;
    mocks.mockAuth.isInitializing = false;
    mocks.mockAuth.supabaseUser = null;
    mocks.mockLaunchUrl = undefined;
    mocks.mockLaunchPromise = undefined;
    mocks.mockListenerHandler = undefined;
    mocks.mockRemove.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("routes a warm resource link through the signed-out login path", async () => {
    renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/announcements/notice-5",
      });
    });

    expect(screen.getByTestId("current-route")).toHaveTextContent(
      "/login|/announcements/notice-5|fallback:true",
    );
  });

  it("routes a cold-start link only after auth bootstrap resolves", async () => {
    mocks.mockAuth.isInitializing = true;
    mocks.mockLaunchUrl =
      "com.educationtemplate.mobile://open/assignments/task-12";
    const view = renderBridge();

    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());
    expect(screen.getByTestId("current-route")).toHaveTextContent("/");

    mocks.mockAuth.isInitializing = false;
    view.rerender(
      <MemoryRouter initialEntries={["/"]}>
        <NativeLinkBridge />
        <CurrentRoute />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-route")).toHaveTextContent(
      "/login|/assignments/task-12|fallback:true",
    );
  });

  it("ignores invalid links and removes the listener on unmount", async () => {
    const view = renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    act(() => {
      mocks.mockListenerHandler?.({
        url: "https://evil.example/announcements/notice-5",
      });
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://auth/callback?code=private",
      });
    });
    expect(screen.getByTestId("current-route")).toHaveTextContent("/|");

    view.unmount();
    expect(mocks.mockRemove).toHaveBeenCalledOnce();
  });

  it("opens the requested route for an authenticated user", async () => {
    mocks.mockAuth.isAuthenticated = true;
    renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/grades/offering-3",
      });
    });

    expect(screen.getByTestId("current-route")).toHaveTextContent(
      "/grades/offering-3||fallback:false",
    );
    expect(screen.getByTestId("navigation-type")).toHaveTextContent("PUSH");
  });

  it("routes a native link only after the active page leave policy allows it", async () => {
    mocks.mockAuth.isAuthenticated = true;
    const guard = vi.fn()
      .mockReturnValueOnce(Promise.resolve(false))
      .mockReturnValueOnce(Promise.resolve(true));
    const unregister = registerNativeLeaveGuard(Symbol("active-attempt"), guard);
    renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/grades/offering-3",
      });
    });
    await waitFor(() => expect(guard).toHaveBeenCalledOnce());
    expect(screen.getByTestId("current-route")).toHaveTextContent("/|");

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/announcements/notice-10",
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId("current-route")).toHaveTextContent(
        "/announcements/notice-10||fallback:false",
      ),
    );
    expect(guard).toHaveBeenCalledTimes(2);
    unregister();
  });

  it("drops a delayed resource link after the authenticated identity changes", async () => {
    mocks.mockAuth.isAuthenticated = true;
    mocks.mockAuth.supabaseUser = { id: "user-a" };
    let resolveLeave!: (allowed: boolean) => void;
    const guard = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveLeave = resolve;
        }),
    );
    const unregister = registerNativeLeaveGuard(
      Symbol("delayed-identity-change"),
      guard,
    );
    const view = renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/grades/offering-3",
      });
    });
    await waitFor(() => expect(guard).toHaveBeenCalledOnce());

    mocks.mockAuth.supabaseUser = { id: "user-b" };
    view.rerender(
      <MemoryRouter initialEntries={["/"]}>
        <NativeLinkBridge />
        <CurrentRoute />
      </MemoryRouter>,
    );
    await act(async () => {
      resolveLeave(true);
    });

    expect(screen.getByTestId("current-route")).toHaveTextContent("/|");
    unregister();
  });

  it("marks an authenticated cold launch for a safe home fallback", async () => {
    mocks.mockAuth.isAuthenticated = true;
    mocks.mockLaunchUrl =
      "com.educationtemplate.mobile://open/assignments/task-12";
    renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    await waitFor(() =>
      expect(screen.getByTestId("current-route")).toHaveTextContent(
        "/assignments/task-12||fallback:true",
      ),
    );
    expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  });

  it("buffers warm links until the cold-start URL check settles", async () => {
    let resolveLaunch!: (value: { url: string } | undefined) => void;
    mocks.mockLaunchPromise = new Promise((resolve) => {
      resolveLaunch = resolve;
    });
    mocks.mockAuth.isAuthenticated = true;
    renderBridge();
    await waitFor(() => expect(mocks.mockListenerHandler).toBeDefined());

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/announcements/notice-8",
      });
    });
    expect(screen.getByTestId("current-route")).toHaveTextContent("/|");

    await act(async () => {
      resolveLaunch(undefined);
      await Promise.resolve();
    });
    expect(screen.getByTestId("current-route")).toHaveTextContent(
      "/announcements/notice-8||fallback:false",
    );
    expect(screen.getByTestId("navigation-type")).toHaveTextContent("PUSH");
  });

  it("deduplicates a cold launch URL also delivered as an appUrlOpen event", async () => {
    mocks.mockAuth.isAuthenticated = true;
    mocks.mockLaunchUrl =
      "com.educationtemplate.mobile://open/assignments/task-12";
    renderBridge();
    await waitFor(() =>
      expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE"),
    );
    const launchKey = screen.getByTestId("route-key").textContent;

    act(() => {
      mocks.mockListenerHandler?.({
        url: "com.educationtemplate.mobile://open/assignments/task-12",
      });
    });

    expect(screen.getByTestId("route-key").textContent).toBe(launchKey);
    expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  });
});

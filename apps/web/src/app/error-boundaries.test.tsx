import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { onlineManager } from "@tanstack/react-query";

vi.mock("./reload", () => ({ reloadApplication: vi.fn() }));

import { reloadApplication } from "./reload";
import {
  AppErrorBoundary,
  RouteBoundary,
  RouteLoading,
} from "./error-boundaries";
import {
  CHUNK_RECOVERY_KEY,
  clearChunkRecoveryMarker,
} from "./chunk-recovery";
import { lazyRouteModule } from "./route-lazy";

const reloadMock = vi.mocked(reloadApplication);

beforeEach(() => {
  onlineManager.setOnline(true);
  sessionStorage.clear();
  clearChunkRecoveryMarker();
  reloadMock.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function ChunkFailingChild(): React.JSX.Element {
  throw new Error(
    "Failed to fetch dynamically imported module: http://localhost:5173/assets/index-old.js",
  );
}

function GenericFailingChild(): React.JSX.Element {
  throw new Error("Cannot read properties of undefined (reading 'render')");
}

describe("RouteBoundary — Suspense", () => {
  it("shows the route loading state until the chunk resolves", async () => {
    let resolveModule: (module: Record<string, unknown>) => void = () => {};
    const pending = new Promise<Record<string, unknown>>((resolve) => {
      resolveModule = resolve;
    });
    const SlowPage = lazyRouteModule(() => pending)("SlowPage");

    render(
      <MemoryRouter>
        <RouteBoundary>
          <SlowPage />
        </RouteBoundary>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("route-loading")).toBeTruthy();

    resolveModule({ SlowPage: () => <div>slow-page-content</div> });
    expect(await screen.findByText("slow-page-content")).toBeTruthy();
  });

  it("renders children normally when nothing fails", () => {
    render(
      <MemoryRouter>
        <RouteBoundary>
          <div>healthy-route</div>
        </RouteBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByText("healthy-route")).toBeTruthy();
  });
});

describe("RouteBoundary — safe failure fallbacks", () => {
  it("catches a render error and shows a safe fallback without error details", async () => {
    render(
      <MemoryRouter>
        <RouteBoundary>
          <GenericFailingChild />
        </RouteBoundary>
      </MemoryRouter>,
    );

    const fallback = await screen.findByTestId("route-fallback");
    expect(fallback).toHaveAttribute("data-phase", "generic");
    expect(fallback.textContent).toContain("Something went wrong");
    expect(fallback.textContent).not.toMatch(
      /Cannot read properties|stack|undefined|\.tsx|at Object/i,
    );
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go home" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it("retries a generic route failure in place after the cause is resolved", async () => {
    let shouldThrow = true;
    function RecoveringChild(): React.JSX.Element {
      if (shouldThrow) throw new Error("transient render failure");
      return <div>route-recovered</div>;
    }

    render(
      <MemoryRouter>
        <RouteBoundary>
          <RecoveringChild />
        </RouteBoundary>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("route-fallback")).toBeTruthy();
    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("route-recovered")).toBeTruthy();
    expect(screen.queryByTestId("route-fallback")).toBeNull();
  });

  it("performs ONE guarded reload for a recognized chunk failure", async () => {
    render(
      <MemoryRouter>
        <RouteBoundary>
          <ChunkFailingChild />
        </RouteBoundary>
      </MemoryRouter>,
    );

    const fallback = await screen.findByTestId("route-fallback");
    expect(fallback).toHaveAttribute("data-phase", "reloading");
    expect(reloadMock).toHaveBeenCalledTimes(1);

    const marker = sessionStorage.getItem(CHUNK_RECOVERY_KEY);
    expect(marker).toMatch(/^\d+$/);
  });

  it("shows the stable chunk fallback instead of reloading in a loop", async () => {
    sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(Date.now()));

    render(
      <MemoryRouter>
        <RouteBoundary>
          <ChunkFailingChild />
        </RouteBoundary>
      </MemoryRouter>,
    );

    const fallback = await screen.findByTestId("route-fallback");
    expect(fallback).toHaveAttribute("data-phase", "chunk");
    expect(fallback.textContent).toContain("couldn't load this part");
    expect(reloadMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  });

  it("shows the offline fallback and never reloads while offline", async () => {
    onlineManager.setOnline(false);

    render(
      <MemoryRouter>
        <RouteBoundary>
          <ChunkFailingChild />
        </RouteBoundary>
      </MemoryRouter>,
    );

    const fallback = await screen.findByTestId("route-fallback");
    expect(fallback).toHaveAttribute("data-phase", "offline");
    expect(fallback.textContent).toContain("offline");
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it("resets the boundary when navigating to another route", async () => {
    function Page(): React.JSX.Element {
      const location = useLocation();
      if (location.pathname === "/broken") {
        throw new Error("route exploded");
      }
      return <div>page-ok</div>;
    }

    function Harness(): React.JSX.Element {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate("/ok")}>
            go-ok
          </button>
          <RouteBoundary>
            <Page />
          </RouteBoundary>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={["/broken"]}>
        <Harness />
      </MemoryRouter>,
    );

    await screen.findByTestId("route-fallback");

    fireEvent.click(screen.getByRole("button", { name: "go-ok" }));

    expect(await screen.findByText("page-ok")).toBeTruthy();
    expect(screen.queryByTestId("route-fallback")).toBeNull();
  });
});

describe("AppErrorBoundary — application root safety net", () => {
  it("catches provider-level failures with a safe fallback and recovers on retry", async () => {
    let shouldThrow = true;
    function RootChild(): React.JSX.Element {
      if (shouldThrow) {
        throw new Error("root failure with secret-token-123");
      }
      return <div>root-recovered</div>;
    }

    render(
      <AppErrorBoundary>
        <RootChild />
      </AppErrorBoundary>,
    );

    const fallback = await screen.findByTestId("app-error-boundary");
    expect(fallback.textContent).toContain("Something went wrong");
    expect(fallback.textContent).not.toMatch(
      /secret|token|stack|\.tsx|at Object/i,
    );
    expect(screen.queryByText("root-recovered")).toBeNull();

    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("root-recovered")).toBeTruthy();
    expect(screen.queryByTestId("app-error-boundary")).toBeNull();
  });

  it("offers reload and home controls from the fallback", async () => {
    function RootChild(): React.JSX.Element {
      throw new Error("always broken");
    }

    render(
      <AppErrorBoundary>
        <RootChild />
      </AppErrorBoundary>,
    );

    await screen.findByTestId("app-error-boundary");
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go home" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("RouteLoading", () => {
  it("renders an accessible loading status", () => {
    render(<RouteLoading />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("data-testid", "route-loading");
    expect(status.textContent).toContain("Loading");
  });
});

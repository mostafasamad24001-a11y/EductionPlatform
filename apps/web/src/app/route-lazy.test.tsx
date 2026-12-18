import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { MemoryRouter } from "react-router";

vi.mock("./reload", () => ({ reloadApplication: vi.fn() }));

import { lazyRouteModule } from "./route-lazy";
import {
  CHUNK_RECOVERY_KEY,
  clearChunkRecoveryMarker,
} from "./chunk-recovery";
import { RouteBoundary } from "./error-boundaries";

beforeEach(() => {
  sessionStorage.clear();
  clearChunkRecoveryMarker();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("lazyRouteModule — single lazy strategy", () => {
  it("renders the resolved named export after the chunk loads", async () => {
    const load = vi.fn(async () => ({
      DemoPage: () => <div>demo-page-content</div>,
    }));
    const DemoPage = lazyRouteModule(load)("DemoPage");

    render(
      <Suspense fallback={<div>chunk-loading</div>}>
        <DemoPage />
      </Suspense>,
    );

    await screen.findByText("demo-page-content");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shares one dynamic import across pages of the same module", async () => {
    const load = vi.fn(async () => ({
      PageOne: () => <div>page-one</div>,
      PageTwo: () => <div>page-two</div>,
    }));
    const factory = lazyRouteModule(load);
    const PageOne = factory("PageOne");
    const PageTwo = factory("PageTwo");

    render(
      <Suspense fallback={<div>chunk-loading</div>}>
        <PageOne />
        <PageTwo />
      </Suspense>,
    );

    await screen.findByText("page-one");
    await screen.findByText("page-two");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("clears the chunk-recovery marker after a successful load", async () => {
    sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(Date.now()));

    const Page = lazyRouteModule(async () => ({
      Ready: () => <div>ready-content</div>,
    }))("Ready");

    render(
      <Suspense fallback={<div>chunk-loading</div>}>
        <Page />
      </Suspense>,
    );

    await screen.findByText("ready-content");
    await waitFor(() =>
      expect(sessionStorage.getItem(CHUNK_RECOVERY_KEY)).toBeNull(),
    );
  });

  it("fails into a safe fallback without clearing the marker", async () => {
    sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(Date.now()));

    const load = vi.fn(async () => ({ Broken: () => <div>never</div> }));
    const Broken = lazyRouteModule(load)("MissingPage");

    render(
      <MemoryRouter>
        <RouteBoundary>
          <Broken />
        </RouteBoundary>
      </MemoryRouter>,
    );

    const fallback = await screen.findByTestId("route-fallback");
    expect(fallback).toHaveAttribute("data-phase", "generic");
    expect(screen.queryByText("never")).toBeNull();
    // Failure must not re-arm recovery.
    expect(sessionStorage.getItem(CHUNK_RECOVERY_KEY)).not.toBeNull();
  });

  it("logs safe metadata only (export name + error name, no stack or paths)", async () => {
    const consoleError = vi.mocked(console.error);

    const Broken = lazyRouteModule(async () => ({}))("MissingPage");

    render(
      <MemoryRouter>
        <RouteBoundary>
          <Broken />
        </RouteBoundary>
      </MemoryRouter>,
    );

    await screen.findByTestId("route-fallback");

    const lazyLog = consoleError.mock.calls.find(
      (call) => call[0] === "[route-lazy] dynamic import failed",
    );
    expect(lazyLog).toBeDefined();
    const payload = lazyLog?.[1] as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(["exportName", "name"]);
    expect(payload.exportName).toBe("MissingPage");
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toMatch(/stack|\.tsx|\.ts|http|at Object/i);
  });
});

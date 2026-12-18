import { describe, it, expect, vi, afterEach } from "vitest";
import {
  createShutdownController,
  registerShutdownSignals,
  SHUTDOWN_FORCE_EXIT_MS,
  type ShutdownLogger,
  type ShutdownProcess,
  type ShutdownSignal,
} from "./shutdown.js";

/**
 * Graceful shutdown contract (RELEASE-HARDENING-PLAN 42).
 *
 * Process I/O is injected, so no test ever signals a real process.
 */

function createLogger(): ShutdownLogger {
  return { info: vi.fn(), error: vi.fn() };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("shutdown controller", () => {
  it("first signal closes once and exits 0", async () => {
    const close = vi.fn(async () => undefined);
    const exit = vi.fn();
    const log = createLogger();
    const controller = createShutdownController({ close, exit, log });

    controller.handleSignal("SIGINT");
    await flush();

    expect(close).toHaveBeenCalledTimes(1);
    expect(log.info).toHaveBeenCalledTimes(1);
    expect(log.info).toHaveBeenCalledWith(
      "SIGINT received - draining connections",
    );
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
    expect(log.error).not.toHaveBeenCalled();
  });

  it("close rejection logs the failure and exits 1", async () => {
    const close = vi.fn(async () => {
      throw new Error("connection pool did not drain");
    });
    const exit = vi.fn();
    const log = createLogger();
    const controller = createShutdownController({ close, exit, log });

    controller.handleSignal("SIGTERM");
    await flush();

    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(exit).not.toHaveBeenCalledWith(0);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("Shutdown failed"),
    );
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("connection pool did not drain"),
    );
  });

  it("forces exit when the drain exceeds the 10s budget", async () => {
    vi.useFakeTimers();
    expect(SHUTDOWN_FORCE_EXIT_MS).toBe(10_000);

    const close = vi.fn(() => new Promise<void>(() => undefined));
    const exit = vi.fn();
    const log = createLogger();
    const controller = createShutdownController({ close, exit, log });

    controller.handleSignal("SIGINT");
    expect(exit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(SHUTDOWN_FORCE_EXIT_MS);

    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("force exit"),
    );
  });

  it("second signal during the drain exits immediately without re-closing", () => {
    const close = vi.fn(() => new Promise<void>(() => undefined));
    const exit = vi.fn();
    const log = createLogger();
    const controller = createShutdownController({ close, exit, log });

    controller.handleSignal("SIGINT");
    controller.handleSignal("SIGTERM");

    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("exiting immediately"),
    );
  });

  it("registers SIGINT and SIGTERM and stays single-flight after shutdown", async () => {
    const handlers = new Map<ShutdownSignal, () => void>();
    const process_: ShutdownProcess = {
      on: (signal, listener) => {
        handlers.set(signal, listener);
      },
    };
    const close = vi.fn(async () => undefined);
    const exit = vi.fn();
    const log = createLogger();
    const controller = createShutdownController({ close, exit, log });

    registerShutdownSignals(process_, controller);

    expect([...handlers.keys()].sort()).toEqual(["SIGINT", "SIGTERM"]);

    handlers.get("SIGINT")?.();
    await flush();

    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);

    handlers.get("SIGTERM")?.();
    await flush();

    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenLastCalledWith(1);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createNativeRouteHistory,
  canProceedWithNativeLeave,
  decideNativeBackAction,
  dismissTopNativeBackOverlay,
  hasNativeBackOverlay,
  registerNativeBackOverlay,
  registerNativeLeaveGuard,
} from "./native-navigation-state";

const entry = (key: string, pathname: string) => ({
  key,
  pathname,
  search: "",
  hash: "",
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("native route-history metadata", () => {
  it("tracks React Router push, replace, and pop without creating route state", () => {
    const history = createNativeRouteHistory();
    history.observe(entry("home", "/"), "POP");
    history.observe(entry("list", "/assignments"), "PUSH");
    history.observe(entry("detail", "/assignments/a1"), "PUSH");
    expect(history.canGoBack()).toBe(true);
    expect(history.entryCount()).toBe(3);

    history.observe(entry("list", "/assignments"), "POP");
    expect(history.currentIndex()).toBe(1);
    history.observe(entry("list-replaced", "/login"), "REPLACE");
    expect(history.canGoBack()).toBe(true);

    history.observe(entry("unknown", "/external"), "POP");
    expect(history.currentIndex()).toBe(0);
    expect(history.canGoBack()).toBe(false);
  });

  it("re-bases history after identity changes and bounds route metadata", () => {
    const history = createNativeRouteHistory();
    history.observe(entry("0", "/"), "POP");
    for (let index = 1; index <= 120; index += 1) {
      history.observe(entry(String(index), `/page-${index}`), "PUSH");
    }
    expect(history.entryCount()).toBe(100);
    history.reset(entry("new-user", "/login"));
    expect(history.entryCount()).toBe(1);
    expect(history.canGoBack()).toBe(false);
  });
});

describe("native Back priority", () => {
  it("checks the most recently registered dirty-page guard and unregisters it", () => {
    const olderGuard = vi.fn(() => false);
    const newerGuard = vi.fn(() => true);
    const removeOlder = registerNativeLeaveGuard(Symbol("older-page"), olderGuard);
    const removeNewer = registerNativeLeaveGuard(Symbol("newer-page"), newerGuard);

    expect(canProceedWithNativeLeave()).toBe(true);
    expect(olderGuard).not.toHaveBeenCalled();
    expect(newerGuard).toHaveBeenCalledOnce();

    removeNewer();
    expect(canProceedWithNativeLeave()).toBe(false);
    removeOlder();
    expect(canProceedWithNativeLeave()).toBe(true);
  });

  it("fails closed if a dirty-page guard throws", () => {
    const remove = registerNativeLeaveGuard(Symbol("broken-page"), () => {
      throw new Error("confirmation unavailable");
    });
    expect(canProceedWithNativeLeave()).toBe(false);
    remove();
  });

  it("supports an asynchronous leave guard without auto-allowing pending work", async () => {
    const leaveCheck = vi.fn(async () => false);
    const remove = registerNativeLeaveGuard(Symbol("async-page"), leaveCheck);
    await expect(canProceedWithNativeLeave()).resolves.toBe(false);
    expect(leaveCheck).toHaveBeenCalledOnce();
    remove();
  });

  it("closes only the most recently registered overlay", () => {
    const first = vi.fn();
    const second = vi.fn();
    const removeFirst = registerNativeBackOverlay(Symbol("drawer"), first);
    const removeSecond = registerNativeBackOverlay(Symbol("dialog"), second);

    expect(hasNativeBackOverlay()).toBe(true);
    expect(dismissTopNativeBackOverlay()).toBe(true);
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();

    removeSecond();
    expect(dismissTopNativeBackOverlay()).toBe(true);
    expect(first).toHaveBeenCalledOnce();
    removeFirst();
    expect(hasNativeBackOverlay()).toBe(false);
    expect(dismissTopNativeBackOverlay()).toBe(false);
  });

  it("keeps a non-dismissible modal from popping the route underneath", () => {
    const remove = registerNativeBackOverlay(Symbol("critical-dialog"));
    expect(
      decideNativeBackAction({
        hasOverlay: hasNativeBackOverlay(),
        canGoBack: true,
        hasDeepLinkFallback: false,
      }),
    ).toBe("dismiss-overlay");
    remove();
  });

  it.each([
    [{ hasOverlay: true, canGoBack: true, hasDeepLinkFallback: true }, "dismiss-overlay"],
    [{ hasOverlay: false, canGoBack: true, hasDeepLinkFallback: true }, "route-back"],
    [{ hasOverlay: false, canGoBack: false, hasDeepLinkFallback: true }, "deep-link-fallback"],
    [{ hasOverlay: false, canGoBack: false, hasDeepLinkFallback: false }, "stay"],
  ] as const)("chooses the first applicable Back action: %o", (input, expected) => {
    expect(decideNativeBackAction(input)).toBe(expected);
  });
});

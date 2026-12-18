import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { focusManager, onlineManager } from "@tanstack/react-query";
import {
  appLifecycleStore,
  createAppLifecycleStore,
  installAppLifecycleAdapters,
  LONG_BACKGROUND_THRESHOLD_MS,
  shouldRefetchOnAppFocus,
} from "./app-lifecycle";

describe("app lifecycle coordination", () => {
  afterEach(() => {
    onlineManager.setOnline(true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("deduplicates repeated active signals and records one resume duration", () => {
    const store = createAppLifecycleStore();
    const events: string[] = [];
    store.subscribeEvents((event) => events.push(event.type));

    store.transition(false, "native", 1_000);
    store.transition(true, "native", 4_000);
    store.transition(true, "native", 4_001);
    store.transition(true, "native", 4_002);

    expect(events).toEqual(["background", "resume"]);
    expect(store.getSnapshot()).toEqual({
      isActive: true,
      backgroundedAt: null,
      lastResumeDurationMs: 3_000,
      resumeGeneration: 1,
    });
  });

  it("keeps short and long background durations as in-memory hints", () => {
    const store = createAppLifecycleStore();
    store.transition(false, "native", 10_000);
    store.transition(true, "native", 10_500);
    expect(store.getSnapshot().lastResumeDurationMs).toBe(500);

    store.transition(false, "native", 11_000);
    store.transition(true, "native", 11_000 + LONG_BACKGROUND_THRESHOLD_MS);
    expect(store.getSnapshot().lastResumeDurationMs).toBe(
      LONG_BACKGROUND_THRESHOLD_MS,
    );
    expect(store.getSnapshot().resumeGeneration).toBe(2);
  });

  it("suppresses broad focus refetch only for a short native return", () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);

    appLifecycleStore.transition(false, "native", 1_000);
    appLifecycleStore.transition(true, "native", 2_000);
    expect(shouldRefetchOnAppFocus()).toBe(false);

    appLifecycleStore.transition(false, "native", 3_000);
    appLifecycleStore.transition(
      true,
      "native",
      3_000 + LONG_BACKGROUND_THRESHOLD_MS,
    );
    expect(shouldRefetchOnAppFocus()).toBe(true);
  });

  it("unsubscribed observers do not receive later lifecycle events", () => {
    const store = createAppLifecycleStore();
    const observer = vi.fn();
    const unsubscribe = store.subscribeEvents(observer);

    store.transition(false, "web", 10);
    unsubscribe();
    store.transition(true, "web", 20);

    expect(observer).toHaveBeenCalledTimes(1);
  });

  it("connects native app state to one focus source and removes the listener", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    let nativeCallback: ((state: { isActive: boolean }) => void) | undefined;
    const removeListener = vi.fn(async () => undefined);
    vi.spyOn(App, "addListener").mockImplementation(async (_eventName, listener) => {
      nativeCallback = listener as unknown as (state: { isActive: boolean }) => void;
      return { remove: removeListener } as never;
    });
    if (!appLifecycleStore.getSnapshot().isActive) {
      appLifecycleStore.transition(true, "native");
    }
    installAppLifecycleAdapters();
    const generationBefore = appLifecycleStore.getSnapshot().resumeGeneration;
    const unsubscribe = focusManager.subscribe(() => undefined);
    await Promise.resolve();

    act(() => {
      for (let pass = 0; pass < 2; pass += 1) {
        nativeCallback?.({ isActive: false });
        nativeCallback?.({ isActive: true });
        nativeCallback?.({ isActive: true });
      }
    });
    expect(focusManager.isFocused()).toBe(true);
    expect(appLifecycleStore.getSnapshot().resumeGeneration).toBe(generationBefore + 2);

    unsubscribe();
    await Promise.resolve();
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  it("feeds browser network flaps through one online manager with stable recovery", () => {
    vi.useFakeTimers();
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(false);
    installAppLifecycleAdapters();
    const observed: Array<boolean | undefined> = [];
    const unsubscribe = onlineManager.subscribe((online) => observed.push(online));

    for (let pass = 0; pass < 2; pass += 1) {
      act(() => window.dispatchEvent(new Event("offline")));
      expect(onlineManager.isOnline()).toBe(false);

      act(() => window.dispatchEvent(new Event("online")));
      vi.advanceTimersByTime(500);
      act(() => window.dispatchEvent(new Event("offline")));
      vi.advanceTimersByTime(750);
      expect(onlineManager.isOnline()).toBe(false);

      act(() => window.dispatchEvent(new Event("online")));
      vi.advanceTimersByTime(750);
      expect(onlineManager.isOnline()).toBe(true);
    }
    expect(observed.filter((online) => online === false)).toHaveLength(2);
    expect(observed.filter((online) => online === true)).toHaveLength(2);

    unsubscribe();
    vi.useRealTimers();
  });

  it("keeps ordinary web visibility focus behavior", () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(false);
    installAppLifecycleAdapters();
    const unsubscribe = focusManager.subscribe(() => undefined);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(focusManager.isFocused()).toBe(false);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(focusManager.isFocused()).toBe(true);
    unsubscribe();
  });
});

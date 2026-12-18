import { describe, expect, it, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { confirmDiscardChanges, useDirtyNavigationGuard } from "./use-dirty-guard";
import { canProceedWithNativeLeave } from "../native-navigation-state";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useDirtyNavigationGuard", () => {
  it("adds beforeunload while dirty and removes it when clean", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");

    const { rerender, unmount } = renderHook(({ dirty }) => useDirtyNavigationGuard(dirty), {
      initialProps: { dirty: false },
    });
    expect(add).not.toHaveBeenCalledWith("beforeunload", expect.anything());

    rerender({ dirty: true });
    expect(add).toHaveBeenCalledWith("beforeunload", expect.any(Function));

    rerender({ dirty: false });
    expect(remove).toHaveBeenCalledWith("beforeunload", expect.any(Function));

    rerender({ dirty: true });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(canProceedWithNativeLeave()).toBe(false);
    vi.mocked(window.confirm).mockReturnValue(true);
    expect(canProceedWithNativeLeave()).toBe(true);
    unmount();
    expect(remove).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    expect(canProceedWithNativeLeave()).toBe(true);
  });

  it("prevents default on beforeunload while dirty", () => {
    const { rerender } = renderHook(({ dirty }) => useDirtyNavigationGuard(dirty), {
      initialProps: { dirty: true },
    });
    const event = new Event("beforeunload", { cancelable: true });
    const preventDefault = vi.spyOn(event, "preventDefault");
    window.dispatchEvent(event);
    expect(preventDefault).toHaveBeenCalled();
    rerender({ dirty: false });
  });
});

describe("confirmDiscardChanges", () => {
  it("delegates to window.confirm with a default message", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    expect(confirmDiscardChanges()).toBe(true);
    expect(confirm).toHaveBeenCalledWith("You have unsaved changes. Discard them?");
  });
});

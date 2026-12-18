import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { onlineManager } from "@tanstack/react-query";

vi.mock("./reload", () => ({ reloadApplication: vi.fn() }));

import { reloadApplication } from "./reload";
import {
  CHUNK_RECOVERY_KEY,
  CHUNK_RECOVERY_WINDOW_MS,
  attemptChunkRecovery,
  clearChunkRecoveryMarker,
  isChunkLoadError,
} from "./chunk-recovery";

const reloadMock = vi.mocked(reloadApplication);

beforeEach(() => {
  onlineManager.setOnline(true);
  sessionStorage.clear();
  clearChunkRecoveryMarker();
  reloadMock.mockClear();
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

describe("isChunkLoadError — conservative classification", () => {
  it("recognizes Chrome/Firefox dynamic import failures", () => {
    expect(
      isChunkLoadError(
        new Error(
          "Failed to fetch dynamically imported module: http://localhost:5173/assets/index-abc.js",
        ),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new Error("error loading dynamically imported module http://localhost/x"),
      ),
    ).toBe(true);
  });

  it("recognizes Safari module script failures", () => {
    expect(
      isChunkLoadError(new Error("Importing a module script failed.")),
    ).toBe(true);
  });

  it("recognizes webpack chunk failures and ChunkLoadError by name", () => {
    const error = new Error("Loading chunk 5 failed");
    expect(isChunkLoadError(error)).toBe(true);

    const named = new Error("anything");
    named.name = "ChunkLoadError";
    expect(isChunkLoadError(named)).toBe(true);
  });

  it("recognizes CSS chunk preload failures", () => {
    expect(
      isChunkLoadError(new Error("Unable to preload CSS for chunk index")),
    ).toBe(true);
  });

  it("rejects ordinary application errors", () => {
    expect(isChunkLoadError(new TypeError("x is not a function"))).toBe(false);
    expect(isChunkLoadError(new Error("Network request failed"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch dynamically imported module")).toBe(
      false,
    );
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe("attemptChunkRecovery — guarded single reload", () => {
  it("reloads once and writes a numeric marker when no attempt is fresh", () => {
    const action = attemptChunkRecovery();

    expect(action).toBe("reloaded");
    expect(reloadMock).toHaveBeenCalledTimes(1);

    const marker = sessionStorage.getItem(CHUNK_RECOVERY_KEY);
    expect(marker).toMatch(/^\d+$/);
    expect(Number(marker)).toBeGreaterThan(0);
  });

  it("blocks a second attempt while the marker is fresh (no reload loop)", () => {
    expect(attemptChunkRecovery()).toBe("reloaded");
    reloadMock.mockClear();

    expect(attemptChunkRecovery()).toBe("blocked");
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it("allows recovery again once the marker is stale", () => {
    sessionStorage.setItem(
      CHUNK_RECOVERY_KEY,
      String(Date.now() - CHUNK_RECOVERY_WINDOW_MS - 1_000),
    );

    const action = attemptChunkRecovery();

    expect(action).toBe("reloaded");
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it("does not reload while offline", () => {
    onlineManager.setOnline(false);

    expect(attemptChunkRecovery()).toBe("offline");
    expect(reloadMock).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CHUNK_RECOVERY_KEY)).toBeNull();
  });

  it("treats a corrupted marker as absent", () => {
    sessionStorage.setItem(CHUNK_RECOVERY_KEY, "not-a-timestamp");

    expect(attemptChunkRecovery()).toBe("reloaded");
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it("stores no sensitive value in the marker", () => {
    attemptChunkRecovery();

    expect(CHUNK_RECOVERY_KEY).not.toMatch(
      /token|refresh|csrf|password|secret|credential|session/i,
    );
    const marker = sessionStorage.getItem(CHUNK_RECOVERY_KEY) ?? "";
    expect(marker).not.toMatch(/[a-zA-Z]/);
  });
});

describe("clearChunkRecoveryMarker — success path re-arms recovery", () => {
  it("removes the marker so a later failure may recover once more", () => {
    expect(attemptChunkRecovery()).toBe("reloaded");
    reloadMock.mockClear();

    clearChunkRecoveryMarker();
    expect(sessionStorage.getItem(CHUNK_RECOVERY_KEY)).toBeNull();

    expect(attemptChunkRecovery()).toBe("reloaded");
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });
});

import { describe, it, expect } from "vitest";
import { authorizationKeys } from "./authorization-keys";

describe("authorizationKeys", () => {
  it("all returns base authorization key", () => {
    expect(authorizationKeys.all).toEqual(["authorization"]);
  });

  it("context returns key with userId and institutionId", () => {
    const key = authorizationKeys.context("user-1", "inst-1");
    expect(key).toEqual(["authorization", "user-1", "inst-1"]);
  });

  it("different users produce different keys (identity isolation)", () => {
    const keyA = authorizationKeys.context("user-a", "inst-1");
    const keyB = authorizationKeys.context("user-b", "inst-1");
    expect(keyA).not.toEqual(keyB);
  });

  it("different institutions produce different keys (tenant isolation)", () => {
    const keyA = authorizationKeys.context("user-1", "inst-a");
    const keyB = authorizationKeys.context("user-1", "inst-b");
    expect(keyA).not.toEqual(keyB);
  });

  it("same userId + institutionId produce equal keys", () => {
    const keyA = authorizationKeys.context("user-1", "inst-1");
    const keyB = authorizationKeys.context("user-1", "inst-1");
    expect(keyA).toEqual(keyB);
  });
});

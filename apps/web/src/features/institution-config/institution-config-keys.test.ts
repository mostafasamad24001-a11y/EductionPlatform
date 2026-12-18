import { describe, it, expect } from "vitest";
import { institutionConfigKeys } from "./institution-config-keys";

describe("institutionConfigKeys", () => {
  it("carries the tenant dimension on every scoped key", () => {
    expect(institutionConfigKeys.current("inst-1")).toEqual([
      "institution-config",
      "inst-1",
    ]);
    expect(institutionConfigKeys.current("inst-1")).not.toEqual(
      institutionConfigKeys.current("inst-2"),
    );
  });

  it("exposes a stable root for wide invalidation", () => {
    expect(institutionConfigKeys.all).toEqual(["institution-config"]);
  });
});

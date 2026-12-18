import { describe, it, expect } from "vitest";
import { platformAuthorizationKeys } from "@/features/platform-authorization/platform-authorization-keys";
import { authorizationKeys } from "@/features/authorization/authorization-keys";

describe("platformAuthorizationKeys", () => {
  it("all key is correct", () => {
    const result = platformAuthorizationKeys.all;
    expect(result).toEqual(["platform-authorization"]);
  });

  it("context key includes applicationUserId", () => {
    const userId = "user-123";
    const result = platformAuthorizationKeys.context(userId);
    expect(result).toEqual(["platform-authorization", userId]);
  });

  it("different users produce distinct keys", () => {
    const userA = platformAuthorizationKeys.context("user-a");
    const userB = platformAuthorizationKeys.context("user-b");
    expect(userA).not.toEqual(userB);
  });

  it("tenant authorizationKeys remain unchanged", () => {
    const { all: tenantAll, context: tenantContext } = authorizationKeys;
    const platformAll = platformAuthorizationKeys.all;
    const platformContext = platformAuthorizationKeys.context("user-1");

    expect(tenantAll).toEqual(["authorization"]);
    expect(tenantContext("user-1", "inst-1")).toEqual([
      "authorization",
      "user-1",
      "inst-1",
    ]);

    expect(platformAll).toEqual(["platform-authorization"]);
    expect(platformContext).toEqual(["platform-authorization", "user-1"]);
  });
});
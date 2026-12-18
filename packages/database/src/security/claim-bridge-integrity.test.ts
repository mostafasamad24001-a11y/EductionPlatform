/**
 * Prompt 16 — trusted Claim Bridge integrity regression.
 *
 * applyValidatedTenantContext() accepts only nominal ValidatedTenantContext
 * produced by validateTenantContext(); caller-supplied matching ids are not
 * sufficient authority. This test fails closed before touching the database.
 */
import { describe, expect, it } from "vitest";

import {
  applyValidatedTenantContext,
  ClaimBridgeError,
  type ValidatedTenantContext,
} from "./claim-bridge.js";

describe("Prompt 16 trusted claim bridge integrity", () => {
  it("rejects forged tenant context that lacks the validateTenantContext brand", async () => {
    const forged = {
      institutionId: "10000000-0000-0000-0000-0000000000a3",
      membershipId: "10000000-0000-0000-0000-0000000000a4",
      institutionName: "forged",
      institutionSlug: "forged",
      institutionStatus: "active",
      membershipStatus: "active",
      enabledFeatures: [],
    } as unknown as ValidatedTenantContext;

    const executor = {
      execute: () => {
        throw new Error("database must not be touched for forged context");
      },
    };

    await expect(
      applyValidatedTenantContext(executor, forged),
    ).rejects.toBeInstanceOf(ClaimBridgeError);
  });
});

import { describe, expect, it } from "vitest";
import { ConfigurationError } from "../../config/env.js";
import { resolveDueWorkWorkerConfig } from "./due-work.worker-config.js";

describe("due-work worker configuration", () => {
  it("enables by default in production, but leaves development and tests opt-in", () => {
    expect(resolveDueWorkWorkerConfig({}, "production")).toEqual({
      enabled: true,
      pollIntervalMs: 15_000,
      batchSize: 25,
    });
    expect(resolveDueWorkWorkerConfig({}, "development").enabled).toBe(false);
    expect(resolveDueWorkWorkerConfig({}, "test").enabled).toBe(false);
  });

  it.each(["true", "false"])(
    "accepts an explicit worker switch: %s",
    (enabled) => {
      expect(
        resolveDueWorkWorkerConfig(
          { NOTIFICATION_WORKER_ENABLED: enabled },
          "development",
        ).enabled,
      ).toBe(enabled === "true");
    },
  );

  it.each(["yes", "1", "enabled"])(
    "rejects malformed enablement configuration",
    (value) => {
      expect(() =>
        resolveDueWorkWorkerConfig(
          { NOTIFICATION_WORKER_ENABLED: value },
          "production",
        ),
      ).toThrow(ConfigurationError);
    },
  );

  it.each([
    ["NOTIFICATION_WORKER_POLL_INTERVAL_MS", "0"],
    ["NOTIFICATION_WORKER_POLL_INTERVAL_MS", "500"],
    ["NOTIFICATION_WORKER_POLL_INTERVAL_MS", "300001"],
    ["NOTIFICATION_WORKER_POLL_INTERVAL_MS", "fast"],
    ["NOTIFICATION_WORKER_BATCH_SIZE", "0"],
    ["NOTIFICATION_WORKER_BATCH_SIZE", "101"],
    ["NOTIFICATION_WORKER_BATCH_SIZE", "many"],
  ])("rejects invalid %s", (key, value) => {
    expect(() =>
      resolveDueWorkWorkerConfig({ [key]: value }, "test"),
    ).toThrow(key);
  });

  it("accepts bounded polling and batch settings", () => {
    expect(
      resolveDueWorkWorkerConfig(
        {
          NOTIFICATION_WORKER_ENABLED: "true",
          NOTIFICATION_WORKER_POLL_INTERVAL_MS: "5000",
          NOTIFICATION_WORKER_BATCH_SIZE: "40",
        },
        "development",
      ),
    ).toEqual({
      enabled: true,
      pollIntervalMs: 5000,
      batchSize: 40,
    });
  });

  it("treats blank optional settings as unset", () => {
    expect(
      resolveDueWorkWorkerConfig(
        {
          NOTIFICATION_WORKER_ENABLED: " ",
          NOTIFICATION_WORKER_POLL_INTERVAL_MS: " ",
          NOTIFICATION_WORKER_BATCH_SIZE: " ",
        },
        "test",
      ),
    ).toEqual({
      enabled: false,
      pollIntervalMs: 15_000,
      batchSize: 25,
    });
  });
});

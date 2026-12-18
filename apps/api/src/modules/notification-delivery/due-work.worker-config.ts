import {
  ConfigurationError,
  type AppConfigMode,
} from "../../config/env.js";

export interface DueWorkWorkerConfig {
  enabled: boolean;
  pollIntervalMs: number;
  batchSize: number;
}

const DEFAULT_POLL_INTERVAL_MS = 15_000;
const MIN_POLL_INTERVAL_MS = 1_000;
const MAX_POLL_INTERVAL_MS = 300_000;
const DEFAULT_BATCH_SIZE = 25;
const MAX_BATCH_SIZE = 100;

function readPositiveInteger(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = env[key]?.trim();
  if (raw === undefined || raw === "") return fallback;
  if (!/^[0-9]+$/u.test(raw)) {
    throw new ConfigurationError(
      `${key} must be an integer between ${minimum} and ${maximum}.`,
    );
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new ConfigurationError(
      `${key} must be an integer between ${minimum} and ${maximum}.`,
    );
  }
  return value;
}

export function resolveDueWorkWorkerConfig(
  env: NodeJS.ProcessEnv = process.env,
  mode: AppConfigMode = "development",
): DueWorkWorkerConfig {
  const rawEnabled = env["NOTIFICATION_WORKER_ENABLED"]?.trim().toLowerCase();
  let enabled = mode === "production";

  if (rawEnabled !== undefined && rawEnabled !== "") {
    if (rawEnabled !== "true" && rawEnabled !== "false") {
      throw new ConfigurationError(
        "NOTIFICATION_WORKER_ENABLED must be either 'true' or 'false'.",
      );
    }
    enabled = rawEnabled === "true";
  }

  return {
    enabled,
    pollIntervalMs: readPositiveInteger(
      env,
      "NOTIFICATION_WORKER_POLL_INTERVAL_MS",
      DEFAULT_POLL_INTERVAL_MS,
      MIN_POLL_INTERVAL_MS,
      MAX_POLL_INTERVAL_MS,
    ),
    batchSize: readPositiveInteger(
      env,
      "NOTIFICATION_WORKER_BATCH_SIZE",
      DEFAULT_BATCH_SIZE,
      1,
      MAX_BATCH_SIZE,
    ),
  };
}

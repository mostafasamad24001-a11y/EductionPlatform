import { buildApp } from "./app.js";
import { ConfigurationError, resolveConfig, type AppConfig } from "./config/env.js";
import { loadLocalEnv } from "./config/local-env.js";
import { createShutdownController, registerShutdownSignals } from "./lib/shutdown.js";
import { getDb } from "./lib/db/database.js";
import { createDueWorkProcessor } from "./modules/notification-delivery/due-work.processor.js";
import { createDueWorkWorker } from "./modules/notification-delivery/due-work.worker.js";
import {
  resolveDueWorkWorkerConfig,
  type DueWorkWorkerConfig,
} from "./modules/notification-delivery/due-work.worker-config.js";

/**
 * Server entry point.
 *
 * Responsibilities:
 * 1. Load the optional repository-root `.env` (fill-in only; the process
 *    environment always wins) - see config/local-env.ts
 * 2. Validate environment configuration (fail-fast; errors name keys only)
 * 3. Build the configured Fastify application
 * 4. Start listening
 * 5. Start the configured background worker after the API is listening
 * 6. Handle startup failure gracefully and stop the worker before closing DB
 *
 * This file must remain extremely small.
 * Configuration rules live in config/env.ts.
 * All business logic lives in modules/.
 */

function resolveStartupConfig(): AppConfig {
  try {
    return resolveConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      console.error(`Configuration error: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}

function resolveStartupWorkerConfig(mode: AppConfig["mode"]): DueWorkWorkerConfig {
  try {
    return resolveDueWorkWorkerConfig(process.env, mode);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      console.error(`Configuration error: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}

// Boot ordering: the root .env must be applied before configuration is
// validated, otherwise its keys are invisible to resolveConfig().
loadLocalEnv();

const config = resolveStartupConfig();
const workerConfig = resolveStartupWorkerConfig(config.mode);

async function main(): Promise<void> {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let worker: ReturnType<typeof createDueWorkWorker> | null = null;
  try {
    app = await buildApp(config);
    await app.listen({ port: config.port, host: config.host });
    app.log.info(`API server listening on http://${config.host}:${config.port}`);

    worker = workerConfig.enabled
      ? createDueWorkWorker({
          processor: createDueWorkProcessor({
            db: getDb(),
            now: () => new Date(),
            batchSize: workerConfig.batchSize,
          }),
          pollIntervalMs: workerConfig.pollIntervalMs,
          batchSize: workerConfig.batchSize,
          logger: {
            info: (fields, message) => app!.log.info(fields, message),
            error: (fields, message) => app!.log.error(fields, message),
          },
        })
      : null;
    worker?.start();
    if (config.mode === "production" && worker === null) {
      app.log.warn(
        "Notification due-work worker is explicitly disabled in production",
      );
    }

    const shutdown = createShutdownController({
      close: async () => {
        await worker?.stop();
        await app!.close();
      },
      exit: (code) => process.exit(code),
      log: {
        info: (message) => app!.log.info(message),
        error: (message) => app!.log.error(message),
      },
    });

    registerShutdownSignals(process, shutdown);
  } catch (error) {
    const safeFailure = {
      errorType: error instanceof Error ? error.name : "UnknownError",
      ...(error instanceof ConfigurationError ? { message: error.message } : {}),
      ...(typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? { errorCode: error.code }
        : {}),
    };
    if (app) app.log.error(safeFailure, "Failed to start API server");
    else console.error("Failed to start API server", safeFailure);

    try {
      await worker?.stop();
    } catch (stopError) {
      app?.log.error(
        { errorType: stopError instanceof Error ? stopError.name : "UnknownError" },
        "Failed to stop notification worker after startup failure",
      );
    }

    try {
      await app?.close();
    } catch (closeError) {
      app?.log.error(
        { errorType: closeError instanceof Error ? closeError.name : "UnknownError" },
        "Failed to close API after startup failure",
      );
    }
    process.exitCode = 1;
  }
}

main();

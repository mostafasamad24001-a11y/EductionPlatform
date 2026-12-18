import type {
  DueWorkProcessor,
  DueWorkSummary,
} from "./due-work.processor.js";

export interface DueWorkWorkerLogger {
  info(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

export interface DueWorkWorkerOptions {
  processor: Pick<DueWorkProcessor, "runOnce">;
  pollIntervalMs: number;
  batchSize: number;
  logger?: DueWorkWorkerLogger;
}

export interface DueWorkWorker {
  /** Starts one immediate pass followed by non-overlapping polling passes. */
  start(): boolean;
  /** Stops future polls and waits for the current pass to settle. */
  stop(): Promise<void>;
}

function hasActivity(summary: DueWorkSummary): boolean {
  return (
    Object.values(summary.uncertain).some((count) => count > 0) ||
    Object.values(summary.retries).some((count) => count > 0) ||
    Object.values(summary.reminders).some((count) => count > 0) ||
    summary.notificationsCreated > 0
  );
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/**
 * Process-persistent due work is authoritative; this loop only schedules
 * bounded calls to the existing PostgreSQL-backed processor. Database leases
 * coordinate separate API instances, while this instance prevents its own
 * polls from overlapping. No notification content or provider data is logged.
 */
export function createDueWorkWorker(
  options: DueWorkWorkerOptions,
): DueWorkWorker {
  let completion: Promise<void> | null = null;
  let stopRequested = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let resolveDelay: (() => void) | null = null;

  function waitForNextPoll(): Promise<void> {
    return new Promise((resolve) => {
      resolveDelay = resolve;
      timer = setTimeout(() => {
        timer = null;
        resolveDelay = null;
        resolve();
      }, options.pollIntervalMs);
    });
  }

  function wakePoll(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const resolve = resolveDelay;
    resolveDelay = null;
    resolve?.();
  }

  async function runLoop(): Promise<void> {
    options.logger?.info(
      {
        pollIntervalMs: options.pollIntervalMs,
        batchSize: options.batchSize,
      },
      "Notification due-work worker started",
    );

    while (!stopRequested) {
      try {
        const summary = await options.processor.runOnce();
        if (hasActivity(summary)) {
          options.logger?.info(
            { summary },
            "Notification due-work pass completed",
          );
        }
      } catch (error) {
        // Database/provider error messages may carry query or destination
        // details. Report only the safe error class and keep the loop alive.
        options.logger?.error(
          { errorType: errorType(error) },
          "Notification due-work pass failed",
        );
      }

      if (!stopRequested) await waitForNextPoll();
    }

    options.logger?.info({}, "Notification due-work worker stopped");
  }

  return {
    start(): boolean {
      if (completion !== null) return false;
      stopRequested = false;
      completion = runLoop();
      return true;
    },

    async stop(): Promise<void> {
      const current = completion;
      if (current === null) return;

      stopRequested = true;
      wakePoll();
      await current;
      if (completion === current) completion = null;
    },
  };
}

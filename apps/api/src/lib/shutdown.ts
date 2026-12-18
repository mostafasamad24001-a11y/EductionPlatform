/**
 * Graceful shutdown controller (RELEASE-HARDENING-PLAN 42).
 *
 * First signal  -> log -> `app.close()` (which drains the DB pool via the
 *                  Fastify `onClose` hook) -> exit 0.
 * Close failure -> error log -> exit 1.
 * Second signal during drain -> immediate exit 1.
 * Drain exceeding `forceExitMs` -> error log -> forced exit 1.
 *
 * Process wiring (`process.on`) lives in `server.ts`; everything here is
 * injectable so the behaviour is unit-testable without a real process.
 *
 * Log volume: a successful shutdown emits exactly one info line (the same
 * single line the entry point emitted before this module existed). Additional
 * lines are error-level and only occur on the failure paths that plan 24
 * requires to be visible (close rejection, force exit, second signal).
 */

export const SHUTDOWN_FORCE_EXIT_MS = 10_000;

export type ShutdownSignal = "SIGINT" | "SIGTERM";

export interface ShutdownLogger {
  info(message: string): void;
  error(message: string): void;
}

export interface ShutdownProcess {
  on(signal: ShutdownSignal, listener: () => void): unknown;
}

export interface ShutdownOptions {
  close: () => Promise<void> | void;
  exit: (code: number) => void;
  log: ShutdownLogger;
  forceExitMs?: number;
}

export interface ShutdownController {
  handleSignal(signal: ShutdownSignal): void;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return String(error);
}

export function createShutdownController(
  options: ShutdownOptions,
): ShutdownController {
  const forceExitMs = options.forceExitMs ?? SHUTDOWN_FORCE_EXIT_MS;
  let shuttingDown = false;

  const handleSignal = (signal: ShutdownSignal): void => {
    if (shuttingDown) {
      options.log.error(
        `Second ${signal} received during shutdown - exiting immediately`,
      );
      options.exit(1);
      return;
    }
    shuttingDown = true;
    options.log.info(`${signal} received - draining connections`);

    const forceExitTimer = setTimeout(() => {
      options.log.error(
        `Shutdown still draining after ${forceExitMs}ms - force exit`,
      );
      options.exit(1);
    }, forceExitMs);

    void (async () => {
      try {
        await options.close();
        clearTimeout(forceExitTimer);
        options.exit(0);
      } catch (error) {
        clearTimeout(forceExitTimer);
        options.log.error(`Shutdown failed - ${describeError(error)}`);
        options.exit(1);
      }
    })();
  };

  return { handleSignal };
}

/** Wire `SIGINT` + `SIGTERM` to a shutdown controller. */
export function registerShutdownSignals(
  process_: ShutdownProcess,
  controller: ShutdownController,
): void {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process_.on(signal, () => controller.handleSignal(signal));
  }
}

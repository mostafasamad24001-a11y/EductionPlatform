import { afterEach, describe, expect, it, vi } from "vitest";
import type { DueWorkSummary } from "./due-work.processor.js";
import { createDueWorkWorker } from "./due-work.worker.js";

function emptySummary(): DueWorkSummary {
  return {
    now: "2026-01-01T00:00:00.000Z",
    uncertain: { found: 0, resolved: 0, parked: 0, skipped: 0, errored: 0 },
    retries: {
      claimed: 0,
      succeeded: 0,
      nextAttemptScheduled: 0,
      permanent: 0,
      exhausted: 0,
      suppressed: 0,
      skipped: 0,
      errored: 0,
    },
    reminders: {
      claimed: 0,
      materialized: 0,
      rescheduled: 0,
      cancelled: 0,
      skipped: 0,
      errored: 0,
    },
    notificationsCreated: 0,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("due-work worker lifecycle", () => {
  it("runs immediately, polls again, and never overlaps a slow pass", async () => {
    vi.useFakeTimers();
    let finishFirstPass!: () => void;
    const firstPass = new Promise<void>((resolve) => {
      finishFirstPass = resolve;
    });
    const runOnce = vi
      .fn<() => Promise<DueWorkSummary>>()
      .mockImplementationOnce(async () => {
        await firstPass;
        return emptySummary();
      })
      .mockResolvedValue(emptySummary());
    const worker = createDueWorkWorker({
      processor: { runOnce },
      pollIntervalMs: 5000,
      batchSize: 25,
    });

    expect(worker.start()).toBe(true);
    expect(worker.start()).toBe(false);
    await Promise.resolve();
    expect(runOnce).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(runOnce).toHaveBeenCalledTimes(1);

    finishFirstPass();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => expect(runOnce).toHaveBeenCalledTimes(2));

    await worker.stop();
  });

  it("contains a pass failure, logs no error message, and continues polling", async () => {
    vi.useFakeTimers();
    const logger = { info: vi.fn(), error: vi.fn() };
    const runOnce = vi
      .fn<() => Promise<DueWorkSummary>>()
      .mockRejectedValueOnce(new Error("sensitive database detail"))
      .mockResolvedValue(emptySummary());
    const worker = createDueWorkWorker({
      processor: { runOnce },
      pollIntervalMs: 1000,
      batchSize: 10,
      logger,
    });

    worker.start();
    await vi.waitFor(() => expect(logger.error).toHaveBeenCalledTimes(1));
    expect(logger.error).toHaveBeenCalledWith(
      { errorType: "Error" },
      "Notification due-work pass failed",
    );
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(
      "sensitive database detail",
    );

    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(runOnce).toHaveBeenCalledTimes(2));
    await worker.stop();
  });

  it("stops polling and waits for in-flight work before returning", async () => {
    vi.useFakeTimers();
    let finishPass!: () => void;
    const runOnce = vi.fn(
      () =>
        new Promise<DueWorkSummary>((resolve) => {
          finishPass = () => resolve(emptySummary());
        }),
    );
    const worker = createDueWorkWorker({
      processor: { runOnce },
      pollIntervalMs: 1000,
      batchSize: 25,
    });

    worker.start();
    await vi.waitFor(() => expect(runOnce).toHaveBeenCalledTimes(1));
    let stopped = false;
    const stopping = worker.stop().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(stopped).toBe(false);

    finishPass();
    await stopping;
    await vi.advanceTimersByTimeAsync(5000);
    expect(runOnce).toHaveBeenCalledTimes(1);
    expect(stopped).toBe(true);
  });

  it("logs only count summaries when work exists and stays quiet when idle", async () => {
    const logger = { info: vi.fn(), error: vi.fn() };
    const busy = emptySummary();
    busy.retries.claimed = 1;
    const runOnce = vi
      .fn<() => Promise<DueWorkSummary>>()
      .mockResolvedValueOnce(busy)
      .mockResolvedValue(emptySummary());
    const worker = createDueWorkWorker({
      processor: { runOnce },
      pollIntervalMs: 60_000,
      batchSize: 25,
      logger,
    });

    worker.start();
    await vi.waitFor(() =>
      expect(logger.info).toHaveBeenCalledWith(
        { summary: busy },
        "Notification due-work pass completed",
      ),
    );
    await worker.stop();
    expect(
      logger.info.mock.calls.filter(
        ([, message]) => message === "Notification due-work pass completed",
      ),
    ).toHaveLength(1);
  });
});

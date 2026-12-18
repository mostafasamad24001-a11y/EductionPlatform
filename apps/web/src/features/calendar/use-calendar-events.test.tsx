import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCalendarEvents } from "./use-calendar-events";

const { mockTenantApiClient, mockReadGate } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockReadGate: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

vi.mock("./calendar-gate", () => ({
  useCalendarReadGate: () => mockReadGate(),
  useCalendarWriteGate: () => ({
    institutionId: "institution-1",
    canWrite: true,
  }),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useCalendarEvents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReadGate.mockReturnValue({
      institutionId: "institution-1",
      enabled: true,
    });
    mockTenantApiClient.mockResolvedValue({
      calendarEvents: [],
      from: "2026-09-01",
      to: "2026-09-30",
      institutionTimezone: "Asia/Baghdad",
    });
  });

  it("sends the keyed date and academic filters and forwards cancellation", async () => {
    const { result } = renderHook(
      () =>
        useCalendarEvents("2026-09-01", "2026-09-30", {
          eventType: "exam",
          academicYearId: "year-1",
          termId: "term-1",
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/calendar-events?from=2026-09-01&to=2026-09-30&eventType=exam&academicYearId=year-1&termId=term-1",
      "institution-1",
      { signal: expect.any(AbortSignal) },
    );
  });
});

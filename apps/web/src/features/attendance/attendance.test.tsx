import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AttendanceRosterTable } from "./AttendanceRosterTable";

const tenantRequest = vi.fn();
let gate = { applicationUserId: "user-1", institutionMembershipId: "member-1", institutionId: "inst-1",
  canReadOwn: true, canRecord: true, scopeReady: true };
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => tenantRequest(...args) }));
vi.mock("./attendance-gate", () => ({ useAttendanceGate: () => gate }));

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => { tenantRequest.mockReset(); gate = { applicationUserId: "user-1", institutionMembershipId: "member-1",
  institutionId: "inst-1", canReadOwn: true, canRecord: true, scopeReady: true }; });

describe("Build 3.4 attendance Web behavior", () => {
  it("renders current and historical identity rows and derives editability", async () => {
    const user = userEvent.setup(); const onChange = vi.fn(); const id = crypto.randomUUID();
    render(<AttendanceRosterTable canWrite entries={[
      { offeringEnrollmentId: id, student: { membershipId: crypto.randomUUID(), displayName: "Current", avatarUrl: null },
        eligibility: "current", status: null, recordedBy: null, createdAt: null, updatedAt: null },
      { offeringEnrollmentId: crypto.randomUUID(), student: { membershipId: crypto.randomUUID(), displayName: null, avatarUrl: null },
        eligibility: "historical", status: "absent", recordedBy: { membershipId: crypto.randomUUID(), displayName: null, avatarUrl: null },
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    ]} values={new Map()} onChange={onChange} />);
    expect(screen.getByText("Unnamed student")).toBeInTheDocument();
    const controls = screen.getAllByLabelText("Attendance status");
    expect(controls[0]).toBeEnabled(); expect(controls[1]).toBeDisabled();
    await user.selectOptions(controls[0]!, "present"); expect(onChange).toHaveBeenCalledWith(id, "present");
  });

  it("blocks every row when session canWrite is false", () => {
    render(<AttendanceRosterTable canWrite={false} entries={[{ offeringEnrollmentId: crypto.randomUUID(),
      student: { membershipId: crypto.randomUUID(), displayName: "Student", avatarUrl: null }, eligibility: "current",
      status: "present", recordedBy: { membershipId: crypto.randomUUID(), displayName: "Teacher", avatarUrl: null },
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }]} values={new Map()} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Attendance status")).toBeDisabled();
  });

  it("fails closed at mutation execution after permission loss with zero network", async () => {
    const { useAttendanceMutation, AttendanceWriteUnavailableError } = await import("./use-attendance-mutation");
    gate.canRecord = false;
    const { result } = renderHook(() => useAttendanceMutation("session-1"), { wrapper: wrapper() });
    await expect(result.current.mutateAsync({ entries: [{ offeringEnrollmentId: crypto.randomUUID(), status: "present" }] }))
      .rejects.toBeInstanceOf(AttendanceWriteUnavailableError);
    expect(tenantRequest).not.toHaveBeenCalled();
  });

  it("does not issue roster discovery when attendance.record is denied", async () => {
    const { useAttendanceRoster } = await import("./use-attendance-roster"); gate.canRecord = false;
    renderHook(() => useAttendanceRoster("session-1", { limit: 50, offset: 0 }), { wrapper: wrapper() });
    await Promise.resolve(); expect(tenantRequest).not.toHaveBeenCalled();
  });

  it("does not issue own history when attendance.read is denied", async () => {
    const { useMyAttendance } = await import("./use-my-attendance"); gate.canReadOwn = false;
    renderHook(() => useMyAttendance({ limit: 50, offset: 0 }), { wrapper: wrapper() });
    await Promise.resolve(); expect(tenantRequest).not.toHaveBeenCalled();
  });

  it("partitions keys by exact identity, membership, tenant, session, and filters", async () => {
    const { attendanceKeys } = await import("./attendance-keys");
    expect(attendanceKeys.roster(gate, "session-1", { limit: 50, offset: 0 })).toEqual([
      "attendance", "roster", "user-1", "member-1", "inst-1", "session-1", { limit: 50, offset: 0 },
    ]);
    expect(attendanceKeys.own(gate, { status: "late", limit: 50, offset: 0 })[1]).toBe("own");
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RecurrenceDetailDrawer } from "./RecurrenceDetailDrawer";

vi.mock("./use-recurrence-rules", () => ({ useRecurrenceRule: () => ({ isLoading: false, isError: false, data: { subject: { name: "Math" }, sessionType: { id: "type", name: "Lecture", code: null, status: "archived" }, occurrences: [
  { occurrenceDate: "2026-09-07", scheduledSessionId: "session", currentDate: "2026-09-08", currentStartTime: "10:00", currentEndTime: "11:00", state: "rescheduled" },
  { occurrenceDate: "2026-09-14", scheduledSessionId: null, currentDate: null, currentStartTime: null, currentEndTime: null, state: "deleted" },
  { occurrenceDate: "2026-09-21", scheduledSessionId: null, currentDate: null, currentStartTime: null, currentEndTime: null, state: "untracked_missing" },
] } }) }));

describe("recurrence history UI", () => {
  it("renders archived type, source-truth states, and safe missing copy without raw IDs", () => {
    render(<RecurrenceDetailDrawer id="rule" onClose={() => {}} />);
    expect(screen.getByText("Lecture (Archived)")).toBeInTheDocument();
    expect(screen.getByText("Rescheduled")).toBeInTheDocument();
    expect(screen.getByText("Deleted")).toBeInTheDocument();
    expect(screen.getByText("Historical occurrence unavailable")).toBeInTheDocument();
    expect(screen.queryByText("session")).toBeNull();
  });
});

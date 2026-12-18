import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/features/localization/i18n";
import { ScheduledSessionCard, summariseTeachers } from "./ScheduledSessionCard";
import { ScheduledSessionStatusBadge } from "./ScheduledSessionStatusBadge";
import type { ScheduledSessionResponse } from "@education-template/shared";

const INST = "33333333-3333-3333-3333-333333333333";

function session(over: Partial<ScheduledSessionResponse> = {}): ScheduledSessionResponse {
  return {
    id: "55555555-5555-5555-5555-555555555555",
    institutionId: INST,
    subjectOfferingId: "44444444-4444-4444-4444-444444444444",
    date: "2026-02-02",
    startTime: "09:00",
    endTime: "10:00",
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
    location: "Room 101",
    notes: null,
    status: "scheduled",
    subject: { id: "s1", code: "CS", name: "Computer Science" },
    cohort: { id: "c1", name: "Cohort A" },
    term: { id: "t1", name: "Term 1" },
    academicYear: { id: "y1", name: "2025/26" },
    teachers: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

describe("summariseTeachers", () => {
  it("0 teachers => Unassigned", () => {
    expect(summariseTeachers(session())).toBe("Unassigned");
  });

  it("1 teacher with displayName => name", () => {
    expect(
      summariseTeachers(
        session({ teachers: [{ membershipId: "a", displayName: "Ada Lovelace", avatarUrl: null }] }),
      ),
    ).toBe("Ada Lovelace");
  });

  it("1 teacher without displayName => Teacher", () => {
    expect(
      summariseTeachers(session({ teachers: [{ membershipId: "a", displayName: "", avatarUrl: null }] })),
    ).toBe("Teacher");
  });

  it("2 teachers => name1, name2", () => {
    expect(
      summariseTeachers(
        session({
          teachers: [
            { membershipId: "a", displayName: "Ada", avatarUrl: null },
            { membershipId: "b", displayName: "Grace", avatarUrl: null },
          ],
        }),
      ),
    ).toBe("Ada, Grace");
  });

  it("3+ teachers => name1, name2, +N compact", () => {
    expect(
      summariseTeachers(
        session({
          teachers: [
            { membershipId: "a", displayName: "Ada", avatarUrl: null },
            { membershipId: "b", displayName: "Grace", avatarUrl: null },
            { membershipId: "c", displayName: "Alan", avatarUrl: null },
          ],
        }),
      ),
    ).toBe("Ada, Grace, +1");
  });
});

describe("ScheduledSessionCard", () => {
  it("renders subject, time, cohort, teacher summary, and location", () => {
    render(
      <ScheduledSessionCard
        session={session({
          teachers: [{ membershipId: "a", displayName: "Ada Lovelace", avatarUrl: null }],
        })}
        onSelect={() => {}}
      />,
    );
    expect(screen.getByText("Computer Science")).toBeInTheDocument();
    expect(screen.getByText("CS")).toBeInTheDocument();
    expect(screen.getByText(/9:00 AM – 10:00 AM/)).toBeInTheDocument();
    expect(screen.getByText("Cohort A")).toBeInTheDocument();
    expect(screen.getByText(/Teachers:/)).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Room 101")).toBeInTheDocument();
  });

  it("shows Unassigned when no teachers", () => {
    render(<ScheduledSessionCard session={session()} onSelect={() => {}} />);
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
  });

  it("renders an authorized historical room summary through timetable read data", () => {
    render(<ScheduledSessionCard session={session({ roomId: "room-a", room: { id: "room-a", name: "Archived Lab", code: "AL", building: null, floor: null, status: "archived" } })} onSelect={() => {}} />);
    expect(screen.getByText("Archived Lab")).toBeInTheDocument();
  });

  it("renders an authorized archived session type summary through timetable read data", () => {
    render(<ScheduledSessionCard session={session({ sessionTypeId: "type-a", sessionType: { id: "type-a", name: "Lecture", code: "LEC", status: "archived" } })} onSelect={() => {}} />);
    expect(screen.getByText("Lecture (Archived)")).toBeInTheDocument();
  });

  it("does not render raw UUIDs", () => {
    render(<ScheduledSessionCard session={session()} onSelect={() => {}} />);
    expect(screen.queryByText("55555555-5555-5555-5555-555555555555")).toBeNull();
    expect(screen.queryByText("44444444-4444-4444-4444-444444444444")).toBeNull();
    expect(screen.queryByText(INST)).toBeNull();
  });

  it("carries an accessible label combining subject, time, status, location", () => {
    render(<ScheduledSessionCard session={session()} onSelect={() => {}} />);
    expect(
      screen.getByRole("button", {
        name: /Computer Science, 9:00 AM – 10:00 AM, Scheduled, Room 101/,
      }),
    ).toBeInTheDocument();
  });

  it("calls onSelect with session id on click", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<ScheduledSessionCard session={session()} onSelect={onSelect} />);
    await user.click(
      screen.getByRole("button", { name: /Computer Science/ }),
    );
    expect(onSelect).toHaveBeenCalledWith(
      "55555555-5555-5555-5555-555555555555",
    );
  });
});

describe("ScheduledSessionStatusBadge", () => {
  it("renders scheduled text", () => {
    render(<ScheduledSessionStatusBadge status="scheduled" />);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
  });

  it("renders cancelled text", () => {
    render(<ScheduledSessionStatusBadge status="cancelled" />);
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
  });

  it("renders the status in Arabic when Arabic is selected", async () => {
    const previousLanguage = i18n.language;
    try {
      await i18n.changeLanguage("ar");
      render(<ScheduledSessionStatusBadge status="scheduled" />);
      expect(screen.getByText("مجدولة")).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });
});

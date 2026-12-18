import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScheduledSessionResponse } from "@education-template/shared";
import { TimetableAgenda } from "./TimetableAgenda";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) => key === "card.ariaLabel"
      ? `${values?.subject}, ${values?.time}, ${values?.status}, ${values?.location}`
      : key,
    i18n: { resolvedLanguage: "en" },
  }),
}));

const compactViewport = () => vi.stubGlobal("matchMedia", () => ({
  matches: true,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));
afterEach(() => vi.unstubAllGlobals());

describe("TimetableAgenda responsive week composition", () => {
  it("keeps empty-week messaging and lets the mobile selector change the focused day", () => {
    compactViewport();
    const { rerender } = render(
      <TimetableAgenda
        sessions={[]}
        hasMore={false}
        isFetchingMore={false}
        onLoadMore={vi.fn()}
        onSelect={vi.fn()}
        rangeStart="2025-09-08"
        rangeEnd="2025-09-14"
      />,
    );

    expect(screen.getAllByRole("button")).toHaveLength(7);
    expect(screen.getByText("empty.agenda")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /thu/i }));
    expect(screen.getByRole("button", { name: /thu/i })).toHaveAttribute("aria-pressed", "true");
    rerender(
      <TimetableAgenda
        sessions={[]}
        hasMore={false}
        isFetchingMore={false}
        onLoadMore={vi.fn()}
        onSelect={vi.fn()}
        rangeStart="2025-09-15"
        rangeEnd="2025-09-21"
      />,
    );
    expect(screen.getByRole("button", { name: /mon 15/i })).toHaveAttribute("aria-pressed", "true");
  });

  it("positions real sessions on a shared time axis and splits overlaps into lanes", () => {
    const onSelect = vi.fn();
    const session = (id: string, name: string, startTime: string, endTime: string): ScheduledSessionResponse => ({
      id,
      institutionId: "inst",
      subjectOfferingId: "offering",
      date: "2025-09-08",
      startTime,
      endTime,
      roomId: null,
      room: null,
      sessionTypeId: null,
      sessionType: null,
      recurrenceOrigin: null,
      location: "Room 101",
      notes: null,
      status: "scheduled",
      subject: { id: `${id}-subject`, code: null, name },
      cohort: { id: "cohort", name: "Group A" },
      term: { id: "term", name: "Term" },
      academicYear: { id: "year", name: "Year" },
      teachers: [],
      createdAt: "2025-09-01T00:00:00.000Z",
      updatedAt: "2025-09-01T00:00:00.000Z",
    });
    const { container, rerender } = render(
      <TimetableAgenda
        sessions={[
          session("s1", "Physics", "09:00", "10:00"),
          session("s2", "Chemistry", "09:30", "10:30"),
        ]}
        hasMore={false}
        isFetchingMore={false}
        onLoadMore={vi.fn()}
        onSelect={onSelect}
        rangeStart="2025-09-08"
        rangeEnd="2025-09-14"
      />,
    );

    expect(container.querySelectorAll(".timetable-hour-axis > span")).toHaveLength(2);
    const physics = screen.getByRole("button", { name: /Physics/ });
    const chemistry = screen.getByRole("button", { name: /Chemistry/ });
    expect(physics.style.gridRow).toBe("1 / span 4");
    expect(chemistry.style.gridRow).toBe("3 / span 4");
    expect(physics.style.marginInlineEnd).toBe("50%");
    expect(chemistry.style.marginInlineStart).toBe("50%");
    expect(screen.getAllByRole("button", { name: /Physics|Chemistry/ })).toHaveLength(2);
    fireEvent.click(physics);
    expect(onSelect).toHaveBeenCalledWith("s1");

    compactViewport();
    rerender(
      <TimetableAgenda
        sessions={[
          session("s1", "Physics", "09:00", "10:00"),
          session("s2", "Chemistry", "09:30", "10:30"),
        ]}
        hasMore={false}
        isFetchingMore={false}
        onLoadMore={vi.fn()}
        onSelect={onSelect}
        rangeStart="2025-09-07"
        rangeEnd="2025-09-13"
        anchorDate="2025-09-08"
      />,
    );
    expect(container.querySelector(".timetable-week-grid")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mon 8/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("button", { name: /Physics|Chemistry/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /tue/i }));
    expect(screen.queryByRole("button", { name: /Physics|Chemistry/ })).not.toBeInTheDocument();
    expect(screen.getByText("empty.day")).toBeInTheDocument();
  });
});

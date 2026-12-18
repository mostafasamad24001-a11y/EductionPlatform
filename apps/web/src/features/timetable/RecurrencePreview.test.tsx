import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecurrencePreview } from "./RecurrencePreview";

describe("RecurrencePreview", () => {
  it("renders every intended date including clean occurrences", () => {
    render(<RecurrencePreview preview={{ occurrenceCount: 3, canGenerate: false, occurrences: [
      { date: "2026-09-07", conflicts: [] },
      { date: "2026-09-14", conflicts: ["cohort"] },
      { date: "2026-09-21", conflicts: [] },
    ] }} />);
    expect(screen.getByText("Sep 7, 2026")).toBeInTheDocument();
    expect(screen.getByText("Sep 14, 2026")).toBeInTheDocument();
    expect(screen.getByText("Sep 21, 2026")).toBeInTheDocument();
    expect(screen.getAllByText("Available")).toHaveLength(2);
  });
  it("renders conflict categories in response order", () => {
    render(<RecurrencePreview preview={{ occurrenceCount: 1, canGenerate: false, occurrences: [{ date: "2026-09-07", conflicts: ["duplicate", "teacher"] }] }} />);
    expect(screen.getByText("Duplicate, Teacher conflict")).toBeInTheDocument();
  });
});

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ParticipationStatusBadge } from "./ParticipationStatusBadge";

describe("ParticipationStatusBadge", () => {
  it("renders 'Active' with green styling for active status", () => {
    render(<ParticipationStatusBadge status="active" />);
    const badge = screen.getByText("Active");
    expect(badge).toBeDefined();
    expect(badge.className).toContain("green");
  });

  it("renders 'Completed' with blue styling for completed status", () => {
    render(<ParticipationStatusBadge status="completed" />);
    const badge = screen.getByText("Completed");
    expect(badge).toBeDefined();
    expect(badge.className).toContain("blue");
  });

  it("renders 'Withdrawn' with gray styling for withdrawn status", () => {
    render(<ParticipationStatusBadge status="withdrawn" />);
    const badge = screen.getByText("Withdrawn");
    expect(badge).toBeDefined();
    expect(badge.className).toContain("gray");
  });

  it("renders text content (never color-only)", () => {
    render(<ParticipationStatusBadge status="active" />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("Active")).toBeDefined();
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "./SegmentedControl";

describe("SegmentedControl", () => {
  it("exposes the active segment and updates the selected value", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Assignment status"
        value="published"
        options={[
          { value: "published", label: "Current" },
          { value: "archived", label: "Archived" },
        ]}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("button", { name: "Current" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Archived" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Archived" }));
    expect(onChange).toHaveBeenCalledWith("archived");
  });
});

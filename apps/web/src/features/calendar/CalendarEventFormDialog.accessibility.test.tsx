import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarEventFormDialog } from "./CalendarEventFormDialog";

const gateState = vi.hoisted(() => ({ canWrite: true }));

vi.mock("./calendar-gate", () => ({
  useCalendarWriteGate: () => ({
    institutionId: "institution-test",
    canWrite: gateState.canWrite,
  }),
}));

function renderDialog(mode: "create" | "edit" = "create") {
  return render(
    <CalendarEventFormDialog
      open
      onClose={vi.fn()}
      onSubmit={vi.fn().mockResolvedValue(undefined)}
      mode={mode}
      initialDate="2026-10-29"
      institutionTimezone="Asia/Baghdad"
      isSubmitting={false}
    />,
  );
}

describe("CalendarEventFormDialog accessible form labels", () => {
  beforeEach(() => {
    gateState.canWrite = true;
  });

  it("provides programmatic names for all all-day fields", () => {
    renderDialog();

    const fields = [
      ["calendar-event-title", "Title"],
      ["calendar-event-type", "Event type"],
      ["calendar-temporal-mode", "Timing"],
      ["calendar-all-day-start-date", "Start date"],
      ["calendar-all-day-end-date", "End date"],
    ] as const;

    for (const [id, label] of fields) {
      const control = document.getElementById(id);
      expect(control).toBeInTheDocument();
      expect(control).toHaveAccessibleName(label);
      expect(screen.getByLabelText(label, { selector: `#${id}` })).toBe(control);
    }
  });

  it("keeps all timed fields programmatically labeled after switching modes", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.selectOptions(screen.getByLabelText("Timing"), "timed");

    const fields = [
      ["calendar-start-date", "Start date"],
      ["calendar-start-time", "Start time"],
      ["calendar-end-date", "End date"],
      ["calendar-end-time", "End time"],
    ] as const;

    for (const [id, label] of fields) {
      const control = document.getElementById(id);
      expect(control).toBeInTheDocument();
      expect(control).toHaveAccessibleName(label);
      expect(screen.getByLabelText(label, { selector: `#${id}` })).toBe(control);
    }
  });

  it("shows event fields as read-only and hides write actions without edit permission", () => {
    gateState.canWrite = false;
    renderDialog("edit");

    expect(screen.getByLabelText("Title")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(2);
  });
});

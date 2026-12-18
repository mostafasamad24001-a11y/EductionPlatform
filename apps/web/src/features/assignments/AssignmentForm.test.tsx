import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  createAssignmentRequestSchema,
  type AssignmentOfferingSummary,
} from "@education-template/shared";
import { ApiClientError } from "@/lib/api-client";
import { AssignmentForm } from "./AssignmentForm";

const offering: AssignmentOfferingSummary = {
  id: "55555555-5555-4555-8555-555555555555",
  subject: { id: "55555555-5555-4555-8555-555555555555", name: "Mathematics", code: "MATH" },
  cohort: { id: "55555555-5555-4555-8555-555555555555", name: "A" },
  term: { id: "55555555-5555-4555-8555-555555555555", name: "Term" },
  academicYear: { id: "55555555-5555-4555-8555-555555555555", name: "Year" },
};

function renderForm(onSubmit: (value: unknown) => Promise<void> = async () => {}) {
  return render(
    <AssignmentForm timezone="Asia/Baghdad" offerings={[offering]} onSubmit={onSubmit as never} />,
  );
}

describe("AssignmentForm", () => {
  it("labels every control with an accessible name", async () => {
    renderForm();
    expect(screen.getByLabelText("Title")).toBeInTheDocument();
    expect(screen.getByLabelText("Instructions")).toBeInTheDocument();
    expect(screen.getByLabelText("Offering")).toBeInTheDocument();
    expect(screen.getByLabelText("Opens date")).toBeInTheDocument();
    expect(screen.getByLabelText("Opens time")).toBeInTheDocument();
    expect(screen.getByLabelText("Due date")).toBeInTheDocument();
    expect(screen.getByLabelText("Due time")).toBeInTheDocument();
    expect(screen.getByLabelText("Closes date")).toBeInTheDocument();
    expect(screen.getByLabelText("Closes time")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save assignment" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save assignment" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it("blocks submission on an empty title with a field-level alert", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {});
    renderForm(onSubmit);
    await user.clear(screen.getByLabelText("Title"));
    await user.click(screen.getByRole("button", { name: "Save assignment" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Title is required.");
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits a payload that passes the shared create schema (parity)", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async (_value: unknown) => {});
    renderForm(onSubmit);
    await user.type(screen.getByLabelText("Title"), "Essay");
    await user.type(screen.getByLabelText("Instructions"), "Write it");
    await user.click(screen.getByRole("button", { name: "Save assignment" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const payload = onSubmit.mock.calls[0]?.[0] as unknown;
    expect(() => createAssignmentRequestSchema.parse(payload)).not.toThrow();
    expect(payload).toMatchObject({
      subjectOfferingId: offering.id,
      title: "Essay",
      instructions: "Write it",
      opensAt: null,
      dueAt: null,
      closesAt: null,
    });
  });

  it("maps server VALIDATION_ERROR details onto matching fields", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw new ApiClientError(400, {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: [{ path: "title", message: "Title already exists." }],
      });
    });
    renderForm(onSubmit);
    await user.type(screen.getByLabelText("Title"), "Essay");
    await user.click(screen.getByRole("button", { name: "Save assignment" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This value is already in use.");
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a form-level alert for non-validation server failures", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw new ApiClientError(403, { code: "FORBIDDEN", message: "forbidden" });
    });
    renderForm(onSubmit);
    await user.type(screen.getByLabelText("Title"), "Essay");
    await user.click(screen.getByRole("button", { name: "Save assignment" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You do not have permission to perform this action.");
  });

  it("ignores repeated clicks while a submission is pending (double-submit guard)", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onSubmit = vi.fn(async () => {
      await gate;
    });
    renderForm(onSubmit);
    await user.type(screen.getByLabelText("Title"), "Essay");
    const button = screen.getByRole("button", { name: "Save assignment" });
    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    await user.click(button);
    await user.click(button);
    release();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button).toBeEnabled());
  });

  it("arms the beforeunload guard while dirty and disarms after reset-free clean state", async () => {
    const user = userEvent.setup();
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    renderForm();
    expect(add).not.toHaveBeenCalledWith("beforeunload", expect.any(Function));
    await user.type(screen.getByLabelText("Title"), "dirty");
    expect(add).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    await user.clear(screen.getByLabelText("Title"));
    // back to defaults -> pristine -> guard removed
    await waitFor(() =>
      expect(remove).toHaveBeenCalledWith("beforeunload", expect.any(Function)),
    );
  });
});

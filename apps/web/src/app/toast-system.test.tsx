import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToastProvider, useToast } from "./toast-system";

function ToastTrigger(): React.JSX.Element {
  const { showToast } = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        showToast({
          tone: "success",
          message: "Changes saved.",
          dedupeKey: "saved",
        });
        showToast({
          tone: "success",
          message: "Changes saved.",
          dedupeKey: "saved",
        });
      }}
    >
      Save
    </button>
  );
}

describe("ToastProvider", () => {
  it("announces confirmed feedback, deduplicates repeats, and supports dismissal", () => {
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getAllByTestId("toast")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Changes saved.");

    fireEvent.click(screen.getByRole("button", { name: /dismiss notification/i }));
    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("uses an assertive alert role for urgent errors without exposing color as the only signal", () => {
    function ErrorTrigger(): React.JSX.Element {
      const { showToast } = useToast();
      return (
        <button
          type="button"
          onClick={() =>
            showToast({ tone: "error", message: "Could not load the report." })
          }
        >
          Show error
        </button>
      );
    }

    render(
      <ToastProvider>
        <ErrorTrigger />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show error" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load the report.",
    );
  });
});

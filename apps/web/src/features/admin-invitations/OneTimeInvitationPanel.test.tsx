import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OneTimeInvitationPanel } from "./OneTimeInvitationPanel";

describe("OneTimeInvitationPanel", () => {
  const defaultProps = {
    token: "test-token-abc",
    onDismiss: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders activation link with correct format", () => {
    render(<OneTimeInvitationPanel {...defaultProps} />);

    const input = screen.getByLabelText("Activation Link");
    expect(input).toHaveValue(
      `${window.location.origin}/activate#token=test-token-abc`,
    );
  });

  it("shows warning that link is shown only once", () => {
    render(<OneTimeInvitationPanel {...defaultProps} />);
    expect(
      screen.getByText("This link is shown only once. Copy it now."),
    ).toBeTruthy();
  });

  it("calls onDismiss when Dismiss button clicked", () => {
    const onDismiss = vi.fn();
    render(<OneTimeInvitationPanel {...defaultProps} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByText("Dismiss"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("copies link to clipboard on Copy button click", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<OneTimeInvitationPanel {...defaultProps} />);
    fireEvent.click(screen.getByText("Copy Link"));

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/activate#token=test-token-abc`,
    );
  });

  it("shows Copied feedback after successful copy", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    render(<OneTimeInvitationPanel {...defaultProps} />);
    fireEvent.click(screen.getByText("Copy Link"));

    expect(await screen.findByText("Copied!")).toBeTruthy();
  });

  it("does not persist token to localStorage", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    render(<OneTimeInvitationPanel {...defaultProps} />);

    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });
});

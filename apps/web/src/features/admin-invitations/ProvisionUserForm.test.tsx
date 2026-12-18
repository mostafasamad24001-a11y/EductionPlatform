import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProvisionUserForm } from "./ProvisionUserForm";

describe("ProvisionUserForm", () => {
  const defaultProps = {
    onSubmit: vi.fn(),
    isPending: false,
    error: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders email, display name, and role fields", () => {
    render(<ProvisionUserForm {...defaultProps} />);
    expect(screen.getByLabelText(/email address/i)).toBeTruthy();
    expect(screen.getByLabelText(/display name/i)).toBeTruthy();
    expect(screen.getByText("Student")).toBeTruthy();
    expect(screen.getByText("Teacher")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
  });

  it("validates email is required", () => {
    render(<ProvisionUserForm {...defaultProps} />);
    fireEvent.click(screen.getByText("Invite User"));
    expect(screen.getByText("Email is required.")).toBeTruthy();
    expect(defaultProps.onSubmit).not.toHaveBeenCalled();
  });

  it("validates email format", () => {
    render(<ProvisionUserForm {...defaultProps} />);
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(screen.getByText("Invite User"));
    expect(
      screen.getByText("Please enter a valid email address."),
    ).toBeTruthy();
    expect(defaultProps.onSubmit).not.toHaveBeenCalled();
  });

  it("validates at least one role is selected", () => {
    render(<ProvisionUserForm {...defaultProps} />);
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "test@example.com" },
    });
    fireEvent.click(screen.getByText("Invite User"));
    expect(screen.getByText("Select at least one role.")).toBeTruthy();
    expect(defaultProps.onSubmit).not.toHaveBeenCalled();
  });

  it("submits with selected roles", () => {
    const onSubmit = vi.fn();
    render(<ProvisionUserForm {...defaultProps} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "user@test.com" },
    });
    fireEvent.click(screen.getByText("Student"));
    fireEvent.click(screen.getByText("Teacher"));
    fireEvent.click(screen.getByText("Invite User"));

    expect(onSubmit).toHaveBeenCalledWith({
      email: "user@test.com",
      displayName: undefined,
      roleKeys: ["student", "teacher"],
    });
  });

  it("submits with display name when provided", () => {
    const onSubmit = vi.fn();
    render(<ProvisionUserForm {...defaultProps} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "user@test.com" },
    });
    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Test User" },
    });
    fireEvent.click(screen.getByText("Student"));
    fireEvent.click(screen.getByText("Invite User"));

    expect(onSubmit).toHaveBeenCalledWith({
      email: "user@test.com",
      displayName: "Test User",
      roleKeys: ["student"],
    });
  });

  it("disables form while pending", () => {
    render(<ProvisionUserForm {...defaultProps} isPending={true} />);
    expect(screen.getByLabelText(/email address/i)).toBeDisabled();
    expect(screen.getByText("Creating Invitation…")).toBeTruthy();
  });

  it("displays backend error", () => {
    render(
      <ProvisionUserForm
        {...defaultProps}
        error="invitations.errors.memberExists.message"
      />,
    );
    expect(
      screen.getByText("This user already belongs to the selected institution."),
    ).toBeTruthy();
  });
});

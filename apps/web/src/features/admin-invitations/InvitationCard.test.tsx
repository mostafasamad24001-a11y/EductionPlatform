import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { InvitationCard } from "./InvitationCard";
import type { InvitationListItem } from "@education-template/shared";

function createInvitation(
  overrides: Partial<InvitationListItem> = {},
): InvitationListItem {
  return {
    id: "inv-1",
    membershipId: "mem-1",
    user: {
      id: "u1",
      email: "test@example.com",
      displayName: "Test User",
    },
    status: "pending",
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    consumedAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("InvitationCard", () => {
  const defaultProps = {
    onRevoke: vi.fn(),
    onReissue: vi.fn(),
    isRevoking: false,
    isReissuing: false,
    canManageActions: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders email and display name", () => {
    render(
      <InvitationCard
        invitation={createInvitation()}
        {...defaultProps}
      />,
    );
    expect(screen.getByText("test@example.com")).toBeTruthy();
    expect(screen.getByText("Test User")).toBeTruthy();
  });

  it("shows Pending status for pending invitation", () => {
    render(
      <InvitationCard
        invitation={createInvitation({ status: "pending" })}
        {...defaultProps}
      />,
    );
    expect(screen.getByText("Pending")).toBeTruthy();
  });

  it("shows Activated status for consumed invitation", () => {
    render(
      <InvitationCard
        invitation={createInvitation({ status: "consumed" })}
        {...defaultProps}
      />,
    );
    expect(screen.getByText("Activated")).toBeTruthy();
  });

  it("shows Revoked status for revoked invitation", () => {
    render(
      <InvitationCard
        invitation={createInvitation({ status: "revoked" })}
        {...defaultProps}
      />,
    );
    expect(screen.getByText("Revoked")).toBeTruthy();
  });

  it("shows Expired status for past-due pending invitation", () => {
    render(
      <InvitationCard
        invitation={createInvitation({
          status: "pending",
          expiresAt: new Date(Date.now() - 1000).toISOString(),
        })}
        {...defaultProps}
      />,
    );
    expect(screen.getByText("Expired")).toBeTruthy();
  });

  it("shows Revoke button for pending invitation", () => {
    render(
      <InvitationCard
        invitation={createInvitation({ status: "pending" })}
        {...defaultProps}
      />,
    );
    expect(screen.getByText("Revoke")).toBeTruthy();
  });

  it("shows confirmation before revoke", () => {
    render(
      <InvitationCard
        invitation={createInvitation({ status: "pending" })}
        {...defaultProps}
      />,
    );
    fireEvent.click(screen.getByText("Revoke"));
    expect(
      screen.getByText(
        "Revoke this invitation? The current invitation link will stop working.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Confirm Revoke")).toBeTruthy();
    expect(screen.getByText("Cancel")).toBeTruthy();
  });

  it("calls onRevoke after confirmation", () => {
    const onRevoke = vi.fn();
    render(
      <InvitationCard
        invitation={createInvitation({ status: "pending" })}
        {...defaultProps}
        onRevoke={onRevoke}
      />,
    );
    fireEvent.click(screen.getByText("Revoke"));
    fireEvent.click(screen.getByText("Confirm Revoke"));
    expect(onRevoke).toHaveBeenCalledWith("inv-1");
  });

  it("shows confirmation before reissue", () => {
    render(
      <InvitationCard
        invitation={createInvitation({ status: "pending" })}
        {...defaultProps}
      />,
    );
    fireEvent.click(screen.getByText("Reissue"));
    expect(
      screen.getByText(
        "Reissue invitation? Any existing pending link will become invalid.",
      ),
    ).toBeTruthy();
  });

  it("calls onReissue after confirmation", () => {
    const onReissue = vi.fn();
    render(
      <InvitationCard
        invitation={createInvitation({ status: "pending" })}
        {...defaultProps}
        onReissue={onReissue}
      />,
    );
    fireEvent.click(screen.getByText("Reissue"));
    fireEvent.click(screen.getByText("Confirm Reissue"));
    expect(onReissue).toHaveBeenCalledWith("inv-1");
  });
});

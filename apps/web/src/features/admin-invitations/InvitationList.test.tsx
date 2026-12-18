import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { InvitationList } from "./InvitationList";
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

describe("InvitationList", () => {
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

  it("shows empty state when no invitations", () => {
    render(<InvitationList invitations={[]} {...defaultProps} />);
    expect(screen.getByText(/no invitations yet/i)).toBeTruthy();
  });

  it("renders invitation cards", () => {
    const invitations = [
      createInvitation({ id: "inv-1", user: { id: "u1", email: "a@test.com", displayName: null } }),
      createInvitation({ id: "inv-2", user: { id: "u2", email: "b@test.com", displayName: null } }),
    ];
    render(<InvitationList invitations={invitations} {...defaultProps} />);
    expect(screen.getByText("a@test.com")).toBeTruthy();
    expect(screen.getByText("b@test.com")).toBeTruthy();
  });

  it("does not render raw token", () => {
    const invitations = [createInvitation()];
    render(<InvitationList invitations={invitations} {...defaultProps} />);
    expect(screen.queryByText(/token/)).toBeNull();
  });
});

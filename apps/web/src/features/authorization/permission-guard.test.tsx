import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PermissionGuard } from "./permission-guard";

const mockUseAuthorization = vi.hoisted(() => vi.fn());

vi.mock("./use-authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
}));

describe("PermissionGuard", () => {
  it("renders children when single permission is present", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => true),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard permission="users.manage">
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.getByText("protected")).toBeTruthy();
  });

  it("renders fallback when single permission is absent", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => false),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => false),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard permission="users.manage" fallback={<span>denied</span>}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("denied")).toBeTruthy();
  });

  it("renders nothing (null) when denied and no fallback", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => false),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => false),
      isLoading: false,
      isError: false,
    });
    const { container } = render(
      <PermissionGuard permission="users.manage">
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(container.innerHTML).toBe("");
  });

  it("renders children when allOf permissions are present", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => true),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard allOf={["users.manage", "memberships.manage"]}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.getByText("protected")).toBeTruthy();
  });

  it("renders fallback when allOf has one missing", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard
        allOf={["users.manage", "memberships.manage"]}
        fallback={<span>denied</span>}
      >
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("denied")).toBeTruthy();
  });

  it("renders fallback for empty allOf (canAll([]) === false)", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard allOf={[]} fallback={<span>denied</span>}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("denied")).toBeTruthy();
  });

  it("renders children when anyOf has one matching", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => false),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard anyOf={["users.manage", "memberships.manage"]}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.getByText("protected")).toBeTruthy();
  });

  it("renders fallback when anyOf has none matching", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => false),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => false),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard
        anyOf={["users.manage", "memberships.manage"]}
        fallback={<span>denied</span>}
      >
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("denied")).toBeTruthy();
  });

  it("renders fallback for empty anyOf (canAny([]) === false)", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => true),
      canAny: vi.fn(() => false),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard anyOf={[]} fallback={<span>denied</span>}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("denied")).toBeTruthy();
  });

  it("fail-closed during loading (renders fallback)", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => false),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => false),
      isLoading: true,
      isError: false,
    });
    render(
      <PermissionGuard permission="users.manage" fallback={<span>loading</span>}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("loading")).toBeTruthy();
  });

  it("fail-closed on error (renders fallback)", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => false),
      canAll: vi.fn(() => false),
      canAny: vi.fn(() => false),
      isLoading: false,
      isError: true,
    });
    render(
      <PermissionGuard permission="users.manage" fallback={<span>error</span>}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("error")).toBeTruthy();
  });

  it("fail-closed when no authorization rule provided", () => {
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => true),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
    });
    render(
      <PermissionGuard fallback={<span>denied</span>}>
        <span>protected</span>
      </PermissionGuard>,
    );
    expect(screen.queryByText("protected")).toBeNull();
    expect(screen.getByText("denied")).toBeTruthy();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { invitationService } from "./invitation.service.js";
import { invitationRepository } from "./invitation.repository.js";
import type { AuthorizationContext } from "../../authorization/authorization-context.js";
import {
  SelfProvisioningDeniedError,
  SystemRoleAssignmentForbiddenError,
  MembershipAlreadyExistsError,
  InvitationInvalidError,
  InvitationExpiredError,
  InvitationAlreadyConsumedError,
  InvitationEmailMismatchError,
  AccountAlreadyLinkedError,
  AccountLinkConflictError,
  AccountSuspendedError,
} from "../../lib/errors/app-errors.js";
import type { PermissionKey } from "@education-template/shared";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

const auditActor = createTestActor({ institutionId: "inst-001", actorMembershipId: "actor-membership-001" });

/**
 * Unit tests for invitation service.
 *
 * Uses mocked repository to test business logic without database.
 * Covers provisioning, revocation, reissue, and activation flows.
 */

vi.mock("../../lib/db/database.js", () => {
  const makeExecutor = () => ({
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
      }),
    }),
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    orderBy: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
  });
  const executor = makeExecutor();
  return {
    getDb: vi.fn(() => ({
      ...executor,
      transaction: vi.fn(async (cb) => cb(makeExecutor())),
    })),
    closeDb: vi.fn(async () => undefined),
  };
});

vi.mock("./invitation.repository.js", () => ({
  invitationRepository: {
    verifySystemAdminRole: vi.fn(),
    findUserByEmail: vi.fn(),
    createUser: vi.fn(),
    findMembership: vi.fn(),
    createMembership: vi.fn(),
    findSystemRolesByKeys: vi.fn(),
    assignRoles: vi.fn(),
    create: vi.fn(),
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    revoke: vi.fn(),
    revokePendingForMembership: vi.fn(),
    findByTokenHash: vi.fn(),
    consume: vi.fn(),
    activateMembership: vi.fn(),
    linkAuthUser: vi.fn(),
    findUserByAuthUserId: vi.fn(),
  },
}));

const mockRepository = vi.mocked(invitationRepository);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("invitationService.provisionUser", () => {
  const actor = {
    applicationUserId: "actor-user-001",
    membershipId: "actor-membership-001",
    institutionId: "inst-001",
  };
  const authorization: AuthorizationContext = {
    roles: ["admin"],
    permissions: new Set<PermissionKey>(["users.manage", "memberships.manage"]),
  };

  it("throws SystemRoleAssignmentForbiddenError when actor is not system admin", async () => {
    mockRepository.verifySystemAdminRole.mockResolvedValue(false);

    await expect(
      invitationService.provisionUser(
        { email: "new@example.com", roleKeys: ["student"] },
        actor,
        authorization,
        auditActor,
      ),
    ).rejects.toThrow(SystemRoleAssignmentForbiddenError);
  });

  it("throws SystemRoleAssignmentForbiddenError when actor lacks users.manage", async () => {
    mockRepository.verifySystemAdminRole.mockResolvedValue(true);

    const authNoUsers = {
      roles: ["admin"],
      permissions: new Set<PermissionKey>(["memberships.manage"]),
    };

    await expect(
      invitationService.provisionUser(
        { email: "new@example.com", roleKeys: ["student"] },
        actor,
        authNoUsers as never,
        auditActor,
      ),
    ).rejects.toThrow(SystemRoleAssignmentForbiddenError);
  });

  it("throws SystemRoleAssignmentForbiddenError when actor lacks memberships.manage", async () => {
    mockRepository.verifySystemAdminRole.mockResolvedValue(true);

    const authNoMemberships = {
      roles: ["admin"],
      permissions: new Set<PermissionKey>(["users.manage"]),
    };

    await expect(
      invitationService.provisionUser(
        { email: "new@example.com", roleKeys: ["student"] },
        actor,
        authNoMemberships as never,
        auditActor,
      ),
    ).rejects.toThrow(SystemRoleAssignmentForbiddenError);
  });

  it("throws SelfProvisioningDeniedError when provisioning self", async () => {
    mockRepository.verifySystemAdminRole.mockResolvedValue(true);
    mockRepository.findUserByEmail.mockResolvedValue({
      id: "actor-user-001", // same as actor
      email: "actor@example.com",
      authUserId: null,
      status: "invited",
    });

    await expect(
      invitationService.provisionUser(
        { email: "actor@example.com", roleKeys: ["student"] },
        actor,
        authorization,
        auditActor,
      ),
    ).rejects.toThrow(SelfProvisioningDeniedError);
  });

  it("throws MembershipAlreadyExistsError for duplicate membership", async () => {
    mockRepository.verifySystemAdminRole.mockResolvedValue(true);
    mockRepository.findUserByEmail.mockResolvedValue({
      id: "existing-user-001",
      email: "existing@example.com",
      authUserId: null,
      status: "invited",
    });
    mockRepository.findMembership.mockResolvedValue({
      id: "existing-membership",
      status: "invited",
    });

    await expect(
      invitationService.provisionUser(
        { email: "existing@example.com", roleKeys: ["student"] },
        actor,
        authorization,
        auditActor,
      ),
    ).rejects.toThrow(MembershipAlreadyExistsError);
  });

  it("creates user + membership + invitation for valid request", async () => {
    mockRepository.verifySystemAdminRole.mockResolvedValue(true);
    mockRepository.findUserByEmail.mockResolvedValue(null);
    mockRepository.createUser.mockResolvedValue("new-user-001");
    mockRepository.findMembership.mockResolvedValue(null);
    mockRepository.findSystemRolesByKeys.mockResolvedValue([
      { id: "role-student", key: "student" },
    ]);
    mockRepository.createMembership.mockResolvedValue("new-membership-001");
    mockRepository.create.mockResolvedValue({ id: "invitation-001" });

    const result = await invitationService.provisionUser(
      { email: "new@example.com", roleKeys: ["student"] },
      actor,
      authorization,
      auditActor,
    );

    expect(result.user.id).toBe("new-user-001");
    expect(result.user.email).toBe("new@example.com");
    expect(result.membership.id).toBe("new-membership-001");
    expect(result.membership.status).toBe("invited");
    expect(result.invitation.id).toBe("invitation-001");
    expect(result.invitation.token).toBeDefined();
    expect(typeof result.invitation.token).toBe("string");

    // Verify the flow
    expect(mockRepository.createUser).toHaveBeenCalledWith(
      "new@example.com",
      undefined,
      expect.anything(),
    );
    expect(mockRepository.createMembership).toHaveBeenCalledWith(
      "new-user-001",
      "inst-001",
      expect.anything(),
    );
    expect(mockRepository.assignRoles).toHaveBeenCalledWith(
      "new-membership-001",
      ["role-student"],
      expect.anything(),
    );
    expect(mockRepository.create).toHaveBeenCalled();
  });
});

describe("invitationService.revokeInvitation", () => {
  it("throws InvitationInvalidError for nonexistent invitation", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      invitationService.revokeInvitation("inv-001", "inst-001", auditActor),
    ).rejects.toThrow(InvitationInvalidError);
  });

  it("throws InvitationAlreadyConsumedError for consumed invitation", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "consumed",
      expiresAt: new Date(),
      consumedAt: new Date(),
      consumedByAuthUserId: "auth-001",
      createdByMembershipId: "creator-001",
      createdAt: new Date(),
      updatedAt: new Date(),
      user: { id: "u-001", email: "e@e.com", displayName: null, authUserId: "a-001", status: "active" },
      membership: { id: "m-001", institutionId: "inst-001", status: "active" },
    });

    await expect(
      invitationService.revokeInvitation("inv-001", "inst-001", auditActor),
    ).rejects.toThrow(InvitationAlreadyConsumedError);
  });

  it("revokes a pending invitation", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      createdByMembershipId: "creator-001",
      createdAt: new Date(),
      updatedAt: new Date(),
      user: { id: "u-001", email: "e@e.com", displayName: null, authUserId: null, status: "invited" },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });
    mockRepository.revoke.mockResolvedValue(true);

    await invitationService.revokeInvitation("inv-001", "inst-001", auditActor);

    expect(mockRepository.revoke).toHaveBeenCalledWith("inv-001", expect.anything());
  });
});

describe("invitationService.activateAccount", () => {
  it("throws InvitationInvalidError for invalid token", async () => {
    mockRepository.findByTokenHash.mockResolvedValue(null);

    await expect(
      invitationService.activateAccount("invalid-token", "auth-001", "user@example.com"),
    ).rejects.toThrow(InvitationInvalidError);
  });

  it("throws InvitationExpiredError for expired invitation", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() - 86400000), // expired
      consumedAt: null,
      consumedByAuthUserId: null,
      user: { id: "u-001", email: "user@example.com", authUserId: null, status: "invited" },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });

    await expect(
      invitationService.activateAccount("token", "auth-001", "user@example.com"),
    ).rejects.toThrow(InvitationExpiredError);
  });

  it("throws InvitationEmailMismatchError for email mismatch on first-link", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: { id: "u-001", email: "correct@example.com", authUserId: null, status: "invited" },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });

    await expect(
      invitationService.activateAccount("token", "auth-001", "wrong@example.com"),
    ).rejects.toThrow(InvitationEmailMismatchError);
  });

  it("throws AccountAlreadyLinkedError when Supabase identity linked elsewhere", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: { id: "u-001", email: "user@example.com", authUserId: null, status: "invited" },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });
    mockRepository.findUserByAuthUserId.mockResolvedValue({
      id: "different-user",
      email: "user@example.com",
      status: "active",
    });

    await expect(
      invitationService.activateAccount("token", "auth-001", "user@example.com"),
    ).rejects.toThrow(AccountAlreadyLinkedError);
  });

  it("throws AccountSuspendedError for suspended account", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: { id: "u-001", email: "user@example.com", authUserId: "auth-001", status: "suspended" },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });

    await expect(
      invitationService.activateAccount("token", "auth-001", "user@example.com"),
    ).rejects.toThrow(AccountSuspendedError);
  });

  it("succeeds for already-linked user (CASE B)", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: { id: "u-001", email: "user@example.com", authUserId: "auth-001", status: "active" },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });
    mockRepository.activateMembership.mockResolvedValue(true);
    mockRepository.consume.mockResolvedValue(true);

    const result = await invitationService.activateAccount(
      "token",
      "auth-001", // same auth_user_id
      "user@example.com",
    );

    expect(result.user.id).toBe("u-001");
    expect(result.membership.id).toBe("mem-001");
    expect(result.membership.status).toBe("active");
    // Should NOT call linkAuthUser (already linked)
    expect(mockRepository.linkAuthUser).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // AUDIT #2: Email MUST NOT redirect activation to different user
  // -----------------------------------------------------------------------

  it("AUDIT #2: invitation determines target, not email — changing JWT email does NOT redirect activation", async () => {
    // Setup: user "u-target" has invitation for membership "mem-target"
    // Attacker tries to activate with different JWT email
    // The invitation chain determines the target, not the email
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-target",
      membershipId: "mem-target",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: {
        id: "u-target",
        email: "target@example.com", // invitation owner's email
        authUserId: null,
        status: "invited",
      },
      membership: { id: "mem-target", institutionId: "inst-001", status: "invited" },
    });
    mockRepository.findUserByAuthUserId.mockResolvedValue(null);
    mockRepository.linkAuthUser.mockResolvedValue(true);
    mockRepository.activateMembership.mockResolvedValue(true);
    mockRepository.consume.mockResolvedValue(true);

    // Attempt activation with DIFFERENT email than invitation owner
    // This must fail with InvitationEmailMismatchError, NOT redirect to another user
    await expect(
      invitationService.activateAccount(
        "token",
        "auth-attacker",
        "attacker@example.com", // different email than target@example.com
      ),
    ).rejects.toThrow(InvitationEmailMismatchError);

    // Verify: the invitation chain was followed (findByTokenHash called), not an email lookup
    expect(mockRepository.findByTokenHash).toHaveBeenCalled();
    // Verify: no email-based user lookup was used to find the target
    expect(mockRepository.findUserByEmail).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // AUDIT #3: Self-provisioning uses ID comparison, not email
  // -----------------------------------------------------------------------

  it("AUDIT #3: self-provisioning check uses application user ID, not email string", async () => {
    // Actor has applicationUserId "actor-id-001"
    // Target user has DIFFERENT email but SAME applicationUserId
    // This should be denied because IDs match, not because emails match
    mockRepository.verifySystemAdminRole.mockResolvedValue(true);
    mockRepository.findUserByEmail.mockResolvedValue({
      id: "actor-id-001", // same ID as actor
      email: "different-email@example.com", // different email than actor
      authUserId: null,
      status: "invited",
    });

    await expect(
      invitationService.provisionUser(
        { email: "different-email@example.com", roleKeys: ["student"] },
        { applicationUserId: "actor-id-001", membershipId: "m-001", institutionId: "inst-001" },
        { roles: ["admin"], permissions: new Set(["users.manage", "memberships.manage"]) },
        auditActor,
      ),
    ).rejects.toThrow(SelfProvisioningDeniedError);
  });

  // -----------------------------------------------------------------------
  // AUDIT #7: AccountLinkConflictError when auth ID linked to different user
  // -----------------------------------------------------------------------

  it("AUDIT #7: throws AccountLinkConflictError when target user has different auth_user_id", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-001",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: {
        id: "u-001",
        email: "user@example.com",
        authUserId: "auth-existing-different", // already linked to different auth
        status: "invited",
      },
      membership: { id: "m-001", institutionId: "inst-001", status: "invited" },
    });

    // CASE C: current auth_user_id !== incoming supabaseAuthUserId
    await expect(
      invitationService.activateAccount(
        "token",
        "auth-new-user", // different from auth-existing-different
        "user@example.com",
      ),
    ).rejects.toThrow(AccountLinkConflictError);
  });

  // -----------------------------------------------------------------------
  // AUDIT #6: Membership activation targets exactly membership_id, not user_id
  // -----------------------------------------------------------------------

  it("AUDIT #6: activateMembership called with exact membership ID from invitation", async () => {
    mockRepository.findByTokenHash.mockResolvedValue({
      id: "inv-001",
      membershipId: "mem-specific-target",
      tokenHash: "hash",
      status: "pending",
      expiresAt: new Date(Date.now() + 86400000),
      consumedAt: null,
      consumedByAuthUserId: null,
      user: { id: "u-001", email: "user@example.com", authUserId: null, status: "invited" },
      membership: { id: "mem-specific-target", institutionId: "inst-001", status: "invited" },
    });
    mockRepository.findUserByAuthUserId.mockResolvedValue(null);
    mockRepository.linkAuthUser.mockResolvedValue(true);
    mockRepository.activateMembership.mockResolvedValue(true);
    mockRepository.consume.mockResolvedValue(true);

    await invitationService.activateAccount("token", "auth-001", "user@example.com");

    // CRITICAL: activateMembership must be called with membership ID, NOT user ID
    expect(mockRepository.activateMembership).toHaveBeenCalledWith("mem-specific-target");
    // Must NOT be called with user ID
    expect(mockRepository.activateMembership).not.toHaveBeenCalledWith("u-001");
  });
});

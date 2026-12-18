import { z } from "zod";

/**
 * Invitation status as returned by API responses.
 * Mirrors the database CHECK constraint.
 */
export const invitationStatusSchema = z.enum(["pending", "consumed", "revoked"]);

/** Path parameter for invitation management routes. */
export const invitationIdParamSchema = z.object({
  invitationId: z.string().guid("Invalid invitation ID"),
});

/**
 * Account status values relevant to invitation activation.
 */
export const accountStatusSchema = z.enum(["invited", "active", "suspended", "deactivated"]);

/**
 * Membership status values relevant to invitation activation.
 */
export const invitationMembershipStatusSchema = z.enum(["invited", "active", "suspended", "archived"]);

// ---------------------------------------------------------------------------
// Provisioning — POST /api/v1/invitations
// ---------------------------------------------------------------------------

/**
 * Request body for creating a new invitation (provisioning a user).
 *
 * email: target user's email address
 * displayName: optional display name for new users
 * roleKeys: array of role keys to assign (at least one required)
 */
export const createInvitationRequestSchema = z.object({
  email: z.string().email("Invalid email address"),
  displayName: z.string().min(1).max(255).optional(),
  roleKeys: z.array(z.string().min(1).max(100)).min(1, "At least one role is required"),
});

export type CreateInvitationRequest = z.infer<typeof createInvitationRequestSchema>;

/**
 * Safe user metadata in invitation response.
 */
export const invitationUserSchema = z.object({
  id: z.string().guid(),
  email: z.string(),
  displayName: z.string().nullable(),
  status: accountStatusSchema,
});

/**
 * Membership metadata in invitation response.
 */
export const invitationMembershipSchema = z.object({
  id: z.string().guid(),
  status: invitationMembershipStatusSchema,
});

/**
 * Invitation metadata in creation response (includes raw token ONCE).
 */
export const invitationCreatedSchema = z.object({
  id: z.string().guid(),
  expiresAt: z.string().datetime(),
  /** Raw token — returned exactly once at creation. Never returned again. */
  token: z.string(),
});

/**
 * Full response for POST /api/v1/invitations.
 */
export const createInvitationResponseSchema = z.object({
  user: invitationUserSchema,
  membership: invitationMembershipSchema,
  invitation: invitationCreatedSchema,
});

export type CreateInvitationResponse = z.infer<typeof createInvitationResponseSchema>;

// ---------------------------------------------------------------------------
// Invitation List — GET /api/v1/invitations
// ---------------------------------------------------------------------------

/**
 * A single invitation in the list response.
 * Never includes raw token or token_hash.
 */
export const invitationListItemSchema = z.object({
  id: z.string().guid(),
  membershipId: z.string().guid(),
  user: z.object({
    id: z.string().guid(),
    email: z.string(),
    displayName: z.string().nullable(),
  }),
  status: invitationStatusSchema,
  expiresAt: z.string().datetime(),
  consumedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

/**
 * Full response for GET /api/v1/invitations.
 */
export const invitationListResponseSchema = z.object({
  invitations: z.array(invitationListItemSchema),
});

export type InvitationListItem = z.infer<typeof invitationListItemSchema>;
export type InvitationListResponse = z.infer<typeof invitationListResponseSchema>;

// ---------------------------------------------------------------------------
// Account Activation — POST /api/v1/account/activate
// ---------------------------------------------------------------------------

/**
 * Request body for account activation.
 * token: the raw invitation capability token from the URL fragment.
 */
export const activateAccountRequestSchema = z.object({
  token: z.string().min(1, "Token is required"),
});

export type ActivateAccountRequest = z.infer<typeof activateAccountRequestSchema>;

/**
 * Safe user metadata in activation response.
 */
export const activationUserSchema = z.object({
  id: z.string().guid(),
  email: z.string(),
  status: accountStatusSchema,
});

/**
 * Membership activated in the response.
 */
export const activationMembershipSchema = z.object({
  id: z.string().guid(),
  status: invitationMembershipStatusSchema,
});

/**
 * Full response for POST /api/v1/account/activate.
 */
export const activateAccountResponseSchema = z.object({
  user: activationUserSchema,
  membership: activationMembershipSchema,
});

export type ActivateAccountResponse = z.infer<typeof activateAccountResponseSchema>;

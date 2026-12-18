import { pgTable, uuid, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institution_memberships } from "./institution-memberships.js";

/**
 * Invitations — capability-token-based membership activation.
 *
 * Each invitation targets exactly ONE membership via membership_id.
 * From membership, the target application_user and institution are determined.
 *
 * Token security:
 * - Raw token is generated server-side using crypto.randomBytes(32) + base64url
 * - Only SHA-256(rawToken) is stored in token_hash
 * - Raw token is returned once at creation/reissue, never persisted
 *
 * Status lifecycle with real PostgreSQL CHECK constraint:
 * - pending: invitation is active and awaiting acceptance
 * - consumed: invitation has been used to activate the membership
 * - revoked: invitation was revoked by an admin before acceptance
 *
 * One-pending-per-membership invariant:
 * Enforced by a partial unique index on (membership_id) WHERE status = 'pending'.
 *
 * ON DELETE behavior:
 * - membership_id RESTRICT: cannot delete a membership that has invitation history
 * - created_by_membership_id RESTRICT: cannot delete the inviter's membership
 *
 * consumed_by_auth_user_id:
 * Audit UUID recording which Supabase auth user consumed the invitation.
 * No FK to auth.users — avoids reintroducing external-FK fragility.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    membership_id: uuid("membership_id")
      .notNull()
      .references(() => institution_memberships.id, { onDelete: "restrict" }),
    token_hash: text("token_hash").notNull(),
    status: text("status", { enum: ["pending", "consumed", "revoked"] })
      .notNull()
      .default("pending"),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumed_at: timestamp("consumed_at", { withTimezone: true }),
    consumed_by_auth_user_id: uuid("consumed_by_auth_user_id"),
    created_by_membership_id: uuid("created_by_membership_id")
      .notNull()
      .references(() => institution_memberships.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    // Real PostgreSQL CHECK constraint for status
    {
      invitationsStatusCk: sql`CHECK (${table.status} IN ('pending', 'consumed', 'revoked'))`,
    },
    // Fast lookup by token hash during activation
    {
      invitationsTokenHashIdx: uniqueIndex("invitations_token_hash_idx").on(
        table.token_hash,
      ),
    },
    // One pending invitation per membership — critical concurrency invariant
    {
      invitationsPendingPerMembershipIdx: sql`CREATE UNIQUE INDEX "invitations_pending_per_membership_idx" ON "invitations" ("membership_id") WHERE "status" = 'pending'`,
    },
  ],
);

/**
 * Alias for publicly exported type inference.
 */
export type Invitation = typeof invitations.$inferSelect;

/**
 * Alias for insert-type inference.
 */
export type NewInvitation = typeof invitations.$inferInsert;

import type { AuditLogAction, AuditLogResourceType } from "@education-template/shared";

/**
 * Actor context derived from the authenticated request.
 * Passed into service methods — never the raw Fastify request.
 */
export interface ActorContext {
  readonly institutionId: string;
  readonly actorMembershipId: string;
  readonly actorDisplayName: string | null;
  readonly actorRoles: readonly string[];
}

/**
 * Platform-administrator actor context (institution lifecycle actions).
 * institutionId here is the TARGET institution of the lifecycle operation.
 */
export interface PlatformActorContext {
  readonly institutionId: string;
  readonly platformAdministratorId: string;
  readonly actorDisplayName: string | null;
  readonly actorRoles: readonly string[];
}

/** Either a tenant actor or a platform administrator actor. */
export type AuditActor = ActorContext | PlatformActorContext;

/** Type guard distinguishing platform actors from tenant actors. */
export function isPlatformActor(
  actor: AuditActor,
): actor is PlatformActorContext {
  return "platformAdministratorId" in actor;
}

/**
 * Input contract for appending an audit event.
 * All fields map 1:1 to audit_logs columns.
 */
export interface AuditEventInput {
  readonly action: AuditLogAction;
  readonly targetEntity: AuditLogResourceType;
  readonly targetEntityId: string | null;
  readonly targetLabel?: string | null;
  readonly metadata?: Record<string, unknown> | null;
}

/**
 * Frozen V1 metadata allowlist per event family.
 * Only approved fields may be persisted.
 */
export type MetadataBuilder = (
  ...args: unknown[]
) => Record<string, unknown> | null;

import { z } from "zod";
import {
  auditLogActionSchema,
  auditLogResourceTypeSchema,
} from "./audit-log.schema.js";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

export const platformAuditScopeSchema = z.enum(["tenant", "platform"]);

export const listPlatformAuditEventsQuerySchema = z
  .object({
    ...pagination,
    from: instant.optional(),
    to: instant.optional(),
    scope: platformAuditScopeSchema.optional(),
    institutionId: uuid.optional(),
    actorUserId: uuid.optional(),
    action: auditLogActionSchema.optional(),
    targetEntity: auditLogResourceTypeSchema.optional(),
    targetId: uuid.optional(),
    sortDirection: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type ListPlatformAuditEventsQuery = z.infer<
  typeof listPlatformAuditEventsQuerySchema
>;

export const platformAuditActorSchema = z
  .object({
    kind: z.enum(["tenant", "platform"]),
    applicationUserId: uuid.nullable(),
    displayName: z.string().max(255).nullable(),
    roles: z.array(z.string()),
  })
  .strict();

export type PlatformAuditActor = z.infer<typeof platformAuditActorSchema>;

export const platformAuditInstitutionSchema = z
  .object({
    id: uuid,
    name: z.string().max(255),
  })
  .strict();

export type PlatformAuditInstitution = z.infer<
  typeof platformAuditInstitutionSchema
>;

export const platformAuditTargetSchema = z
  .object({
    type: z.string().min(1).max(50),
    id: uuid.nullable(),
    label: z.string().max(255).nullable(),
  })
  .strict();

export type PlatformAuditTarget = z.infer<typeof platformAuditTargetSchema>;

const auditMetadataScalar = z.union([
  z.string().max(1000),
  z.number(),
  z.boolean(),
]);

const auditMetadataValueSchema = z.union([
  auditMetadataScalar,
  z.array(auditMetadataScalar).max(50),
]);

export const platformAuditMetadataSchema = z.record(z.string(), auditMetadataValueSchema);

export type PlatformAuditMetadata = z.infer<
  typeof platformAuditMetadataSchema
>;

export const platformAuditEventSchema = z
  .object({
    id: uuid,
    occurredAt: instant,
    scope: platformAuditScopeSchema,
    action: z.string().min(1).max(100),
    institution: platformAuditInstitutionSchema,
    actor: platformAuditActorSchema,
    target: platformAuditTargetSchema,
  })
  .strict();

export type PlatformAuditEvent = z.infer<typeof platformAuditEventSchema>;

export const platformAuditEventDetailSchema = platformAuditEventSchema
  .extend({
    metadata: platformAuditMetadataSchema.optional(),
  })
  .strict();

export type PlatformAuditEventDetail = z.infer<
  typeof platformAuditEventDetailSchema
>;

export const listPlatformAuditEventsResponseSchema = z
  .object({
    items: z.array(platformAuditEventSchema),
    total: z.number().int().min(0),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export type ListPlatformAuditEventsResponse = z.infer<
  typeof listPlatformAuditEventsResponseSchema
>;

export const platformAuditEventDetailResponseSchema = z
  .object({ event: platformAuditEventDetailSchema })
  .strict();

export type PlatformAuditEventDetailResponse = z.infer<
  typeof platformAuditEventDetailResponseSchema
>;

export const platformAuditIdParamsSchema = z
  .object({ auditId: uuid })
  .strict();

export type PlatformAuditIdParams = z.infer<typeof platformAuditIdParamsSchema>;
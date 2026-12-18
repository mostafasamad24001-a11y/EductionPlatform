/**
 * Public API surface for the audit-logs module.
 *
 * Cross-module consumers should import from this entrypoint:
 *   import { appendAuditEvent, sanitizeMetadata, type ActorContext, ... } from "../audit-logs/index.js";
 *
 * Internal files (audit-log.repository.ts, etc.) are NOT part of the public contract
 * and may change without notice.
 */

export {
  appendAuditEvent,
  listAuditLogs,
  getAuditLogById,
} from "./audit-log.service.js";

export {
  sanitizeMetadata,
  maskEmail,
  FAMILY_METADATA_ALLOWLIST,
  announcementMetadata,
  assessmentMetadata,
  assessmentQuestionMetadata,
  assessmentChoiceMetadata,
  assessmentAttemptMetadata,
  assignmentMetadata,
  attendanceMetadata,
  contentItemMetadata,
  contentAttachmentMetadata,
  gradeItemMetadata,
  gradeEntryMetadata,
  academicEntityMetadata,
  enrollmentMetadata,
  subjectMetadata,
  subjectOfferingMetadata,
  offeringEnrollmentMetadata,
  teachingAssignmentMetadata,
  scheduledSessionMetadata,
  recurrenceRuleMetadata,
  roomMetadata,
  sessionTypeMetadata,
  invitationMetadata,
  notificationMetadata,
  institutionLifecycleMetadata,
} from "./audit-log.metadata.js";

export type {
  ActorContext,
  PlatformActorContext,
  AuditActor,
  AuditEventInput,
  MetadataBuilder,
} from "./audit-log.types.js";

export { isPlatformActor } from "./audit-log.types.js";
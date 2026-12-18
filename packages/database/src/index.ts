export {
  createDatabase,
  closeDatabase,
} from "./client/database-client.js";

export type { DatabaseClientConfig } from "./client/database-client.types.js";
export { parseDatabaseConfig } from "./client/database-client.types.js";

export {
  TestDatabaseGuardError,
  assertLocalDevelopmentDatabaseUrl,
  assertSafeTestDatabaseUrl,
  databaseIdentityKey,
  normalizeDatabaseIdentity,
} from "./env/test-database-guard.js";
export type {
  DatabaseIdentity,
  TestDatabaseEnvironment,
} from "./env/test-database-guard.js";

export { institutions } from "./schema/institutions.js";
export type { Institution, NewInstitution } from "./schema/institutions.js";
export { institution_memberships } from "./schema/institution-memberships.js";
export type { InstitutionMembership, NewInstitutionMembership } from "./schema/institution-memberships.js";
export { application_users } from "./schema/application-users.js";
export type { ApplicationUser, NewApplicationUser } from "./schema/application-users.js";
export { roles } from "./schema/roles.js";
export type { Role, NewRole } from "./schema/roles.js";
export { permissions } from "./schema/permissions.js";
export type { Permission, NewPermission } from "./schema/permissions.js";
export { role_permissions } from "./schema/role-permissions.js";
export type { RolePermission, NewRolePermission } from "./schema/role-permissions.js";
export { membership_roles } from "./schema/membership-roles.js";
export type { MembershipRole, NewMembershipRole } from "./schema/membership-roles.js";
export { platform_administrators } from "./schema/platform-administrators.js";
export type { PlatformAdministrator, NewPlatformAdministrator } from "./schema/platform-administrators.js";
export { invitations } from "./schema/invitations.js";
export type { Invitation, NewInvitation } from "./schema/invitations.js";
export { institution_configs } from "./schema/institution-configs.js";
export type { InstitutionConfig, NewInstitutionConfig } from "./schema/institution-configs.js";
export { timestamps } from "./schema/schema.helpers.js";
export { questions } from "./schema/questions.js";
export type { Question, NewQuestion } from "./schema/questions.js";
export { question_versions } from "./schema/question_versions.js";
export type { QuestionVersion, NewQuestionVersion } from "./schema/question_versions.js";

export { academic_years } from "./schema/academic-years.js";
export type { AcademicYear, NewAcademicYear } from "./schema/academic-years.js";
export { academic_terms } from "./schema/academic-terms.js";
export type { AcademicTerm, NewAcademicTerm } from "./schema/academic-terms.js";
export { academic_programs } from "./schema/academic-programs.js";
export type { AcademicProgram, NewAcademicProgram } from "./schema/academic-programs.js";
export { academic_levels } from "./schema/academic-levels.js";
export type { AcademicLevel, NewAcademicLevel } from "./schema/academic-levels.js";
export { academic_cohorts } from "./schema/academic-cohorts.js";
export type { AcademicCohort, NewAcademicCohort } from "./schema/academic-cohorts.js";
export { subjects } from "./schema/subjects.js";
export type { Subject, NewSubject } from "./schema/subjects.js";
export { subject_offerings } from "./schema/subject-offerings.js";
export type { SubjectOffering, NewSubjectOffering } from "./schema/subject-offerings.js";
export { rooms } from "./schema/rooms.js";
export type { Room, NewRoom } from "./schema/rooms.js";
export { session_types } from "./schema/session-types.js";
export type { SessionType, NewSessionType } from "./schema/session-types.js";

export { academic_enrollments } from "./schema/academic-enrollments.js";
export type { AcademicEnrollment, NewAcademicEnrollment } from "./schema/academic-enrollments.js";
export { offering_enrollments } from "./schema/offering-enrollments.js";
export type { OfferingEnrollment, NewOfferingEnrollment } from "./schema/offering-enrollments.js";
export { teaching_assignments } from "./schema/teaching-assignments.js";
export type { TeachingAssignment, NewTeachingAssignment } from "./schema/teaching-assignments.js";

export { scheduled_sessions } from "./schema/scheduled-sessions.js";
export type { ScheduledSession, NewScheduledSession } from "./schema/scheduled-sessions.js";
export { scheduled_session_teachers } from "./schema/scheduled-session-teachers.js";
export type { ScheduledSessionTeacher, NewScheduledSessionTeacher } from "./schema/scheduled-session-teachers.js";
export { scheduled_session_recurrence_rules } from "./schema/scheduled-session-recurrence-rules.js";
export type { ScheduledSessionRecurrenceRule, NewScheduledSessionRecurrenceRule } from "./schema/scheduled-session-recurrence-rules.js";
export { scheduled_session_recurrence_rule_weekdays } from "./schema/scheduled-session-recurrence-rule-weekdays.js";
export type { ScheduledSessionRecurrenceRuleWeekday } from "./schema/scheduled-session-recurrence-rule-weekdays.js";
export { scheduled_session_recurrence_rule_teachers } from "./schema/scheduled-session-recurrence-rule-teachers.js";
export type { ScheduledSessionRecurrenceRuleTeacher } from "./schema/scheduled-session-recurrence-rule-teachers.js";
export { scheduled_session_recurrence_exceptions } from "./schema/scheduled-session-recurrence-exceptions.js";
export type {
  ScheduledSessionRecurrenceException,
  NewScheduledSessionRecurrenceException,
} from "./schema/scheduled-session-recurrence-exceptions.js";
export { attendance_records } from "./schema/attendance-records.js";
export type { AttendanceRecord, NewAttendanceRecord } from "./schema/attendance-records.js";
export { assignments } from "./schema/assignments.js";
export type { Assignment, NewAssignment } from "./schema/assignments.js";
export { assignment_submissions } from "./schema/assignment-submissions.js";
export type { AssignmentSubmission, NewAssignmentSubmission } from "./schema/assignment-submissions.js";
export { assignment_attachments } from "./schema/assignment-attachments.js";
export type { AssignmentAttachment, NewAssignmentAttachment } from "./schema/assignment-attachments.js";

export { content_items } from "./schema/content-items.js";
export type { ContentItem, NewContentItem } from "./schema/content-items.js";
export { content_attachments } from "./schema/content-attachments.js";
export type { ContentAttachment, NewContentAttachment } from "./schema/content-attachments.js";

export { announcements } from "./schema/announcements.js";
export type { Announcement, NewAnnouncement } from "./schema/announcements.js";

export { audit_logs } from "./schema/audit-logs.js";
export type { AuditLog, NewAuditLog } from "./schema/audit-logs.js";

export { calendar_events } from "./schema/calendar-events.js";
export type { CalendarEvent, NewCalendarEvent } from "./schema/calendar-events.js";

export {
  TENANT_OWNERSHIP_CLASSES,
  TENANT_OWNERSHIP_REGISTRY,
  TENANT_SCOPED_OWNERSHIP,
  auditTenantOwnership,
  getTenantOwnership,
  isTenantScoped,
  resolveTenantOwnershipAnchor,
} from "./security/tenant-ownership.js";
export type {
  TenantOwnershipAnchor,
  TenantOwnershipAudit,
  TenantOwnershipClass,
  TenantOwnershipDescriptor,
  TenantParentHop,
} from "./security/tenant-ownership.js";

export {
  APP_SECURITY_FUNCTIONS,
  APP_SECURITY_SCHEMA,
  EMPTY_DATABASE_SECURITY_CONTEXT,
  JWT_CLAIMS_SOURCES,
  SECURITY_CONTEXT_SETTINGS,
  assertUuid,
  clearTransactionSecurityContext,
  isUuid,
  readDatabaseSecurityContext,
  setTransactionSecurityContext,
  transactionSecurityContextStatement,
} from "./security/security-context.js";
export type {
  DatabaseSecurityContext,
  DatabaseSecurityContextExecutor,
  ResolvedDatabaseSecurityContext,
} from "./security/security-context.js";

export {
  ANON_REQUEST_ROLE,
  ANON_REPRESENTATIVE_TABLES,
  AUTHENTICATED_REQUEST_ROLE,
  REQUEST_ROLE_NAMES,
  ensureRequestSimulationRoles,
} from "./security/request-roles.js";
export type {
  RequestClaimRole,
  RequestRoleProvisionReport,
  RequestSimulationRolesReport,
} from "./security/request-roles.js";

export {
  ClaimBridgeError,
  MAX_DATABASE_CLAIMS_BYTES,
  applyValidatedTenantContext,
  applyVerifiedDatabaseClaims,
  assumeRestrictedDatabaseRole,
  serializeVerifiedClaims,
  validateTenantContext,
  withRestrictedRequestContext,
} from "./security/claim-bridge.js";
export {
  ensureRuntimeRestrictedRoleMembership,
} from "./security/runtime-role-membership.js";
export type {
  RuntimeRoleMembershipExecutor,
} from "./security/runtime-role-membership.js";
export type {
  ClaimBridgeClient,
  ClaimBridgeExecutor,
  RequestedTenantContext,
  RestrictedRequestContextOptions,
  ValidatedTenantContext,
  VerifiedDatabaseClaims,
} from "./security/claim-bridge.js";

export {
  type StorageProvider,
  type StorageProviderType,
  type ObjectKey,
  type ObjectMetadata,
  type SignedUploadResult,
  type SignedDownloadResult,
  StorageErrorCode,
  StorageError,
  type StorageOperation,
  STORAGE_SIGNED_READ_TTL_SECONDS,
  STORAGE_SIGNED_WRITE_TTL_SECONDS,
  STORAGE_SIGNED_INTERNAL_UPLOAD_TTL_SECONDS,
  STORAGE_SIGNED_URL_MAX_TTL_SECONDS,
  objectKeyToString,
  createObjectKey,
  LocalStorageProvider,
  createLocalStorageProvider,
  type LocalStorageConfig,
  SupabaseStorageProvider,
  createSupabaseStorageProvider,
  type SupabaseStorageConfig,
  resolveStorageProviderType,
  createStorageProvider,
  validateStorageProviderConfig,
  type StorageProviderConfig,
  STORAGE_PROVIDERS,
  type StatObjectResult,
  computeObjectDigest,
  sha256Hex,
  type ObjectDigest,
} from "./storage/index.js";

/**
 * Application error hierarchy.
 *
 * All application errors extend AppError for consistent handling.
 * Each error carries a stable error code for client consumption
 * and an HTTP status code for response generation.
 *
 * Error codes are stable across versions. Messages may change.
 */

export class AppError extends Error {
  readonly code: string;
  readonly statusCode: number;
  /**
   * Seconds a client should wait before retrying (429 responses only).
   * Surfaced as the `Retry-After` response header and as `error.retryAfter`
   * in the canonical envelope so the body and the header never disagree.
   */
  readonly retryAfterSeconds?: number;
  readonly details?: readonly { path: string; message: string }[];

  constructor(
    message: string,
    code: string,
    statusCode: number,
    retryAfterSeconds?: number,
    details?: readonly { path: string; message: string }[],
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
    this.details = details;
  }
}

/** A safe, route-level validation failure using the canonical error envelope. */
export class RequestValidationError extends AppError {
  constructor(details: readonly { path: string; message: string }[]) {
    super("Request validation failed", "VALIDATION_ERROR", 400, undefined, details);
    this.name = "RequestValidationError";
  }
}

// ---------------------------------------------------------------------------
// 401 — Authentication errors (no valid identity)
// ---------------------------------------------------------------------------

export class UnauthorizedError extends AppError {
  constructor(message: string, code: string) {
    super(message, code, 401);
    this.name = "UnauthorizedError";
  }
}

export class MissingTokenError extends UnauthorizedError {
  constructor() {
    super("Authentication required", "AUTH_MISSING_TOKEN");
    this.name = "MissingTokenError";
  }
}

export class InvalidTokenError extends UnauthorizedError {
  constructor(message = "Invalid authentication token") {
    super(message, "AUTH_INVALID_TOKEN");
    this.name = "InvalidTokenError";
  }
}

export class TokenExpiredError extends UnauthorizedError {
  constructor() {
    super("Authentication token has expired", "AUTH_TOKEN_EXPIRED");
    this.name = "TokenExpiredError";
  }
}

export class AccountNotLinkedError extends UnauthorizedError {
  constructor() {
    super("Account not provisioned", "ACCOUNT_NOT_LINKED");
    this.name = "AccountNotLinkedError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Authorization errors (identity valid, access denied)
// ---------------------------------------------------------------------------

export class ForbiddenError extends AppError {
  constructor(message: string, code: string) {
    super(message, code, 403);
    this.name = "ForbiddenError";
  }
}

export class AccountInvitedError extends ForbiddenError {
  constructor() {
    super("Account is not active", "ACCOUNT_INVITED");
    this.name = "AccountInvitedError";
  }
}

export class AccountSuspendedError extends ForbiddenError {
  constructor() {
    super("Account is not active", "ACCOUNT_SUSPENDED");
    this.name = "AccountSuspendedError";
  }
}

export class AccountDeactivatedError extends ForbiddenError {
  constructor() {
    super("Account is not active", "ACCOUNT_DEACTIVATED");
    this.name = "AccountDeactivatedError";
  }
}

// ---------------------------------------------------------------------------
// 400 — Bad request (missing or malformed tenant context)
// ---------------------------------------------------------------------------

export class BadRequestError extends AppError {
  constructor(message: string, code: string) {
    super(message, code, 400);
    this.name = "BadRequestError";
  }
}

export class InstitutionContextRequiredError extends BadRequestError {
  constructor() {
    super("Institution context is required", "INSTITUTION_CONTEXT_REQUIRED");
    this.name = "InstitutionContextRequiredError";
  }
}

export class InvalidInstitutionContextError extends BadRequestError {
  constructor() {
    super("Invalid institution context", "INVALID_INSTITUTION_CONTEXT");
    this.name = "InvalidInstitutionContextError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Tenant access errors (identity valid, institution/membership denied)
// ---------------------------------------------------------------------------

export class InstitutionAccessDeniedError extends ForbiddenError {
  constructor() {
    super("Institution access denied", "INSTITUTION_ACCESS_DENIED");
    this.name = "InstitutionAccessDeniedError";
  }
}

export class InstitutionSuspendedError extends ForbiddenError {
  constructor() {
    super("Institution is not active", "INSTITUTION_SUSPENDED");
    this.name = "InstitutionSuspendedError";
  }
}

export class InstitutionArchivedError extends ForbiddenError {
  constructor() {
    super("Institution is not active", "INSTITUTION_ARCHIVED");
    this.name = "InstitutionArchivedError";
  }
}

export class MembershipInvitedError extends ForbiddenError {
  constructor() {
    super("Membership is not active", "MEMBERSHIP_INVITED");
    this.name = "MembershipInvitedError";
  }
}

export class MembershipSuspendedError extends ForbiddenError {
  constructor() {
    super("Membership is not active", "MEMBERSHIP_SUSPENDED");
    this.name = "MembershipSuspendedError";
  }
}

export class MembershipArchivedError extends ForbiddenError {
  constructor() {
    super("Membership is not active", "MEMBERSHIP_ARCHIVED");
    this.name = "MembershipArchivedError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Authorization errors (RBAC — identity + tenant valid, permission denied)
// ---------------------------------------------------------------------------

export class AuthorizationContextRequiredError extends ForbiddenError {
  constructor() {
    super(
      "Authorization context is required",
      "AUTHORIZATION_CONTEXT_REQUIRED",
    );
    this.name = "AuthorizationContextRequiredError";
  }
}

export class PermissionDeniedError extends ForbiddenError {
  constructor() {
    super("Permission denied", "PERMISSION_DENIED");
    this.name = "PermissionDeniedError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Platform administrator errors (identity valid, platform admin denied)
// ---------------------------------------------------------------------------

export class PlatformAdminRequiredError extends ForbiddenError {
  constructor() {
    super(
      "Platform administrator access required",
      "PLATFORM_ADMIN_REQUIRED",
    );
    this.name = "PlatformAdminRequiredError";
  }
}

export class PlatformAdminRevokedError extends ForbiddenError {
  constructor() {
    super(
      "Platform administrator access has been revoked",
      "PLATFORM_ADMIN_REVOKED",
    );
    this.name = "PlatformAdminRevokedError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Provisioning authorization errors
// ---------------------------------------------------------------------------

export class SelfProvisioningDeniedError extends ForbiddenError {
  constructor() {
    super("Cannot provision yourself", "SELF_PROVISIONING_DENIED");
    this.name = "SelfProvisioningDeniedError";
  }
}

export class SystemRoleAssignmentForbiddenError extends ForbiddenError {
  constructor() {
    super(
      "System role assignment requires administrator privileges",
      "SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN",
    );
    this.name = "SystemRoleAssignmentForbiddenError";
  }
}

// ---------------------------------------------------------------------------
// 404 — Invitation errors (capability token endpoints)
// ---------------------------------------------------------------------------

export class NotFoundError extends AppError {
  constructor(message: string, code: string) {
    super(message, code, 404);
    this.name = "NotFoundError";
  }
}

export class InvitationInvalidError extends NotFoundError {
  constructor() {
    super("Invalid invitation", "INVITATION_INVALID");
    this.name = "InvitationInvalidError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Conflict errors
// ---------------------------------------------------------------------------

export class ConflictError extends AppError {
  constructor(message: string, code: string) {
    super(message, code, 409);
    this.name = "ConflictError";
  }
}

export class InvitationAlreadyConsumedError extends ConflictError {
  constructor() {
    super("Invitation has already been used", "INVITATION_ALREADY_CONSUMED");
    this.name = "InvitationAlreadyConsumedError";
  }
}

export class MembershipAlreadyExistsError extends ConflictError {
  constructor() {
    super(
      "User already has a membership in this institution",
      "MEMBERSHIP_ALREADY_EXISTS",
    );
    this.name = "MembershipAlreadyExistsError";
  }
}

export class AccountAlreadyLinkedError extends ConflictError {
  constructor() {
    super(
      "This account is already linked to another user",
      "ACCOUNT_ALREADY_LINKED",
    );
    this.name = "AccountAlreadyLinkedError";
  }
}

export class AccountLinkConflictError extends ConflictError {
  constructor() {
    super(
      "This invitation is linked to a different account",
      "ACCOUNT_LINK_CONFLICT",
    );
    this.name = "AccountLinkConflictError";
  }
}

export class MembershipNotInvitedError extends ConflictError {
  constructor() {
    super("Membership is not in invited state", "MEMBERSHIP_NOT_INVITED");
    this.name = "MembershipNotInvitedError";
  }
}

// ---------------------------------------------------------------------------
// 410 — Gone errors (expired/revoked invitations)
// ---------------------------------------------------------------------------

export class GoneError extends AppError {
  constructor(message: string, code: string) {
    super(message, code, 410);
    this.name = "GoneError";
  }
}

export class InvitationExpiredError extends GoneError {
  constructor() {
    super("Invitation has expired", "INVITATION_EXPIRED");
    this.name = "InvitationExpiredError";
  }
}

export class InvitationRevokedError extends GoneError {
  constructor() {
    super("Invitation has been revoked", "INVITATION_REVOKED");
    this.name = "InvitationRevokedError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Activation errors (first-link email security)
// ---------------------------------------------------------------------------

export class InvitationEmailMismatchError extends ForbiddenError {
  constructor() {
    super(
      "Email does not match the invitation",
      "INVITATION_EMAIL_MISMATCH",
    );
    this.name = "InvitationEmailMismatchError";
  }
}

// ---------------------------------------------------------------------------
// 404 — Academic structure errors
// ---------------------------------------------------------------------------

export class AcademicYearNotFoundError extends NotFoundError {
  constructor() {
    super("Academic year not found", "ACADEMIC_YEAR_NOT_FOUND");
    this.name = "AcademicYearNotFoundError";
  }
}

export class AcademicTermNotFoundError extends NotFoundError {
  constructor() {
    super("Academic term not found", "ACADEMIC_TERM_NOT_FOUND");
    this.name = "AcademicTermNotFoundError";
  }
}

export class AcademicProgramNotFoundError extends NotFoundError {
  constructor() {
    super("Academic program not found", "ACADEMIC_PROGRAM_NOT_FOUND");
    this.name = "AcademicProgramNotFoundError";
  }
}

export class AcademicLevelNotFoundError extends NotFoundError {
  constructor() {
    super("Academic level not found", "ACADEMIC_LEVEL_NOT_FOUND");
    this.name = "AcademicLevelNotFoundError";
  }
}

export class AcademicCohortNotFoundError extends NotFoundError {
  constructor() {
    super("Academic cohort not found", "ACADEMIC_COHORT_NOT_FOUND");
    this.name = "AcademicCohortNotFoundError";
  }
}

export class SubjectNotFoundError extends NotFoundError {
  constructor() {
    super("Subject not found", "SUBJECT_NOT_FOUND");
    this.name = "SubjectNotFoundError";
  }
}

export class SubjectOfferingNotFoundError extends NotFoundError {
  constructor() {
    super("Subject offering not found", "SUBJECT_OFFERING_NOT_FOUND");
    this.name = "SubjectOfferingNotFoundError";
  }
}

export class SubjectOfferingHasAssignmentsError extends ConflictError {
  constructor() {
    super("Subject offering has assignments and cannot be deleted", "SUBJECT_OFFERING_HAS_ASSIGNMENTS");
    this.name = "SubjectOfferingHasAssignmentsError";
  }
}

export class SubjectOfferingHasAssessmentsError extends ConflictError {
  constructor() {
    super("Subject offering has assessments and cannot be deleted", "SUBJECT_OFFERING_HAS_ASSESSMENTS");
    this.name = "SubjectOfferingHasAssessmentsError";
  }
}

export class SubjectOfferingHasGradeItemsError extends ConflictError {
  constructor() {
    super("Subject offering has grade items and cannot be deleted", "SUBJECT_OFFERING_HAS_GRADE_ITEMS");
    this.name = "SubjectOfferingHasGradeItemsError";
  }
}

export class SubjectOfferingHasContentError extends ConflictError {
  constructor() {
    super("Subject offering has content and cannot be deleted", "SUBJECT_OFFERING_HAS_CONTENT");
    this.name = "SubjectOfferingHasContentError";
  }
}

// ---------------------------------------------------------------------------
// 404 — Participation errors
// ---------------------------------------------------------------------------

export class AcademicEnrollmentNotFoundError extends NotFoundError {
  constructor() {
    super("Academic enrollment not found", "ACADEMIC_ENROLLMENT_NOT_FOUND");
    this.name = "AcademicEnrollmentNotFoundError";
  }
}

export class OfferingEnrollmentNotFoundError extends NotFoundError {
  constructor() {
    super("Offering enrollment not found", "OFFERING_ENROLLMENT_NOT_FOUND");
    this.name = "OfferingEnrollmentNotFoundError";
  }
}

export class OfferingEnrollmentHasAttendanceError extends ConflictError {
  constructor() {
    super("Offering enrollment has attendance and cannot be deleted", "OFFERING_ENROLLMENT_HAS_ATTENDANCE");
    this.name = "OfferingEnrollmentHasAttendanceError";
  }
}

export class OfferingEnrollmentHasSubmissionsError extends ConflictError {
  constructor() {
    super("Offering enrollment has assignment submissions and cannot be deleted", "OFFERING_ENROLLMENT_HAS_SUBMISSIONS");
    this.name = "OfferingEnrollmentHasSubmissionsError";
  }
}

export class OfferingEnrollmentHasAssessmentAttemptsError extends ConflictError {
  constructor() {
    super("Offering enrollment has assessment attempts and cannot be deleted", "OFFERING_ENROLLMENT_HAS_ASSESSMENT_ATTEMPTS");
    this.name = "OfferingEnrollmentHasAssessmentAttemptsError";
  }
}

export class OfferingEnrollmentHasGradeEntriesError extends ConflictError {
  constructor() {
    super("Offering enrollment has grade entries and cannot be deleted", "OFFERING_ENROLLMENT_HAS_GRADE_ENTRIES");
    this.name = "OfferingEnrollmentHasGradeEntriesError";
  }
}

export class TeachingAssignmentNotFoundError extends NotFoundError {
  constructor() {
    super("Teaching assignment not found", "TEACHING_ASSIGNMENT_NOT_FOUND");
    this.name = "TeachingAssignmentNotFoundError";
  }
}

export class InstitutionMembershipNotFoundError extends NotFoundError {
  constructor() {
    super("Institution membership not found", "INSTITUTION_MEMBERSHIP_NOT_FOUND");
    this.name = "InstitutionMembershipNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// 404 — Scheduled session errors
// ---------------------------------------------------------------------------

export class ScheduledSessionNotFoundError extends NotFoundError {
  constructor() {
    super("Scheduled session not found", "SCHEDULED_SESSION_NOT_FOUND");
    this.name = "ScheduledSessionNotFoundError";
  }
}

export class ScheduledSessionHasAttendanceError extends ConflictError {
  constructor() {
    super("Scheduled session has attendance and cannot be deleted", "SCHEDULED_SESSION_HAS_ATTENDANCE");
    this.name = "ScheduledSessionHasAttendanceError";
  }
}

export class ScheduledSessionRecurrenceRuleNotFoundError extends NotFoundError {
  constructor() {
    super("Scheduled session recurrence rule not found", "SCHEDULED_SESSION_RECURRENCE_RULE_NOT_FOUND");
    this.name = "ScheduledSessionRecurrenceRuleNotFoundError";
  }
}

export class ScheduledSessionRecurrenceOccurrenceLimitExceededError extends BadRequestError {
  constructor() {
    super("Recurrence occurrence limit exceeded", "SCHEDULED_SESSION_RECURRENCE_OCCURRENCE_LIMIT_EXCEEDED");
    this.name = "ScheduledSessionRecurrenceOccurrenceLimitExceededError";
  }
}

export class ScheduledSessionRecurrenceIdempotencyKeyReusedError extends ConflictError {
  constructor() {
    super("Idempotency key was already used with a different recurrence definition", "SCHEDULED_SESSION_RECURRENCE_IDEMPOTENCY_KEY_REUSED");
    this.name = "ScheduledSessionRecurrenceIdempotencyKeyReusedError";
  }
}

// ---------------------------------------------------------------------------
// 400 — Scheduled session validation errors
// ---------------------------------------------------------------------------

export class ScheduledSessionTimeRangeInvalidError extends BadRequestError {
  constructor() {
    super("Start time must be before end time", "SCHEDULED_SESSION_TIME_RANGE_INVALID");
    this.name = "ScheduledSessionTimeRangeInvalidError";
  }
}

export class ScheduledSessionDateRangeMissingError extends BadRequestError {
  constructor() {
    super("Either date or both dateFrom and dateTo must be provided", "SCHEDULED_SESSION_DATE_RANGE_MISSING");
    this.name = "ScheduledSessionDateRangeMissingError";
  }
}

export class ScheduledSessionDateRangeExceedsMaxError extends BadRequestError {
  constructor() {
    super("Date range must not exceed 90 calendar days", "SCHEDULED_SESSION_DATE_RANGE_EXCEEDS_MAX");
    this.name = "ScheduledSessionDateRangeExceedsMaxError";
  }
}

export class ScheduledSessionDateRangeInvalidError extends BadRequestError {
  constructor() {
    super("dateFrom must be before or equal to dateTo", "SCHEDULED_SESSION_DATE_RANGE_INVALID");
    this.name = "ScheduledSessionDateRangeInvalidError";
  }
}

export class ScheduledSessionDateRangeConflictError extends BadRequestError {
  constructor() {
    super("Cannot provide both date and dateFrom/dateTo", "SCHEDULED_SESSION_DATE_RANGE_CONFLICT");
    this.name = "ScheduledSessionDateRangeConflictError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Scheduled session conflict errors
// ---------------------------------------------------------------------------

export class ScheduledSessionOutsideTermError extends ConflictError {
  constructor() {
    super("Session date is outside the academic term date range", "SCHEDULED_SESSION_OUTSIDE_TERM");
    this.name = "ScheduledSessionOutsideTermError";
  }
}

export class ScheduledSessionCohortConflictError extends ConflictError {
  constructor() {
    super("Session conflicts with an existing session for this cohort", "SCHEDULED_SESSION_COHORT_CONFLICT");
    this.name = "ScheduledSessionCohortConflictError";
  }
}

export class ScheduledSessionTeacherConflictError extends ConflictError {
  constructor() {
    super("Session conflicts with an existing session for this teacher", "SCHEDULED_SESSION_TEACHER_CONFLICT");
    this.name = "ScheduledSessionTeacherConflictError";
  }
}

export class ScheduledSessionRoomConflictError extends ConflictError {
  constructor() {
    super("Session conflicts with an existing session for this room", "SCHEDULED_SESSION_ROOM_CONFLICT");
    this.name = "ScheduledSessionRoomConflictError";
  }
}

export class ScheduledSessionDuplicateError extends ConflictError {
  constructor() {
    super("A session already exists for this offering at the same date and time", "SCHEDULED_SESSION_DUPLICATE");
    this.name = "ScheduledSessionDuplicateError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Academic archived parent errors
// ---------------------------------------------------------------------------

export class AcademicArchivedParentError extends ConflictError {
  constructor(entity: string) {
    super(`${entity} is archived and cannot be referenced`, "ACADEMIC_ARCHIVED_PARENT");
    this.name = "AcademicArchivedParentError";
  }
}

// ---------------------------------------------------------------------------
// Platform Admin V1 — Phase 1 operational contracts (PLATFORM-ADMIN-PLAN §16)
//
// Added by Phase 1 alongside the shared schema contracts. The routes,
// services, repositories, and seed that throw these land in Phase 2/3.
// PLATFORM_ADMIN_REQUIRED and PLATFORM_ADMIN_REVOKED above are unchanged.
// ---------------------------------------------------------------------------

// 403 — self-revoke and target-state guard rails

export class PlatformAdminSelfRevokeForbiddenError extends ForbiddenError {
  constructor() {
    super(
      "Cannot revoke your own platform administrator access",
      "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
    );
    this.name = "PlatformAdminSelfRevokeForbiddenError";
  }
}

export class PlatformAdminTargetInactiveError extends ForbiddenError {
  constructor() {
    super(
      "Target user account is not active",
      "PLATFORM_ADMIN_TARGET_INACTIVE",
    );
    this.name = "PlatformAdminTargetInactiveError";
  }
}

// 404 — lookups

export class PlatformAdminNotFoundError extends NotFoundError {
  constructor() {
    super("Platform administrator not found", "PLATFORM_ADMIN_NOT_FOUND");
    this.name = "PlatformAdminNotFoundError";
  }
}

export class ApplicationUserNotFoundError extends NotFoundError {
  constructor() {
    super("Application user not found", "APPLICATION_USER_NOT_FOUND");
    this.name = "ApplicationUserNotFoundError";
  }
}

export class InstitutionNotFoundError extends NotFoundError {
  constructor() {
    super("Institution not found", "INSTITUTION_NOT_FOUND");
    this.name = "InstitutionNotFoundError";
  }
}

export class InstitutionConfigNotFoundError extends NotFoundError {
  constructor() {
    super("Institution configuration not found", "INSTITUTION_CONFIG_NOT_FOUND");
    this.name = "InstitutionConfigNotFoundError";
  }
}

// 413 — Payload too large

export class LogoUploadTooLargeError extends AppError {
  constructor(maxBytes: number) {
    super(
      `Logo exceeds the maximum size of ${maxBytes} bytes`,
      "FILE_TOO_LARGE",
      413,
    );
    this.name = "LogoUploadTooLargeError";
  }
}

// 415 — Unsupported media type

export class UnsupportedLogoTypeError extends AppError {
  constructor() {
    super(
      "Logo must be a raster image (PNG, JPEG or WebP). SVG is not accepted.",
      "UNSUPPORTED_FILE_TYPE",
      415,
    );
    this.name = "UnsupportedLogoTypeError";
  }
}

export class InvalidLogoImageError extends AppError {
  constructor() {
    super(
      "The uploaded file is not a valid raster image",
      "INVALID_IMAGE",
      400,
    );
    this.name = "InvalidLogoImageError";
  }
}

export class LogoUploadNotFoundError extends AppError {
  constructor() {
    super(
      "Uploaded logo object was not found for review",
      "LOGO_UPLOAD_NOT_FOUND",
      400,
    );
    this.name = "LogoUploadNotFoundError";
  }
}

// 409 — lifecycle conflicts

export class PlatformAdminAlreadyActiveError extends ConflictError {
  constructor() {
    super(
      "User is already an active platform administrator",
      "PLATFORM_ADMIN_ALREADY_ACTIVE",
    );
    this.name = "PlatformAdminAlreadyActiveError";
  }
}

export class PlatformAdminAlreadyRevokedError extends ConflictError {
  constructor() {
    super(
      "Platform administrator access is already revoked",
      "PLATFORM_ADMIN_ALREADY_REVOKED",
    );
    this.name = "PlatformAdminAlreadyRevokedError";
  }
}

export class PlatformAdminLastActiveError extends ConflictError {
  constructor() {
    super(
      "Cannot revoke the last active platform administrator",
      "PLATFORM_ADMIN_LAST_ACTIVE",
    );
    this.name = "PlatformAdminLastActiveError";
  }
}

/**
 * Optimistic concurrency conflict for the institution configuration aggregate.
 * The client's `expectedVersion` no longer matches the stored `version`, so
 * nothing was written and the client must re-read before retrying.
 */
export class ConfigVersionConflictError extends ConflictError {
  constructor() {
    super(
      "Institution configuration changed since it was read",
      "CONFIG_VERSION_CONFLICT",
    );
    this.name = "ConfigVersionConflictError";
  }
}

/**
 * Institution lifecycle conflict — the requested status transition is not
 * allowed from the institution's current status (Phase 3 — Prompt 3).
 */
export class InvalidInstitutionTransitionError extends ConflictError {
  constructor() {
    super(
      "Requested status transition is not allowed",
      "INVALID_INSTITUTION_TRANSITION",
    );
    this.name = "InvalidInstitutionTransitionError";
  }
}

/**
 * Institution slug conflict — the slug is already taken by another
 * institution (Phase 3 — Prompt 3).
 */
export class InstitutionSlugConflictError extends ConflictError {
  constructor() {
    super(
      "Institution slug is already in use",
      "INSTITUTION_SLUG_CONFLICT",
    );
    this.name = "InstitutionSlugConflictError";
  }
}

// ---------------------------------------------------------------------------
// 429 - Rate / resource limits
// ---------------------------------------------------------------------------

export class RateLimitedError extends AppError {
  constructor(
    message = "Too many requests",
    code = "RATE_LIMITED",
    retryAfterSeconds?: number,
  ) {
    super(message, code, 429, retryAfterSeconds);
    this.name = "RateLimitedError";
  }
}

export class RealtimeConnectionLimitError extends AppError {
  constructor() {
    super(
      "Too many realtime connections for this identity",
      "REALTIME_CONNECTION_LIMIT",
      429,
    );
    this.name = "RealtimeConnectionLimitError";
  }
}

// ---------------------------------------------------------------------------
// 403 — Feature disabled (identity valid, tenant valid, feature not enabled)
// ---------------------------------------------------------------------------

/**
 * FeatureDisabledError — thrown when a tenant attempts to access a feature
 * that is not enabled in their institution configuration.
 *
 * The feature exists in the platform but is disabled for this tenant.
 * This is distinct from PERMISSION_DENIED (user lacks RBAC permission)
 * and INSTITUTION_SUSPENDED/ARCHIVED (tenant lifecycle blocks all access).
 */
export class FeatureDisabledError extends ForbiddenError {
  constructor(feature: string) {
    super(
      `Feature "${feature}" is not enabled for this institution`,
      "FEATURE_DISABLED",
    );
    this.name = "FeatureDisabledError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Academic Year Rollover conflicts
// ---------------------------------------------------------------------------

/**
 * RolloverAlreadyCompletedError — thrown when attempting to rollover
 * an academic year pair that has already been successfully completed.
 */
export class RolloverAlreadyCompletedError extends ConflictError {
  constructor() {
    super(
      "A rollover from this source year to this destination year has already been completed",
      "ROLLOVER_ALREADY_COMPLETED",
    );
    this.name = "RolloverAlreadyCompletedError";
  }
}

/**
 * RolloverDestinationNotReadyError — thrown when the destination year
 * is not eligible to receive a rollover (not upcoming, wrong institution,
 * missing terms, or invalid date range).
 */
export class RolloverDestinationNotReadyError extends ConflictError {
  constructor(message: string) {
    super(message, "ROLLOVER_DESTINATION_NOT_READY");
    this.name = "RolloverDestinationNotReadyError";
  }
}

/**
 * RolloverInvalidSourceError — thrown when the source year
 * is not eligible to be rolled over (not current, not active, etc.).
 */
export class RolloverInvalidSourceError extends ConflictError {
  constructor(message: string) {
    super(message, "ROLLOVER_INVALID_SOURCE");
    this.name = "RolloverInvalidSourceError";
  }
}

// ---------------------------------------------------------------------------
// 404/400/409 — Generic calendar events (Phase 4 Prompt 4)
// ---------------------------------------------------------------------------

/** Calendar event not found in the current institution (non-leaking). */
export class CalendarEventNotFoundError extends NotFoundError {
  constructor() {
    super("Calendar event not found", "CALENDAR_EVENT_NOT_FOUND");
    this.name = "CalendarEventNotFoundError";
  }
}

/** Invalid temporal payload: contradictory or incomplete mode fields. */
export class CalendarEventTemporalInvalidError extends BadRequestError {
  constructor(message = "Calendar event temporal data is invalid") {
    super(message, "CALENDAR_EVENT_TEMPORAL_INVALID");
    this.name = "CalendarEventTemporalInvalidError";
  }
}

/** Requested calendar range exceeds the bounded calendar window. */
export class CalendarEventRangeTooLargeError extends BadRequestError {
  constructor() {
    super(
      "Requested calendar range exceeds the maximum allowed window",
      "CALENDAR_EVENT_RANGE_TOO_LARGE",
    );
    this.name = "CalendarEventRangeTooLargeError";
  }
}

/**
 * Institution-local wall time does not exist in the institution timezone
 * (DST spring-forward gap). Deterministic rejection — never silently shifted.
 */
export class CalendarEventLocalTimeInvalidError extends BadRequestError {
  constructor() {
    super(
      "The submitted local time does not exist in the institution timezone",
      "CALENDAR_EVENT_LOCAL_TIME_INVALID",
    );
    this.name = "CalendarEventLocalTimeInvalidError";
  }
}

/**
 * Institution-local wall time is ambiguous in the institution timezone
 * (DST fall-back overlap). Deterministic rejection — never silently chosen.
 */
export class CalendarEventLocalTimeAmbiguousError extends BadRequestError {
  constructor() {
    super(
      "The submitted local time is ambiguous in the institution timezone",
      "CALENDAR_EVENT_LOCAL_TIME_AMBIGUOUS",
    );
    this.name = "CalendarEventLocalTimeAmbiguousError";
  }
}

/** Event academic associations are inconsistent (term/year/institution). */
export class CalendarEventAcademicAssociationError extends ConflictError {
  constructor(message: string) {
    super(message, "CALENDAR_EVENT_ACADEMIC_ASSOCIATION");
    this.name = "CalendarEventAcademicAssociationError";
  }
}

/** Event attached to a CLOSED academic year — historical events stay read-only. */
export class CalendarEventYearClosedError extends ConflictError {
  constructor() {
    super(
      "Events associated with a closed academic year cannot be modified",
      "CALENDAR_EVENT_YEAR_CLOSED",
    );
    this.name = "CalendarEventYearClosedError";
  }
}

/** Event temporal range falls outside the associated academic year. */
export class CalendarEventOutsideAcademicYearError extends ConflictError {
  constructor() {
    super(
      "Calendar event dates must fall within the associated academic year",
      "CALENDAR_EVENT_OUTSIDE_ACADEMIC_YEAR",
    );
    this.name = "CalendarEventOutsideAcademicYearError";
  }
}

/** Event temporal range falls outside the associated term. */
export class CalendarEventOutsideTermError extends ConflictError {
  constructor() {
    super(
      "Calendar event dates must fall within the associated term",
      "CALENDAR_EVENT_OUTSIDE_TERM",
    );
    this.name = "CalendarEventOutsideTermError";
  }
}

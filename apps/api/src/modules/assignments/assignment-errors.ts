import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors/app-errors.js";

export class AssignmentNotFoundError extends NotFoundError {
  constructor() { super("Assignment not found", "ASSIGNMENT_NOT_FOUND"); }
}
export class AssignmentInvalidStateError extends ConflictError {
  constructor() { super("Assignment is not in a valid state for this operation", "ASSIGNMENT_INVALID_STATE"); }
}
export class AssignmentSubmissionNotEligibleError extends ForbiddenError {
  constructor() { super("Student is not eligible to submit this assignment", "ASSIGNMENT_SUBMISSION_NOT_ELIGIBLE"); }
}
export class AssignmentSubmissionNotOpenError extends ConflictError {
  constructor() { super("Assignment submission is not open", "ASSIGNMENT_SUBMISSION_NOT_OPEN"); }
}
export class AssignmentSubmissionClosedError extends ConflictError {
  constructor() { super("Assignment submission is closed", "ASSIGNMENT_SUBMISSION_CLOSED"); }
}
export class AssignmentHasSubmissionsError extends ConflictError {
  constructor() { super("Assignment has submissions and cannot be deleted", "ASSIGNMENT_HAS_SUBMISSIONS"); }
}

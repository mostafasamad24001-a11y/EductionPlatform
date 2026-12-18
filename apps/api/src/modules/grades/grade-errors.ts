import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors/app-errors.js";

// ---------------------------------------------------------------------------
// 404 — Grades not-found errors
// ---------------------------------------------------------------------------

export class GradeOfferingNotFoundError extends NotFoundError {
  constructor() {
    super("Subject offering not found for grading", "GRADE_OFFERING_NOT_FOUND");
    this.name = "GradeOfferingNotFoundError";
  }
}

export class GradeItemNotFoundError extends NotFoundError {
  constructor() {
    super("Grade item not found", "GRADE_ITEM_NOT_FOUND");
    this.name = "GradeItemNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// 400 — Grades validation errors
// ---------------------------------------------------------------------------

export class GradeItemSourceInvalidError extends BadRequestError {
  constructor(message = "Grade item source is invalid") {
    super(message, "GRADE_ITEM_SOURCE_INVALID");
    this.name = "GradeItemSourceInvalidError";
  }
}

export class GradeValueInvalidError extends BadRequestError {
  constructor(message = "Grade value is invalid") {
    super(message, "GRADE_VALUE_INVALID");
    this.name = "GradeValueInvalidError";
  }
}

export class GradeEntryDuplicateError extends BadRequestError {
  constructor() {
    super("Duplicate grade entry in request", "GRADE_ENTRY_DUPLICATE");
    this.name = "GradeEntryDuplicateError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Grades conflict errors
// ---------------------------------------------------------------------------

export class GradeSyncSourceInvalidError extends ConflictError {
  constructor(message = "Sync source is invalid") {
    super(message, "GRADE_SYNC_SOURCE_INVALID");
    this.name = "GradeSyncSourceInvalidError";
  }
}

export class GradeSourceAlreadyLinkedError extends ConflictError {
  constructor() {
    super("Source assessment is already linked to a grade item", "GRADE_SOURCE_ALREADY_LINKED");
    this.name = "GradeSourceAlreadyLinkedError";
  }
}

export class GradeItemStateInvalidError extends ConflictError {
  constructor(message = "Grade item is in an invalid state for this operation") {
    super(message, "GRADE_ITEM_STATE_INVALID");
    this.name = "GradeItemStateInvalidError";
  }
}

export class GradeItemHasEntriesError extends ConflictError {
  constructor() {
    super("Grade item has grade entries and cannot be deleted", "GRADE_ITEM_HAS_ENTRIES");
    this.name = "GradeItemHasEntriesError";
  }
}

export class GradeItemFrozenError extends ConflictError {
  constructor() {
    super("Grade item is archived and frozen", "GRADE_ITEM_FROZEN");
    this.name = "GradeItemFrozenError";
  }
}

export class GradeItemLimitReachedError extends ConflictError {
  constructor() {
    super("Grade item limit reached for this offering", "GRADE_ITEM_LIMIT_REACHED");
    this.name = "GradeItemLimitReachedError";
  }
}

export class GradeEnrollmentNotEligibleError extends ConflictError {
  constructor() {
    super("Offering enrollment is not eligible for grading", "GRADE_ENROLLMENT_NOT_ELIGIBLE");
    this.name = "GradeEnrollmentNotEligibleError";
  }
}
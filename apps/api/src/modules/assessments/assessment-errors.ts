import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors/app-errors.js";

export class AssessmentNotFoundError extends NotFoundError {
  constructor() {
    super("Assessment not found", "ASSESSMENT_NOT_FOUND");
  }
}
export class AssessmentNotDeletableError extends ConflictError {
  constructor() {
    super("Assessment cannot be deleted in its current state", "ASSESSMENT_NOT_DELETABLE");
  }
}
export class AssessmentHasAttemptsError extends ConflictError {
  constructor() {
    super("Assessment has attempts and cannot be modified", "ASSESSMENT_HAS_ATTEMPTS");
  }
}
export class AssessmentInvalidStateError extends ConflictError {
  constructor() {
    super("Assessment is not in a valid state for this operation", "ASSESSMENT_INVALID_STATE");
  }
}
export class AssessmentInvalidDeadlineError extends ConflictError {
  constructor() {
    super("Assessment deadline configuration is invalid", "ASSESSMENT_INVALID_DEADLINE");
  }
}
export class AssessmentNotOpenError extends ConflictError {
  constructor() {
    super("Assessment is not open for attempts", "ASSESSMENT_NOT_OPEN");
  }
}
export class AssessmentClosedError extends ConflictError {
  constructor() {
    super("Assessment is closed", "ASSESSMENT_CLOSED");
  }
}
export class AssessmentNotEligibleError extends ForbiddenError {
  constructor() {
    super("Caller is not eligible to access this assessment", "ASSESSMENT_NOT_ELIGIBLE");
  }
}
export class AssessmentMaxAttemptsReachedError extends ConflictError {
  constructor() {
    super("Maximum number of attempts has been reached", "ASSESSMENT_MAX_ATTEMPTS_REACHED");
  }
}
export class AssessmentAttemptInProgressError extends ConflictError {
  constructor() {
    super("An attempt is already in progress for this assessment", "ASSESSMENT_ATTEMPT_IN_PROGRESS");
  }
}
export class AssessmentAttemptNotFoundError extends NotFoundError {
  constructor() {
    super("Assessment attempt not found", "ASSESSMENT_ATTEMPT_NOT_FOUND");
  }
}
export class AssessmentAttemptExpiredError extends ConflictError {
  constructor() {
    super("Assessment attempt has expired", "ASSESSMENT_ATTEMPT_EXPIRED");
  }
}
export class AssessmentAttemptAlreadySubmittedError extends ConflictError {
  constructor() {
    super("Assessment attempt is already submitted", "ASSESSMENT_ATTEMPT_ALREADY_SUBMITTED");
  }
}
export class AssessmentQuestionNotFoundError extends NotFoundError {
  constructor() {
    super("Assessment question not found", "ASSESSMENT_QUESTION_NOT_FOUND");
  }
}
export class AssessmentChoiceNotFoundError extends NotFoundError {
  constructor() {
    super("Assessment choice not found", "ASSESSMENT_CHOICE_NOT_FOUND");
  }
}
export class AssessmentAnswerInvalidError extends ConflictError {
  constructor(message = "Answer is invalid for its question") {
    super(message, "ASSESSMENT_ANSWER_INVALID");
  }
}
export class AssessmentInvalidQuestionTypeError extends ConflictError {
  constructor() {
    super("Question type does not support this operation", "ASSESSMENT_INVALID_QUESTION_TYPE");
  }
}
export class AssessmentQuestionCountExceededError extends ConflictError {
  constructor() {
    super("Maximum number of questions (100) exceeded", "ASSESSMENT_QUESTION_COUNT_EXCEEDED");
  }
}
export class AssessmentChoiceCountExceededError extends ConflictError {
  constructor() {
    super("Maximum number of choices (10) exceeded", "ASSESSMENT_CHOICE_COUNT_EXCEEDED");
  }
}
export class AssessmentChoiceMinCountError extends ConflictError {
  constructor() {
    super("Question must have at least 2 choices", "ASSESSMENT_CHOICE_MIN_COUNT");
  }
}
export class AssessmentConfigFrozenError extends ConflictError {
  constructor() {
    super("Assessment configuration is frozen because attempts exist", "ASSESSMENT_CONFIG_FROZEN");
  }
}
export class AssessmentAttemptDefinitionError extends ConflictError {
  constructor() {
    super("Duplicate attempt number for this student", "ASSESSMENT_DUPLICATE_ATTEMPT_NUMBER");
  }
}

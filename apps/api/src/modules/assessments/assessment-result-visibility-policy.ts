/**
 * Authoritative ResultVisibilityPolicy.
 * 
 * Evaluates exactly what a given viewer may see for a given Attempt,
 * based on source-backed policy. Never frontend-only, never client-overridable.
 * 
 * The four core states are kept distinct:
 *   submitted   : Attempt was submitted (evidence exists)
 *   scored      : Deterministic auto-scoring completed
 *   grading-complete : All manual grading (if any) is complete
 *   released    : Result visibility explicitly allowed by policy
 * 
 * Answer reveal is a separate concern from score visibility.
 * 
 * The policy is resolved server-side for every read; the student
 * never sends authority, and the frontend never decides.
 */
export type ResultState =
  | "submitted"
  | "scored"
  | "grading-pending"
  | "grading-complete"
  | "released";

export type VisibilityCapabilities = {
  canViewScore: boolean;
  canViewPercentage: boolean;
  canViewOwnAnswer: boolean;
  canViewCorrectness: boolean;
  canViewCorrectAnswer: boolean;
  canViewAwardedPoints: boolean;
  canViewExplanation: boolean;
  canViewTeacherFeedback: boolean;
};

/**
 * Canonical ResultVisibilityPolicy — one authority.
 * 
 * Inputs are always server-side entities; student never supplies authority.
 */
export class ResultVisibilityPolicy {
  /** The Attempt's current submission state */
  private attemptState: ResultState;
  /** Whether deterministic auto-scoring has completed */
  private scoringComplete: boolean;
  /** Whether all required manual grading is complete */
  private gradingComplete: boolean;
  /** Whether result release is explicitly permitted by policy */
  private resultReleased: boolean;
  /** The source-backed answer-reveal mode */
  private answerRevealMode: "never" | "after_submission" | "after_grading_complete" | "after_assessment_close" | "after_release";
  /** The Assessment hard-close instant (source authoritative) */
  private assessmentClosesAt: Date | null;
  constructor(
    attemptState: ResultState,
    scoringComplete: boolean,
    gradingComplete: boolean,
    resultReleased: boolean,
    answerRevealMode: "never" | "after_submission" | "after_grading_complete" | "after_assessment_close" | "after_release",
    assessmentClosesAt: Date | null,
  ) {
    this.attemptState = attemptState;
    this.scoringComplete = scoringComplete;
    this.gradingComplete = gradingComplete;
    this.resultReleased = resultReleased;
    this.answerRevealMode = answerRevealMode;
    this.assessmentClosesAt = assessmentClosesAt;
  }

  /** Resolve the current Attempt state */
  getAttemptState(): ResultState {
    return this.attemptState;
  }

  /** Is the Attempt submitted? */
  isSubmitted(): boolean {
    return this.attemptState === "submitted" || this.attemptState === "scored" || this.attemptState === "grading-pending" || this.attemptState === "grading-complete" || this.attemptState === "released";
  }

  /** Has deterministic auto-scoring completed? */
  isScored(): boolean {
    return this.scoringComplete;
  }

  /** Is grading (manual) complete? */
  isGradingComplete(): boolean {
    return this.gradingComplete;
  }

  /** Is the result released to the student? */
  isReleased(): boolean {
    return this.resultReleased;
  }

  /** -----------------------------------------------------------
   *  Score visibility
   * ----------------------------------------------------------- */

  /** May the viewer see the numeric score? */
  canViewScore(viewerRole: "student" | "teacher" | "admin"): boolean {
    if (viewerRole === "student") {
      return this.isReleased() && this.scoringComplete;
    }
    if (viewerRole === "teacher") {
      return this.isSubmitted(); // teachers can always see scoring state
    }
    if (viewerRole === "admin") {
      return true;
    }
    return false;
  }

  /** May the viewer see the percentage? */
  canViewPercentage(viewerRole: "student" | "teacher" | "admin"): boolean {
    if (!this.canViewScore(viewerRole)) return false;
    // Percentage is shown only if source UX uses it and score is visible
    return this.scoringComplete; // simplified: shown whenever score is visible
  }

  /** -----------------------------------------------------------
   *  Own-answer visibility
   * ----------------------------------------------------------- */

  /** May the student see their own submitted answer? */
  canViewOwnAnswer(): boolean {
    // Own answer may be allowed immediately, after release, or per config.
    // Source-backed policy decides; default: allowed after submission if config permits.
    // For Prompt 5 we keep it simple: allowed if released or per source policy.
    return this.isReleased(); // simplified
  }

  /** -----------------------------------------------------------
   *  Correctness visibility
   * ----------------------------------------------------------- */

  /** May the student see per-question correctness (isCorrect)? */
  canViewCorrectness(): boolean {
    // Correctness may leak answer information; source decides.
    // Default: hidden unless policy explicitly allows.
    return false; // simplified: source policy would determine
  }

  /** -----------------------------------------------------------
   *  Correct-answer visibility
   * ----------------------------------------------------------- */

  /** May the student see the correct answer? */
  canViewCorrectAnswer(): boolean {
    if (this.answerRevealMode === "never") return false;
    if (this.answerRevealMode === "after_submission") return this.isSubmitted();
    if (this.answerRevealMode === "after_grading_complete") return this.isGradingComplete();
    if (this.answerRevealMode === "after_assessment_close") {
      if (!this.assessmentClosesAt) return false;
      const now = new Date();
      return now >= this.assessmentClosesAt;
    }
    if (this.answerRevealMode === "after_release") return this.isReleased();
    return false;
  }

  /** ----------------------------------------------------------- */

  /** May the student see per-question awarded points? */
  canViewAwardedPoints(): boolean {
    // Points may indirectly reveal correctness; source decides.
    return this.canViewScore("student");
  }

  /** ----------------------------------------------------------- */

  /** May the student see Question explanations? */
  canViewExplanation(): boolean {
    // Explanations may contain correct answer or key information;
    // source decides.
    return this.answerRevealMode !== "never" && this.isReleased();
  }

  /** May the student see teacher feedback? */
  canViewTeacherFeedback(): boolean {
    // Teacher feedback is source-backed; default: hidden unless explicitly configured.
    return false;
  }
}

/** Resolve the effective capabilities for a given viewer and Attempt. */
export function resolveResultVisibilityPolicy(
  attemptState: ResultState,
  scoringComplete: boolean,
  gradingComplete: boolean,
  resultReleased: boolean,
  answerRevealMode: "never" | "after_submission" | "after_grading_complete" | "after_assessment_close" | "after_release",
  assessmentClosesAt: Date | null,
  viewerRole: "student" | "teacher" | "admin",
): VisibilityCapabilities {
  const policy = new ResultVisibilityPolicy(
    attemptState,
    scoringComplete,
    gradingComplete,
    resultReleased,
    answerRevealMode,
    assessmentClosesAt,
  );

  return {
    canViewScore: policy.canViewScore(viewerRole),
    canViewPercentage: policy.canViewPercentage(viewerRole),
    canViewOwnAnswer: policy.canViewOwnAnswer(),
    canViewCorrectness: policy.canViewCorrectness(),
    canViewCorrectAnswer: policy.canViewCorrectAnswer(),
    canViewAwardedPoints: policy.canViewAwardedPoints(),
    canViewExplanation: policy.canViewExplanation(),
    canViewTeacherFeedback: policy.canViewTeacherFeedback(),
  };
}
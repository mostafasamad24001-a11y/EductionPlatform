/**
 * Score / percentage arithmetic helpers.
 *
 * All internal scoring uses integer hundredths to avoid floating-point drift.
 * Wire format is JSON number with 2-decimal precision.
 */

export function toHundredths(value: number): number {
  return Math.round(value * 100);
}

export function fromHundredths(hundredths: number): number {
  return Math.round(hundredths) / 100;
}

export function percentage(score: number, maxScore: number): number {
  if (maxScore <= 0) return 0;
  return Math.round((score / maxScore) * 10000) / 100;
}

/**
 * Authoritative Question-type grading registry.
 * Classifies every actual Question Type as AUTO, MANUAL, or UNSUPPORTED.
 * Maintained against the Master Architecture; do not duplicate switch statements
 * across multiple services.
 */
export type QuestionGradingMode = "AUTO" | "MANUAL" | "UNSUPPORTED";

/**
 * Per-response scoring facts produced by the canonical scorer.
 * These are server-owned; student/client must never submit isCorrect/awardedPoints.
 */
export interface PerResponseScore {
  /** The Question identity as bound to the Attempt at start */
  questionId: string;
  /** Grading mode for this Question Type */
  mode: QuestionGradingMode;
  /** Correctness where meaningful (e.g. single-choice: isCorrect true/false) */
  correctness: boolean | null;
  /** Awarded points for this response (0 <= awarded <= max) */
  awardedPoints: number;
  /** Maximum points for this Question placement in the bound definition */
  maxPoints: number;
  /** Whether this response is pending manual grading */
  isManualPending: boolean;
  /** Source-backed reason if not auto-graded (e.g. "manual_judgment_required") */
  manualReason: string | null;
}

/**
 * Authoritative Attempt scoring facts.
 * These are produced by the canonical scoring engine at finalization.
 * They must not be recomputed from current mutable Question Bank data.
 */
export interface AttemptScoreFacts {
  /** Total awarded points across all Responses */
  totalAwarded: number;
  /** Total maximum possible points from the bound definition */
  totalMax: number;
  /** Grade V1 integration record ID if integrated, else null */
  gradeRecordId: string | null;
  /** Grading completion state */
  gradingState: "complete" | "partial" | "pending_manual";
  /** Whether any Responses require manual grading */
  hasManualPending: boolean;
  /** Per-response scoring facts */
  perResponse: PerResponseScore[];
  /** Source-backed unanswered semantics applied */
  unansweredSemanticsApplied: boolean;
}

/**
 * Result visibility boundary for Student DTO.
 * Determines what the student may see after finalization.
 */
export type StudentResultVisibility =
  | "score_only"
  | "score_with_own_answers"
  | "score_with_correct_answers"
  | "full_result";

export interface BoundQuestionSemantics {
  questionType: string;
  points: number;
  correctChoiceIds: readonly string[];
  correctBoolean: boolean | null;
}

export interface AttemptResponse {
  selectedChoiceIds: readonly string[];
  booleanAnswer: boolean | null;
}

/** Canonical scoring for the question types persisted by the assessment schema. */
export class AssessmentScoringEngine {
  constructor(
    private readonly questionSemantics: ReadonlyMap<string, BoundQuestionSemantics>,
    private readonly finalResponses: ReadonlyMap<string, AttemptResponse>,
  ) {}

  classifyQuestionType(questionType: string): QuestionGradingMode {
    if (
      questionType === "single_choice" ||
      questionType === "multiple_choice" ||
      questionType === "true_false"
    ) {
      return "AUTO";
    }
    return "UNSUPPORTED";
  }

  scoreResponse(questionId: string): PerResponseScore {
    const question = this.questionSemantics.get(questionId);
    if (!question) throw new Error("Assessment question scoring data is missing");

    const mode = this.classifyQuestionType(question.questionType);
    const maxPoints = this._maxPointsForQuestion(questionId);
    if (mode === "UNSUPPORTED") {
      return {
        questionId,
        mode,
        correctness: null,
        awardedPoints: 0,
        maxPoints,
        isManualPending: true,
        manualReason: "question_type_not_supported_for_auto_grading",
      };
    }

    const response = this.finalResponses.get(questionId);
    if (
      !response ||
      (question.questionType === "true_false" && response.booleanAnswer === null) ||
      (question.questionType !== "true_false" && response.selectedChoiceIds.length === 0)
    ) {
      return this.applyUnansweredSemantics(questionId);
    }

    let correctness: boolean;
    if (question.questionType === "true_false") {
      correctness = response.booleanAnswer === question.correctBoolean;
    } else {
      const selected = new Set(response.selectedChoiceIds);
      const correct = new Set(question.correctChoiceIds);
      correctness =
        selected.size === response.selectedChoiceIds.length &&
        selected.size === correct.size &&
        [...selected].every((choiceId) => correct.has(choiceId));
    }

    return {
      questionId,
      mode: "AUTO",
      correctness,
      awardedPoints: correctness ? maxPoints : 0,
      maxPoints,
      isManualPending: false,
      manualReason: null,
    };
  }

  scoreAttempt(questionIds: readonly string[]): AttemptScoreFacts {
    const perResponse = questionIds.map((questionId) => this.scoreResponse(questionId));
    const hasManualPending = perResponse.some((score) => score.isManualPending);
    return {
      totalAwarded: perResponse.reduce((sum, score) => sum + score.awardedPoints, 0),
      totalMax: perResponse.reduce((sum, score) => sum + score.maxPoints, 0),
      gradeRecordId: null,
      gradingState: hasManualPending ? "pending_manual" : "complete",
      hasManualPending,
      perResponse,
      unansweredSemanticsApplied: perResponse.some(
        (score) => score.manualReason === "unanswered",
      ),
    };
  }

  applyUnansweredSemantics(questionId: string): PerResponseScore {
    return {
      questionId,
      mode: "AUTO",
      correctness: null,
      awardedPoints: 0,
      maxPoints: this._maxPointsForQuestion(questionId),
      isManualPending: false,
      manualReason: "unanswered",
    };
  }

  private _maxPointsForQuestion(questionId: string): number {
    const question = this.questionSemantics.get(questionId);
    if (!question || !Number.isFinite(question.points) || question.points < 0) {
      throw new Error("Assessment question points are invalid");
    }
    return fromHundredths(toHundredths(question.points));
  }
}

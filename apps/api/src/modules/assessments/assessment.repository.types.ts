export interface OfferingSummaryRow extends Record<string, unknown> {
  offering_id: string;
  offering_institution_id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string | null;
  cohort_id: string;
  cohort_name: string;
  term_id: string;
  term_name: string;
  year_id: string;
  year_name: string;
  offering_status: string;
  subject_status: string;
  term_status: string;
  year_status: string;
  cohort_status: string;
}

export interface AssessmentRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  title: string;
  instructions: string | null;
  status: "draft" | "published" | "archived";
  opens_at: Date | null;
  due_at: Date | null;
  closes_at: Date | null;
  time_limit_minutes: number | null;
  max_attempts: number;
  shuffle_questions: boolean;
  created_by_membership_id: string;
  updated_by_membership_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface AttemptRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  assessment_id: string;
  offering_enrollment_id: string;
  attempt_number: number;
  status: "in_progress" | "submitted";
  started_at: Date;
  expires_at: Date | null;
  submitted_at: Date | null;
  question_order: string[];
  score: string | null;
  max_score: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface IdentitySummaryRow extends Record<string, unknown> {
  membership_id: string;
  display_name: string | null;
  avatar_url: string | null;
}

export function isOfferingChainActive(row: OfferingSummaryRow): boolean {
  return (
    row.offering_status === "active" &&
    row.subject_status === "active" &&
    row.term_status === "active" &&
    row.year_status === "active" &&
    row.cohort_status === "active"
  );
}

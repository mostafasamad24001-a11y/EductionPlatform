import type {
  ManagerAssessmentAvailability,
  StudentAssessmentAvailability,
} from "@education-template/shared";
import { AssessmentInvalidDeadlineError } from "./assessment-errors.js";

export function toDate(value: string | null | undefined): Date | null | undefined {
  return value === undefined ? undefined : value === null ? null : new Date(value);
}

export function iso(value: Date | string | null): string | null {
  return value === null
    ? null
    : value instanceof Date
      ? value.toISOString()
      : new Date(value).toISOString();
}

export function validateDeadlines(
  opensAt: Date | null,
  dueAt: Date | null,
  closesAt: Date | null,
): void {
  if (
    (opensAt && dueAt && opensAt > dueAt) ||
    (dueAt && closesAt && dueAt > closesAt) ||
    (opensAt && closesAt && opensAt >= closesAt)
  ) {
    throw new AssessmentInvalidDeadlineError();
  }
}

export function managerAssessmentAvailability(
  status: "draft" | "published" | "archived",
  opensAt: Date | null,
  closesAt: Date | null,
  now: Date,
): ManagerAssessmentAvailability {
  if (status === "draft") return "draft";
  if (status === "archived") return "archived";
  if (opensAt && now < opensAt) return "not_open";
  if (closesAt && now >= closesAt) return "closed";
  return "open";
}

export function studentAssessmentAvailability(
  status: "draft" | "published" | "archived",
  opensAt: Date | null,
  closesAt: Date | null,
  now: Date,
): StudentAssessmentAvailability {
  if (status === "archived") return "archived";
  if (opensAt && now < opensAt) return "not_open";
  if (closesAt && now >= closesAt) return "closed";
  return "open";
}

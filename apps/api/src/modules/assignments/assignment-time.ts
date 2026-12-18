import type { AssignmentAvailability, AssignmentStatus } from "@education-template/shared";
import { AssignmentInvalidStateError } from "./assignment-errors.js";
import { toDate, iso } from "../../lib/timezone.js";

export { toDate, iso };

export function validateDeadlines(opensAt: Date | null, dueAt: Date | null, closesAt: Date | null): void {
  if ((opensAt && dueAt && opensAt > dueAt) || (dueAt && closesAt && dueAt > closesAt) ||
    (opensAt && closesAt && opensAt >= closesAt)) throw new AssignmentInvalidStateError();
}
export function assignmentAvailability(status: AssignmentStatus, opensAt: Date | null,
  dueAt: Date | null, closesAt: Date | null, now: Date): AssignmentAvailability {
  if (status === "draft") return "draft";
  if (status === "archived") return "archived";
  if (opensAt && now < opensAt) return "not_open";
  if (closesAt && now >= closesAt) return "closed";
  if (dueAt && now > dueAt) return "late";
  return "open";
}

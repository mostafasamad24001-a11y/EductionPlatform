import { ConflictError, NotFoundError } from "../../lib/errors/app-errors.js";

export class AttendanceSessionNotFoundError extends NotFoundError {
  constructor() {
    super("Attendance session not found", "ATTENDANCE_SESSION_NOT_FOUND");
    this.name = "AttendanceSessionNotFoundError";
  }
}

export class AttendanceSessionCancelledError extends ConflictError {
  constructor() {
    super("Attendance cannot be changed for a cancelled session", "ATTENDANCE_SESSION_CANCELLED");
    this.name = "AttendanceSessionCancelledError";
  }
}

export class AttendanceEnrollmentNotEligibleError extends ConflictError {
  constructor() {
    super("Attendance enrollment is not eligible", "ATTENDANCE_ENROLLMENT_NOT_ELIGIBLE");
    this.name = "AttendanceEnrollmentNotEligibleError";
  }
}

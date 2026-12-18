import { ApiClientError } from "@/lib/api-client";
import type attendanceResources from "../localization/resources/en/attendance.json";

type AttendanceCopyKey = keyof typeof attendanceResources;

export function mapAttendanceError(error: unknown): AttendanceCopyKey {
  if (error instanceof ApiClientError) {
    if (error.code === "ATTENDANCE_SESSION_NOT_FOUND") return "error.sessionNotFound";
    if (error.code === "ATTENDANCE_SESSION_CANCELLED") return "error.sessionCancelled";
    if (error.code === "ATTENDANCE_ENROLLMENT_NOT_ELIGIBLE") return "error.enrollmentNotEligible";
    if (error.code === "PERMISSION_DENIED") return "error.permission";
  }
  return "error.default";
}

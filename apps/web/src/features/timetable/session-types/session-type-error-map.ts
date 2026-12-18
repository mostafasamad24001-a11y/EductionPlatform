import { ApiClientError } from "@/lib/api-client";

export function mapSessionTypeError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === "SESSION_TYPE_NAME_DUPLICATE") return "A session type with this name already exists.";
    if (error.code === "SESSION_TYPE_CODE_DUPLICATE") return "A session type with this code already exists.";
    if (error.code === "SESSION_TYPE_NOT_FOUND") return "This session type is no longer available.";
  }
  return "The session type could not be saved.";
}

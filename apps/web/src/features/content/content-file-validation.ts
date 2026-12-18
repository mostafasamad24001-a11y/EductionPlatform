import { ALLOWED_MIME_TYPES } from "@education-template/shared";

export const MAX_CONTENT_FILE_BYTES = 50 * 1024 * 1024;

export type ContentFileValidationIssue =
  | "empty"
  | "too_large"
  | "type_not_allowed"
  | "invalid_name";

const CONTENT_FILE_VALIDATION_MESSAGE_KEYS = {
  empty: "management.fileEmpty",
  too_large: "management.fileTooLarge",
  type_not_allowed: "management.fileTypeNotAllowed",
  invalid_name: "management.fileNameNotAllowed",
} as const;

export function contentFileValidationMessageKey(
  issue: ContentFileValidationIssue,
) {
  return CONTENT_FILE_VALIDATION_MESSAGE_KEYS[issue];
}

export function validateContentAttachmentFile(
  file: File,
): ContentFileValidationIssue | null {
  if (file.size < 1) return "empty";
  if (file.size > MAX_CONTENT_FILE_BYTES) return "too_large";
  if (
    !ALLOWED_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_MIME_TYPES)[number],
    )
  ) {
    return "type_not_allowed";
  }
  if (!file.name.trim() || file.name.length > 255) return "invalid_name";
  return null;
}

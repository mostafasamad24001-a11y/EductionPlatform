import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form";
import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";
import { userFacingErrorMessage } from "@/lib/user-facing-error";

export interface ValidationDetail {
  readonly path: string;
  readonly message: string;
}

const MAX_DETAILS = 50;

/**
 * Extract `{path, message}` pairs from a server error envelope's `details`.
 * Tolerates malformed payloads (non-arrays, junk entries) and caps volume so a
 * hostile or buggy payload cannot flood the UI. Only string path/message pairs
 * survive.
 */
export function parseValidationDetails(details: unknown): ValidationDetail[] {
  if (!Array.isArray(details)) return [];
  const parsed: ValidationDetail[] = [];
  for (const entry of details) {
    if (parsed.length >= MAX_DETAILS) break;
    if (entry !== null && typeof entry === "object") {
      const { path, message } = entry as { path?: unknown; message?: unknown };
      if (
        typeof path === "string" &&
        typeof message === "string" &&
        path.length > 0 &&
        message.length > 0
      ) {
        parsed.push({ path, message });
      }
    }
  }
  return parsed;
}

/**
 * Reduce envelope details to form-field errors, keeping only paths in the
 * caller's allowlist (first dotted segment). Arbitrary paths never reach
 * `setError`, so a server/detail mismatch cannot write to unexpected fields.
 */
export function fieldErrorsFromDetails(
  details: unknown,
  allowedFields?: readonly string[],
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const detail of parseValidationDetails(details)) {
    const field = detail.path.split(".")[0] ?? "";
    if (!field) continue;
    if (allowedFields && !allowedFields.includes(field)) continue;
    if (!(field in fieldErrors)) fieldErrors[field] = detail.message;
  }
  return fieldErrors;
}

export type SubmitErrorResolution =
  | { readonly kind: "fields"; readonly fieldErrors: Record<string, string>; readonly formMessage: string | null }
  | { readonly kind: "form"; readonly message: string };

type FormErrorKey =
  | "network"
  | "invalid"
  | "fieldRequired"
  | "fieldInvalid"
  | "fieldDuplicate"
  | "sessionExpired"
  | "forbidden"
  | "notFound"
  | "conflict"
  | "rateLimit"
  | "server"
  | "unexpected";

function commonMessage(key: FormErrorKey): string {
  switch (key) {
    case "network": return i18n.t("common:formErrors.network");
    case "invalid": return i18n.t("common:formErrors.invalid");
    case "fieldRequired": return i18n.t("common:formErrors.fieldRequired");
    case "fieldInvalid": return i18n.t("common:formErrors.fieldInvalid");
    case "fieldDuplicate": return i18n.t("common:formErrors.fieldDuplicate");
    case "sessionExpired": return i18n.t("common:formErrors.sessionExpired");
    case "forbidden": return i18n.t("common:formErrors.forbidden");
    case "notFound": return i18n.t("common:formErrors.notFound");
    case "conflict": return i18n.t("common:formErrors.conflict");
    case "rateLimit": return i18n.t("common:formErrors.rateLimit");
    case "server": return i18n.t("common:formErrors.server");
    case "unexpected": return i18n.t("common:formErrors.unexpected");
  }
}

function messageForStatus(error: ApiClientError): string {
  return userFacingErrorMessage(error);
}

/**
 * Classify a thrown submission error into field-level server errors and/or a
 * form-level message. VALIDATION_ERROR envelopes become field errors (filtered
 * through the allowlist); everything else becomes one safe form-level message.
 * Never re-throws and never surfaces stack traces or raw payloads.
 */
export function resolveSubmitError(
  error: unknown,
  allowedFields?: readonly string[],
): SubmitErrorResolution {
  if (error instanceof ApiClientError) {
    if (error.code === "VALIDATION_ERROR") {
      const fieldErrors = fieldErrorsFromDetails(error.details, allowedFields);
      if (Object.keys(fieldErrors).length > 0) {
        const localizedFieldErrors = Object.fromEntries(
          Object.entries(fieldErrors).map(([field, message]) => [
            field,
            /required/i.test(message)
              ? commonMessage("fieldRequired")
              : /already exists|already in use|duplicate/i.test(message)
                ? commonMessage("fieldDuplicate")
                : commonMessage("fieldInvalid"),
          ]),
        );
        return { kind: "fields", fieldErrors: localizedFieldErrors, formMessage: null };
      }
      return { kind: "form", message: commonMessage("invalid") };
    }
    return { kind: "form", message: messageForStatus(error) };
  }
  if (
    error instanceof Error &&
    (error.message.includes("Failed to fetch") ||
      error.message.includes("NetworkError") ||
      error.name === "TypeError")
  ) {
    return { kind: "form", message: commonMessage("network") };
  }
  return { kind: "form", message: commonMessage("unexpected") };
}

/**
 * Apply a submission error to the form: field errors via `setError`, the rest
 * as a single `root` message rendered by `<FormAlert />`. Returns the
 * resolution so callers can focus/scroll as needed.
 */
export function applySubmitError<TFieldValues extends FieldValues>(
  form: UseFormReturn<TFieldValues, unknown, unknown>,
  error: unknown,
  allowedFields?: readonly string[],
): SubmitErrorResolution {
  const resolution = resolveSubmitError(error, allowedFields);
  if (resolution.kind === "fields") {
    let firstField: string | null = null;
    for (const [field, message] of Object.entries(resolution.fieldErrors)) {
      form.setError(field as FieldPath<TFieldValues>, { type: "server", message });
      firstField ??= field;
    }
    if (resolution.formMessage) {
      form.setError("root", { type: "server", message: resolution.formMessage });
    }
    if (firstField) void form.setFocus(firstField as FieldPath<TFieldValues>);
  } else {
    form.setError("root", { type: "server", message: resolution.message });
  }
  return resolution;
}

/** Set the form-level (`root`) message â€” used for domain-specific error maps. */
export function setFormRootMessage<TFieldValues extends FieldValues>(
  form: UseFormReturn<TFieldValues, unknown, unknown>,
  message: string,
): void {
  form.setError("root", { type: "server", message });
}

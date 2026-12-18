import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";

/**
 * Maps transport failures to safe, localized copy. Never render Error.message
 * from a request directly; server messages may contain implementation detail.
 */
export function userFacingErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    switch (error.status) {
      case 401:
        return i18n.t("common:formErrors.sessionExpired");
      case 403:
        return i18n.t("common:formErrors.forbidden");
      case 404:
        return i18n.t("common:formErrors.notFound");
      case 409:
        return i18n.t("common:formErrors.conflict");
      case 422:
        return i18n.t("common:formErrors.invalid");
      case 429:
        if (error.retryAfterSeconds !== undefined) {
          return i18n.t("common:formErrors.rateLimitForSeconds", {
            seconds: error.retryAfterSeconds,
          });
        }
        return i18n.t("common:formErrors.rateLimit");
      default:
        return error.status >= 500
          ? i18n.t("common:formErrors.server")
          : i18n.t("common:formErrors.unexpected");
    }
  }

  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      (error.name === "NetworkError" || error.name === "TimeoutError"))
  ) {
    return i18n.t("common:formErrors.network");
  }

  return i18n.t("common:formErrors.unexpected");
}

import {
  REFRESHABLE_AUTH_ERROR_CODES,
} from "@education-template/shared";
import { getAccessToken } from "./auth-token";
import { API_BASE_URL, resolveApiBaseUrl, resolveApiRequestUrl } from "./api-base";
import { csrfHeaders } from "./csrf";
import { refreshCurrentSessionOnce } from "./session-refresh";
import i18n from "@/features/localization/i18n";

/** Read-only API origin, shared with the realtime transport. */
export { API_BASE_URL as apiBaseUrl };
export { resolveApiBaseUrl };

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE" | "PUT";

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    retryAfter?: number;
    requestId?: string;
  };
}

interface ApiSuccessBody<T> {
  success: true;
  data: T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (
    !isRecord(value) ||
    !hasOwn(value, "success") ||
    value.success !== false ||
    !hasOwn(value, "error") ||
    !isRecord(value.error)
  ) {
    return false;
  }
  return (
    hasOwn(value.error, "code") &&
    typeof value.error.code === "string" &&
    value.error.code.trim().length > 0 &&
    hasOwn(value.error, "message") &&
    typeof value.error.message === "string" &&
    value.error.message.trim().length > 0 &&
    (!hasOwn(value.error, "requestId") ||
      typeof value.error.requestId === "string") &&
    (!hasOwn(value.error, "retryAfter") ||
      (typeof value.error.retryAfter === "number" &&
        Number.isInteger(value.error.retryAfter) &&
        value.error.retryAfter >= 1))
  );
}

function isApiSuccessBody<T>(value: unknown): value is ApiSuccessBody<T> {
  return (
    isRecord(value) &&
    hasOwn(value, "success") &&
    value.success === true &&
    hasOwn(value, "data")
  );
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;
  readonly retryAfterSeconds?: number;
  readonly requestId?: string;

  constructor(
    status: number,
    body: ApiErrorBody["error"],
    retryAfterSeconds?: number,
  ) {
    super(body.message);
    this.name = "ApiClientError";
    this.code = body.code;
    this.status = status;
    this.details = body.details;
    this.requestId = body.requestId;
    const retryAfter = retryAfterSeconds ?? body.retryAfter;
    this.retryAfterSeconds =
      status === 429 &&
      typeof retryAfter === "number" &&
      Number.isFinite(retryAfter) &&
      retryAfter >= 0
        ? Math.min(Math.ceil(retryAfter), 86_400)
        : undefined;
  }
}

function parseRetryAfterSeconds(
  header: string | null,
  bodyValue: number | undefined,
): number | undefined {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.ceil(seconds), 86_400);
    }
    const retryAt = Date.parse(header);
    if (Number.isFinite(retryAt)) {
      return Math.min(
        Math.max(Math.ceil((retryAt - Date.now()) / 1_000), 0),
        86_400,
      );
    }
  }
  return bodyValue;
}

/**
 * Paths that must never trigger a refresh: refreshing the refresh endpoint
 * (or a logout that is already ending the session) would recurse or revive
 * a revoked session.
 */
function isRefreshExcluded(path: string): boolean {
  return path === "/auth/refresh" || path === "/auth/logout";
}

function isRefreshable(error: unknown): error is ApiClientError {
  return (
    error instanceof ApiClientError &&
    error.status === 401 &&
    REFRESHABLE_AUTH_ERROR_CODES.includes(error.code)
  );
}

async function sendRaw(path: string, options: RequestOptions): Promise<Response> {
  const { method = "GET", body, headers = {}, signal } = options;

  // Obtain current access token at request time
  const accessToken = await getAccessToken();

  const authHeaders: Record<string, string> = {};
  if (accessToken) {
    authHeaders["Authorization"] = `Bearer ${accessToken}`;
  }

  // Double-submit CSRF: echo the readable cookie on mutating requests.
  const csrf = method === "GET" ? {} : csrfHeaders();

  const requestUrl = resolveApiRequestUrl(path, API_BASE_URL);
  const response = await fetch(requestUrl, {
    method,
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...csrf,
      ...authHeaders,
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });
  return response;
}

async function send<T>(path: string, options: RequestOptions): Promise<T> {
  const response = await sendRaw(path, options);
  // 204 No Content carries no JSON body — treat as success with no payload.
  if (response.status === 204) {
    return undefined as T;
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiClientError(response.status, {
      code: "INVALID_API_RESPONSE",
      message: i18n.t("common:formErrors.server"),
    });
  }

  if (isApiErrorBody(result)) {
    throw new ApiClientError(
      response.status,
      result.error,
      parseRetryAfterSeconds(
        response.headers?.get?.("Retry-After") ?? null,
        typeof result.error.retryAfter === "number"
          ? result.error.retryAfter
          : undefined,
      ),
    );
  }

  if (isApiSuccessBody<T>(result)) {
    if (!response.ok) {
      throw new ApiClientError(response.status, {
        code: "INVALID_API_RESPONSE",
        message: i18n.t("common:formErrors.server"),
      });
    }
    return result.data;
  }

  throw new ApiClientError(response.status, {
    code: "INVALID_API_RESPONSE",
    message: i18n.t("common:formErrors.server"),
  });
}

async function sendDownload(
  path: string,
  options: RequestOptions,
): Promise<{ blob: Blob; contentDisposition: string | null }> {
  const response = await sendRaw(path, options);
  if (!response.ok) {
    let result: unknown;
    try {
      result = await response.json();
    } catch {
      result = undefined;
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "success" in result &&
      result.success === false &&
      "error" in result &&
      typeof result.error === "object" &&
      result.error !== null &&
      "code" in result.error &&
      "message" in result.error &&
      typeof result.error.code === "string" &&
      typeof result.error.message === "string"
    ) {
      throw new ApiClientError(response.status, {
        code: result.error.code,
        message: result.error.message,
        details: "details" in result.error ? result.error.details : undefined,
        requestId:
          "requestId" in result.error &&
          typeof result.error.requestId === "string"
            ? result.error.requestId
            : undefined,
        retryAfter:
          "retryAfter" in result.error &&
          typeof result.error.retryAfter === "number"
            ? result.error.retryAfter
            : undefined,
      }, parseRetryAfterSeconds(
        response.headers?.get?.("Retry-After") ?? null,
        "retryAfter" in result.error &&
          typeof result.error.retryAfter === "number"
          ? result.error.retryAfter
          : undefined,
      ));
    }
    throw new ApiClientError(response.status, {
      code: "REQUEST_FAILED",
      message: i18n.t("common:downloadError"),
    }, parseRetryAfterSeconds(
      response.headers?.get?.("Retry-After") ?? null,
      undefined,
    ));
  }

  return {
    blob: await response.blob(),
    contentDisposition: response.headers.get("Content-Disposition"),
  };
}

/**
 * Lightweight API client.
 *
 * Responsibilities:
 * - Configurable base URL
 * - JSON request/response handling
 * - Typed generic responses
 * - Structured error handling via ApiClientError
 * - AbortSignal support
 * - Bearer token injection via getAccessToken()
 * - Cookie credentials + CSRF double-submit on mutating requests
 * - Provider-aware single-flight refresh and at most one safe GET retry on
 *   auth-expiry 401s
 *
 * Token freshness:
 * - getAccessToken() is called at request time (not captured in a closure)
 * - The configured auth provider refreshes the session during the app
 *   lifecycle; each API request uses the current in-memory access token
 *
 * Refresh policy (PHASE 2 PROMPT 5):
 * - Only a 401 carrying REFRESHABLE_AUTH_ERROR_CODES triggers a refresh.
 * - 403 (authorization), 429 (rate limit) and 5xx never trigger one.
 * - A successful refresh retries safe GET requests at most once.
 * - State-changing requests are never replayed automatically after a 401.
 * - Concurrent 401s share one rotation (session-refresh single flight).
 *
 * This file must NOT grow to contain feature-specific API calls.
 * Feature API functions belong in their respective feature modules.
 */
export async function apiClient<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  try {
    return await send<T>(path, options);
  } catch (error) {
    if (!isRefreshable(error) || isRefreshExcluded(path)) {
      throw error;
    }

    const refreshed = await refreshCurrentSessionOnce();
    if (!refreshed) {
      throw error;
    }

    // A 401 can refresh the session for the next user action, but replaying a
    // state-changing request could duplicate work if the server's outcome is
    // uncertain. Only safe reads are retried automatically.
    if ((options.method ?? "GET") !== "GET") {
      throw error;
    }

    return send<T>(path, options);
  }
}

/**
 * Authenticated binary download helper. It shares the API client's token,
 * cookie, abort, and single-refresh behavior without caching the returned file.
 */
export async function apiDownload(
  path: string,
  options: Pick<RequestOptions, "signal" | "headers"> = {},
): Promise<{ blob: Blob; contentDisposition: string | null }> {
  try {
    return await sendDownload(path, options);
  } catch (error) {
    if (!isRefreshable(error) || isRefreshExcluded(path)) {
      throw error;
    }

    const refreshed = await refreshCurrentSessionOnce();
    if (!refreshed) {
      throw error;
    }

    return sendDownload(path, options);
  }
}

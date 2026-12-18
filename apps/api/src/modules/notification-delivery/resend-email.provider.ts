import { z } from "zod";
import type {
  ChannelProvider,
  DeliveryRequest,
  ProviderOutcome,
} from "./notification-delivery.types.js";
import type { ResendEmailProviderConfig } from "./email-provider-config.js";

const API_BASE_URL = "https://api.resend.com";
const MAX_BATCH_SIZE = 100;
const emailAddressSchema = z.string().email();

interface ResendEmailPayload {
  from: string;
  to: string[];
  subject: string;
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function providerErrorName(value: unknown): string | null {
  if (!isRecord(value)) return null;
  return typeof value["name"] === "string" ? value["name"] : null;
}

function messageId(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const id = value["id"];
  return typeof id === "string" && id.length > 0 && id.length <= 255 ? id : null;
}

function batchMessageIds(value: unknown): string[] | null {
  if (!isRecord(value) || !Array.isArray(value["data"])) return null;
  const ids = value["data"].map(messageId);
  if (ids.some((id) => id === null)) return null;
  return ids as string[];
}

export function parseRetryAfterMs(
  value: string | null,
  nowMs = Date.now(),
): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const dateMs = Date.parse(value);
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - nowMs) : undefined;
}

function retryableFailure(
  errorCode = "email_provider_temporary_failure",
  retryAfterMs?: number,
): ProviderOutcome {
  return {
    status: "failed",
    errorCode,
    retryable: true,
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  };
}

function permanentFailure(errorCode = "email_provider_permanent_failure"): ProviderOutcome {
  return { status: "failed", errorCode, retryable: false };
}

function classifyProviderError(
  status: number,
  body: unknown,
  retryAfterHeader: string | null,
  nowMs: number,
): ProviderOutcome {
  const name = providerErrorName(body);
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader, nowMs);

  if (
    status === 429 &&
    (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded")
  ) {
    return permanentFailure("email_provider_quota_exceeded");
  }
  if (status === 429 || (status === 409 && name === "concurrent_idempotent_requests")) {
    return retryableFailure("rate_limited", retryAfterMs);
  }
  if (status >= 500) {
    return retryableFailure("email_provider_temporary_failure", retryAfterMs);
  }
  if (status === 401 || status === 403) {
    return permanentFailure("email_provider_configuration_failure");
  }
  return permanentFailure();
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

function validateRequest(request: DeliveryRequest): ProviderOutcome | null {
  if (
    !request.content.title ||
    Array.from(request.content.title).length > 255 ||
    /[\r\n]/.test(request.content.title) ||
    !request.content.body
  ) {
    return permanentFailure("email_provider_invalid_content");
  }
  if (
    request.destinations.length === 0 ||
    request.destinations.some(
      (address) => !emailAddressSchema.safeParse(address).success,
    )
  ) {
    return permanentFailure("invalid_destination");
  }
  return null;
}

export interface ResendEmailProviderOptions
  extends ResendEmailProviderConfig {
  fetcher?: typeof fetch;
  now?: () => number;
}

/**
 * Production email adapter using Resend's structured REST API and plain-text
 * notification bodies. Each batch entry has exactly one `to` address, so no
 * recipient can see another recipient. Provider failures are normalized and
 * raw response bodies are never returned or logged.
 */
export function createResendEmailProvider(
  options: ResendEmailProviderOptions,
): ChannelProvider {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;

  async function post(
    path: "/emails" | "/emails/batch",
    body: ResendEmailPayload | ResendEmailPayload[],
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<{ outcome: ProviderOutcome; ids: string[] }> {
    let response: Response;
    try {
      response = await fetcher(`${API_BASE_URL}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(body),
        redirect: "error",
        signal,
      });
    } catch {
      // A timeout/network failure may be ambiguous; the provider key is reused
      // for the Phase 3 reconciliation replay of this exact attempt.
      return {
        outcome: retryableFailure("email_provider_temporary_failure"),
        ids: [],
      };
    }

    let responseBody: unknown = null;
    try {
      responseBody = await response.json();
    } catch {
      // Keep malformed provider responses out of logs and public error codes.
    }

    if (!response.ok) {
      return {
        outcome: classifyProviderError(
          response.status,
          responseBody,
          response.headers.get("retry-after"),
          now(),
        ),
        ids: [],
      };
    }

    if (path === "/emails") {
      const id = messageId(responseBody);
      return id
        ? { outcome: { status: "succeeded", providerMessageId: id }, ids: [id] }
        : { outcome: retryableFailure("unknown_provider_failure"), ids: [] };
    }

    const ids = batchMessageIds(responseBody);
    const expectedCount = (body as ResendEmailPayload[]).length;
    return ids && ids.length === expectedCount
      ? {
          outcome: {
            status: "succeeded",
            ...(ids.length === 1 ? { providerMessageId: ids[0] } : {}),
          },
          ids,
        }
      : { outcome: retryableFailure("unknown_provider_failure"), ids: [] };
  }

  return {
    name: "resend",
    channel: "email",
    async send(request): Promise<ProviderOutcome> {
      const invalid = validateRequest(request);
      if (invalid) return invalid;

      // A single deadline bounds the whole provider invocation, including
      // every recipient chunk, so large audiences cannot outlive the worker
      // lease merely by starting a fresh timeout per request.
      const signal = AbortSignal.timeout(options.timeoutMs);
      const messages: ResendEmailPayload[] = request.destinations.map((to) => ({
        from: options.fromAddress,
        to: [to],
        subject: request.content.title,
        text: request.content.body,
      }));
      const batches = chunk(messages, MAX_BATCH_SIZE);

      for (let index = 0; index < batches.length; index += 1) {
        const batch = batches[index]!;
        const single = batch.length === 1 && batches.length === 1;
        const path = single ? "/emails" : "/emails/batch";
        const idempotencyKey =
          batches.length === 1
            ? request.idempotencyKey
            : `${request.idempotencyKey}:batch:${index}`;
        const result = await post(
          path,
          single ? batch[0]! : batch,
          idempotencyKey,
          signal,
        );
        if (result.outcome.status === "failed") return result.outcome;

        // The current attempts table supports one provider message ID. Preserve
        // it only for a single-recipient send; batch IDs are not collapsed into
        // a misleading aggregate value.
        if (single) return result.outcome;
      }

      return { status: "succeeded" };
    },
  };
}

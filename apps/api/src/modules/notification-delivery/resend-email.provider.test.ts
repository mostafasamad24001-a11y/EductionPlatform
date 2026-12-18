import { describe, expect, it, vi } from "vitest";
import {
  createResendEmailProvider,
  parseRetryAfterMs,
} from "./resend-email.provider.js";
import type { DeliveryRequest } from "./notification-delivery.types.js";

const API_KEY = "provider-test-key-not-for-network";
const BASE_REQUEST: DeliveryRequest = {
  notificationId: "f1b70d18-e747-49b7-a769-e1ccbf4ad6a8",
  channel: "email",
  destinations: ["student@example.com"],
  content: {
    title: "محاضرة جديدة",
    body: "تم نشر محاضرة جديدة في المنصة.",
  },
  idempotencyKey: "d6cdcb81-65c2-4ff6-96ab-bb9605be584b:1",
};

function response(
  value: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function provider(fetcher: typeof fetch, timeoutMs = 10_000) {
  return createResendEmailProvider({
    provider: "resend",
    apiKey: API_KEY,
    fromAddress: "notifications@example.com",
    timeoutMs,
    fetcher,
    now: () => Date.parse("2026-11-24T10:00:00.000Z"),
  });
}

describe("Resend email adapter", () => {
  it("sends one plain-text message with server-side credentials and attempt idempotency", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetcher: typeof fetch = async (input, init = {}) => {
      calls.push({ url: String(input), init });
      return response({ id: "resend-message-1" });
    };

    const result = await provider(fetcher).send(BASE_REQUEST);

    expect(result).toEqual({
      status: "succeeded",
      providerMessageId: "resend-message-1",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.redirect).toBe("error");
    expect(new Headers(calls[0]?.init.headers).get("Authorization")).toBe(
      `Bearer ${API_KEY}`,
    );
    expect(new Headers(calls[0]?.init.headers).get("Idempotency-Key")).toBe(
      BASE_REQUEST.idempotencyKey,
    );
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      from: "notifications@example.com",
      to: ["student@example.com"],
      subject: "محاضرة جديدة",
      text: "تم نشر محاضرة جديدة في المنصة.",
    });
    expect(String(calls[0]?.init.body)).not.toContain(API_KEY);
  });

  it("sends separate per-recipient messages in a batch without exposing recipient lists", async () => {
    let sentPayload: unknown;
    const fetcher: typeof fetch = async (_input, init = {}) => {
      sentPayload = JSON.parse(String(init.body));
      return response({
        data: [{ id: "resend-message-a" }, { id: "resend-message-b" }],
      });
    };

    const result = await provider(fetcher).send({
      ...BASE_REQUEST,
      destinations: ["first@example.com", "second@example.com"],
    });

    expect(result).toEqual({ status: "succeeded" });
    expect(sentPayload).toEqual([
      {
        from: "notifications@example.com",
        to: ["first@example.com"],
        subject: "محاضرة جديدة",
        text: "تم نشر محاضرة جديدة في المنصة.",
      },
      {
        from: "notifications@example.com",
        to: ["second@example.com"],
        subject: "محاضرة جديدة",
        text: "تم نشر محاضرة جديدة في المنصة.",
      },
    ]);
  });

  it("uses distinct idempotency keys for provider-sized recipient chunks", async () => {
    const keys: string[] = [];
    const fetcher: typeof fetch = async (_input, init = {}) => {
      keys.push(new Headers(init.headers).get("Idempotency-Key") ?? "");
      const messages = JSON.parse(String(init.body)) as unknown[];
      return response({ data: messages.map((_, index) => ({ id: `id-${index}` })) });
    };

    const result = await provider(fetcher).send({
      ...BASE_REQUEST,
      destinations: Array.from({ length: 101 }, (_, index) => `student${index}@example.com`),
    });

    expect(result).toEqual({ status: "succeeded" });
    expect(keys).toEqual([
      `${BASE_REQUEST.idempotencyKey}:batch:0`,
      `${BASE_REQUEST.idempotencyKey}:batch:1`,
    ]);
  });

  it("maps rate limits and honors Retry-After", async () => {
    const fetcher: typeof fetch = async () =>
      response({ name: "rate_limit_exceeded", message: "private provider detail" }, 429, {
        "Retry-After": "3",
      });

    expect(await provider(fetcher).send(BASE_REQUEST)).toEqual({
      status: "failed",
      errorCode: "rate_limited",
      retryable: true,
      retryAfterMs: 3_000,
    });
  });

  it("treats provider quota exhaustion as terminal", async () => {
    const fetcher: typeof fetch = async () =>
      response({ name: "daily_quota_exceeded", message: "private detail" }, 429);
    expect(await provider(fetcher).send(BASE_REQUEST)).toEqual({
      status: "failed",
      errorCode: "email_provider_quota_exceeded",
      retryable: false,
    });
  });

  it.each([
    [401, "email_provider_configuration_failure"],
    [403, "email_provider_configuration_failure"],
    [422, "email_provider_permanent_failure"],
  ])("maps HTTP %s to a terminal failure", async (status, errorCode) => {
    const fetcher: typeof fetch = async () =>
      response({ name: "validation_error", message: "SECRET_PROVIDER_DETAIL" }, status);
    const result = await provider(fetcher).send(BASE_REQUEST);
    expect(result).toEqual({
      status: "failed",
      errorCode,
      retryable: false,
    });
    expect(JSON.stringify(result)).not.toContain("SECRET_PROVIDER_DETAIL");
  });

  it("maps server failures to bounded retryable outcomes", async () => {
    const fetcher: typeof fetch = async () =>
      response({ name: "internal_server_error" }, 503, { "Retry-After": "900" });
    expect(await provider(fetcher).send(BASE_REQUEST)).toEqual({
      status: "failed",
      errorCode: "email_provider_temporary_failure",
      retryable: true,
      retryAfterMs: 900_000,
    });
  });

  it("maps concurrent idempotency requests to retryable outcomes", async () => {
    const fetcher: typeof fetch = async () =>
      response({ name: "concurrent_idempotent_requests" }, 409);
    expect(await provider(fetcher).send(BASE_REQUEST)).toEqual({
      status: "failed",
      errorCode: "rate_limited",
      retryable: true,
    });
  });

  it("rejects invalid addresses and subject header injection before network calls", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => response({ id: "should-not-send" }));

    expect(
      await provider(fetcher).send({
        ...BASE_REQUEST,
        destinations: ["not-an-address"],
      }),
    ).toMatchObject({ status: "failed", errorCode: "invalid_destination", retryable: false });
    expect(
      await provider(fetcher).send({
        ...BASE_REQUEST,
        content: { ...BASE_REQUEST.content, title: "Title\r\nBcc: victim@example.com" },
      }),
    ).toMatchObject({
      status: "failed",
      errorCode: "email_provider_invalid_content",
      retryable: false,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("normalizes request timeouts without exposing raw errors", async () => {
    const fetcher: typeof fetch = async (_input, init = {}) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener(
          "abort",
          () => reject(new Error("SECRET_PROVIDER_DETAIL")),
          { once: true },
        );
      });

    const result = await provider(fetcher, 5).send(BASE_REQUEST);
    expect(result).toEqual({
      status: "failed",
      errorCode: "email_provider_temporary_failure",
      retryable: true,
    });
    expect(JSON.stringify(result)).not.toContain("SECRET_PROVIDER_DETAIL");
  });

  it("parses retry delays and HTTP dates without trusting malformed values", () => {
    expect(parseRetryAfterMs("4", Date.parse("2026-11-24T10:00:00.000Z"))).toBe(4_000);
    expect(
      parseRetryAfterMs(
        "Tue, 24 Nov 2026 10:00:05 GMT",
        Date.parse("2026-11-24T10:00:00.000Z"),
      ),
    ).toBe(5_000);
    expect(parseRetryAfterMs("not-a-date", 0)).toBeUndefined();
  });
});

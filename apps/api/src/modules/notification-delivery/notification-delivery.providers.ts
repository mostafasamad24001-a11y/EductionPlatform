/**
 * Provider registry + deterministic local fakes and explicit production
 * adapter selection.
 *
 * Resend is the only production external adapter and is selectable for email
 * only. SMS and push remain unsupported in production. Tests use deterministic
 * fake providers and inject mock HTTP into the Resend adapter; no provider
 * network is contacted by the test suite.
 *
 * Provider mode is validated at startup:
 *  - development/test default to deterministic in-memory fakes,
 *  - production defaults to disabled unless EMAIL_PROVIDER=resend is selected,
 *  - production cannot opt into fake success outcomes.
 * An unavailable provider is recorded as "provider_unavailable", never as a
 * successful send or a destination failure.
 *
 * Prompt 6 additions:
 *  - "rate_limited" (retryable + Retry-After hint) and "invalid_destination"
 *    (permanent) behaviors exercise the canonical classification,
 *  - every outcome is RECORDED per idempotency key, so replaying
 *    `intent:attempt` returns the first outcome without delivering again —
 *    the local proof that a reconciliation replay can never double-send.
 */

import type { ChannelProvider, DeliveryRequest, ExternalChannel, ProviderOutcome } from "./notification-delivery.types.js";
import { resolveEmailProviderConfig } from "./email-provider-config.js";
import { resolveNotificationProviderMode } from "./provider-mode.js";
import { createResendEmailProvider } from "./resend-email.provider.js";

export type FakeProviderBehavior =
  | "success"
  | "temporary_failure"
  | "permanent_failure"
  | "rate_limited"
  | "invalid_destination"
  /** Returns a normalized unknown failure WITHOUT recording an outcome. */
  | "throw"
  /** Promise rejection — the provider never answers (raw error swallowed). */
  | "reject";

const BEHAVIOR: Record<ExternalChannel, FakeProviderBehavior> = {
  email: "success",
  sms: "success",
};

const INVOCATIONS: Record<ExternalChannel, number> = { email: 0, sms: 0 };
/**
 * Invocations per INTENT (parsed out of the `${intentId}:${attemptNumber}`
 * idempotency key).
 *
 * Claims are global by design: `runOnce()` may legitimately deliver work that
 * another suite inserted into the same database, so a whole-channel count is
 * not something one suite can assert exactly. Per-intent counting lets a suite
 * assert precisely on the work IT created, whatever else is in flight.
 */
const INVOCATIONS_BY_INTENT = new Map<string, number>();
/** Deliveries that actually executed (idempotent replays are NOT counted). */
const DELIVERIES: Record<ExternalChannel, number> = { email: 0, sms: 0 };
/** Idempotent replay hits: a provider call that reused a recorded outcome. */
const REPLAYS: Record<ExternalChannel, number> = { email: 0, sms: 0 };
/** Same two counters, scoped per intent (see INVOCATIONS_BY_INTENT above). */
const DELIVERIES_BY_INTENT = new Map<string, number>();
const REPLAYS_BY_INTENT = new Map<string, number>();

function recordDelivery(channel: ExternalChannel, intentId: string): void {
  DELIVERIES[channel] += 1;
  DELIVERIES_BY_INTENT.set(
    intentId,
    (DELIVERIES_BY_INTENT.get(intentId) ?? 0) + 1,
  );
}

function recordReplay(channel: ExternalChannel, intentId: string): void {
  REPLAYS[channel] += 1;
  REPLAYS_BY_INTENT.set(intentId, (REPLAYS_BY_INTENT.get(intentId) ?? 0) + 1);
}
const MESSAGE_SEQ: Record<ExternalChannel, number> = { email: 0, sms: 0 };

/**
 * Recorded outcomes per idempotency key. This is what makes the local fake a
 * duplicate-SAFE provider: replaying `${intentId}:${attemptNumber}` returns
 * the FIRST recorded outcome without delivering again, so Prompt 6's single
 * reconciliation replay can be proven never to double-send.
 */
const RECORDED_OUTCOMES = new Map<string, ProviderOutcome>();

/** Deterministic Retry-After hint used by the "rate_limited" behavior. */
let RETRY_AFTER_MS = 90_000;

function errorCode(channel: ExternalChannel, kind: "temporary" | "permanent"): string {
  return `${channel}_provider_${kind}_failure`;
}

function makeFakeProvider(channel: ExternalChannel): ChannelProvider {
  return {
    name: `fake-${channel}`,
    channel,
    async send(request: DeliveryRequest): Promise<ProviderOutcome> {
      INVOCATIONS[channel] += 1;
      const intentId = request.idempotencyKey.split(":")[0]!;
      INVOCATIONS_BY_INTENT.set(
        intentId,
        (INVOCATIONS_BY_INTENT.get(intentId) ?? 0) + 1,
      );

      // Idempotency: a repeated key NEVER delivers twice.
      const recorded = RECORDED_OUTCOMES.get(request.idempotencyKey);
      if (recorded) {
        recordReplay(channel, intentId);
        return recorded;
      }

      const behavior = BEHAVIOR[channel];

      if (behavior === "reject") {
        // No outcome at all: the promise rejects (network timeout). Nothing is
        // recorded — that is what makes it the reconciliation "provider never
        // answered" case. The message contains no destination material.
        throw new Error("connect ETIMEDOUT fake-provider endpoint");
      }
      if (behavior === "throw") {
        // Raw exception text (which may embed provider internals or even a
        // destination) is NEVER propagated — normalized, safe code only.
        // Nothing is recorded: the outcome is genuinely unknown, which is the
        // crash-window the reconciliation logic owns.
        return {
          status: "failed",
          errorCode: "unknown_provider_failure",
          retryable: true,
        };
      }
      if (behavior === "temporary_failure") {
        const outcome: ProviderOutcome = {
          status: "failed",
          errorCode: errorCode(channel, "temporary"),
          retryable: true,
        };
        RECORDED_OUTCOMES.set(request.idempotencyKey, outcome);
        recordDelivery(channel, intentId);
        return outcome;
      }
      if (behavior === "permanent_failure") {
        const outcome: ProviderOutcome = {
          status: "failed",
          errorCode: errorCode(channel, "permanent"),
          retryable: false,
        };
        RECORDED_OUTCOMES.set(request.idempotencyKey, outcome);
        recordDelivery(channel, intentId);
        return outcome;
      }
      if (behavior === "rate_limited") {
        const outcome: ProviderOutcome = {
          status: "failed",
          errorCode: "rate_limited",
          retryable: true,
          retryAfterMs: RETRY_AFTER_MS,
        };
        RECORDED_OUTCOMES.set(request.idempotencyKey, outcome);
        recordDelivery(channel, intentId);
        return outcome;
      }
      if (behavior === "invalid_destination") {
        const outcome: ProviderOutcome = {
          status: "failed",
          errorCode: "invalid_destination",
          retryable: false,
        };
        RECORDED_OUTCOMES.set(request.idempotencyKey, outcome);
        recordDelivery(channel, intentId);
        return outcome;
      }

      MESSAGE_SEQ[channel] += 1;
      // Deterministic, non-sensitive message id derived from the idempotency
      // key — stable across replays, contains no destination material.
      const success: ProviderOutcome = {
        status: "succeeded",
        providerMessageId: `fake-${channel}-${request.idempotencyKey}-${MESSAGE_SEQ[channel]}`,
      };
      RECORDED_OUTCOMES.set(request.idempotencyKey, success);
      recordDelivery(channel, intentId);
      return success;
    },
  };
}

const FAKE_PROVIDERS: Record<ExternalChannel, ChannelProvider> = {
  email: makeFakeProvider("email"),
  sms: makeFakeProvider("sms"),
};

/** Returns the configured provider, or null when delivery is unconfigured. */
export function getProvider(
  channel: ExternalChannel,
  env: NodeJS.ProcessEnv = process.env,
): ChannelProvider | null {
  const mode = resolveNotificationProviderMode(env);
  const emailConfig = resolveEmailProviderConfig(env);
  if (mode === "fake") return FAKE_PROVIDERS[channel];
  if (channel === "email" && emailConfig.provider === "resend") {
    return createResendEmailProvider(emailConfig);
  }
  return null;
}

export function providerMode(): string {
  return resolveNotificationProviderMode();
}

// ---------------------------------------------------------------------------
// Test controls (deterministic local fakes — no network, no timing)
// ---------------------------------------------------------------------------

export function setFakeProviderBehavior(
  channel: ExternalChannel,
  behavior: FakeProviderBehavior,
): void {
  BEHAVIOR[channel] = behavior;
}

export function getFakeProviderInvocationCount(channel: ExternalChannel): number {
  return INVOCATIONS[channel];
}

/**
 * Invocations made against ONE intent's idempotency keys.
 *
 * Preferred over the whole-channel count in suite code: the channel counter
 * also sees work the processor claimed from elsewhere in the shared database,
 * while this one is exact for the fixture that owns the intent.
 */
export function getFakeProviderInvocationCountForIntent(
  intentId: string,
): number {
  return INVOCATIONS_BY_INTENT.get(intentId) ?? 0;
}

/**
 * Deliveries / replays scoped to ONE intent — same rationale and preference as
 * `getFakeProviderInvocationCountForIntent` above.
 */
export function getFakeProviderDeliveryCountForIntent(
  intentId: string,
): number {
  return DELIVERIES_BY_INTENT.get(intentId) ?? 0;
}

export function getFakeProviderReplayCountForIntent(intentId: string): number {
  return REPLAYS_BY_INTENT.get(intentId) ?? 0;
}

/** Provider calls that actually executed a delivery (replays excluded). */
export function getFakeProviderDeliveryCount(channel: ExternalChannel): number {
  return DELIVERIES[channel];
}

/** Provider calls answered from the idempotency record (duplicate-safe path). */
export function getFakeProviderReplayCount(channel: ExternalChannel): number {
  return REPLAYS[channel];
}

/** Sets the Retry-After hint (ms) returned by the "rate_limited" behavior. */
export function setFakeRetryAfterMs(ms: number): void {
  RETRY_AFTER_MS = ms;
}

export function resetFakeProviders(): void {
  BEHAVIOR.email = "success";
  BEHAVIOR.sms = "success";
  INVOCATIONS.email = 0;
  INVOCATIONS.sms = 0;
  DELIVERIES.email = 0;
  DELIVERIES.sms = 0;
  REPLAYS.email = 0;
  REPLAYS.sms = 0;
  MESSAGE_SEQ.email = 0;
  MESSAGE_SEQ.sms = 0;
  INVOCATIONS_BY_INTENT.clear();
  DELIVERIES_BY_INTENT.clear();
  REPLAYS_BY_INTENT.clear();
  RECORDED_OUTCOMES.clear();
  RETRY_AFTER_MS = 90_000;
}

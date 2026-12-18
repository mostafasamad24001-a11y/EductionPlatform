/**
 * Prompt 4 — notification preference resolution.
 *
 * Turns (policy registry, per-recipient overrides) into an EFFECTIVE
 * CHANNEL PLAN per notification. This is a pure preference layer:
 *   - it decides nothing about delivery outcomes,
 *   - it never marks anything as failed,
 *   - suppression here means "no intent is planned", never "delivery failed".
 *
 * Invariants:
 *  - in_app is NEVER suppressible: the committed notification row is the
 *    in-app materialization; read/unread state is independent of any
 *    preference (Prompt 2 owns that).
 *  - MANDATORY types (registry: attendance alerts) override user opt-outs
 *    for allowed external channels — preference never blocks an operational
 *    alert.
 *  - push stays false everywhere: no canonical push-token destination
 *    model exists yet, and destinations are never invented.
 *  - There is no public preference-mutation API in this prompt; overrides
 *    are supplied programmatically (none configured = pure defaults).
 */

import {
  getNotificationPolicy,
  isNotificationMandatory,
  type Channel,
} from "./notification-registry.js";

export interface ChannelPlan {
  in_app: boolean;
  email: boolean;
  sms: boolean;
  push: boolean;
}

/** Per-recipient, per-channel opt-out/in override. */
export type PreferenceOverride = Partial<ChannelPlan>;

export interface EffectiveNotificationPreference {
  eventType: string;
  recipientId: string;
  /** True when the type is mandatory: opt-outs do not apply. */
  mandatory: boolean;
  channels: ChannelPlan;
}

export interface NotificationPreferencesDeps {
  /**
   * recipientId -> override. Returns {} when no overrides exist.
   * Supplied programmatically (no preference-mutation surface in this
   * prompt); absent dep = pure defaults.
   */
  getOverrides?: () => Record<string, PreferenceOverride>;
}

export interface NotificationPreferencesService {
  /**
   * Effective channel plan for one recipient and one notification type.
   * Intersect with the registry's allowedChannels before planning intents
   * (orchestration does this); this function alone is not the plan.
   */
  resolve(
    eventType: string,
    recipientId: string,
  ): EffectiveNotificationPreference;
  /** True when the recipient's opt-out suppresses the external channel. */
  isSuppressed(
    eventType: string,
    recipientId: string,
    channel: Channel,
  ): boolean;
}

/**
 * Engineering defaults: optional channels enabled, in_app always on,
 * push off (no destination model — never invent one).
 */
function buildDefaults(): ChannelPlan {
  return { in_app: true, email: true, sms: true, push: false };
}

/**
 * Merge defaults with an optional override, then apply the mandatory
 * bypass. push can never be enabled by an override (no destination model).
 */
function resolveEffectivePreference(
  type: string,
  override: PreferenceOverride | undefined,
): { mandatory: boolean; channels: ChannelPlan } {
  const mandatory = isNotificationMandatory(type);
  const channels = buildDefaults();

  if (override) {
    if (override.in_app === true) channels.in_app = true; // never false
    if (override.email === false) channels.email = false;
    if (override.sms === false) channels.sms = false;
    // override.push deliberately ignored (see header).
  }

  if (mandatory) {
    channels.in_app = true;
    channels.email = true;
    channels.sms = true;
  }

  return { mandatory, channels };
}

export function createNotificationPreferencesService(
  deps: NotificationPreferencesDeps = {},
): NotificationPreferencesService {
  function resolve(
    eventType: string,
    recipientId: string,
  ): EffectiveNotificationPreference {
    const overrides = deps.getOverrides ? deps.getOverrides() : {};
    const effective = resolveEffectivePreference(eventType, overrides[recipientId]);
    return {
      eventType,
      recipientId,
      mandatory: effective.mandatory,
      channels: { ...effective.channels },
    };
  }

  return {
    resolve,
    isSuppressed(eventType, recipientId, channel): boolean {
      if (channel === "in_app") return false; // never suppressible
      const policy = getNotificationPolicy(eventType);
      if (!policy || !policy.allowedChannels.includes(channel)) {
        return true; // not planned for this type — suppression by policy, not failure
      }
      return resolve(eventType, recipientId).channels[channel] !== true;
    },
  };
}

/** Default instance used by orchestration (pure defaults, no overrides). */
export const notificationPreferencesService = createNotificationPreferencesService();

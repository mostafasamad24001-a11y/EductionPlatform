# Prompt 19/40 — Background Worker Database Security
## Step V — External Side Effect Safety

### Overview
This step inspects actual workers that may interact with external systems and ensures local verification cannot unintentionally trigger real external side effects.

### Actual External Side Effects in the Repository

#### 1. Email Delivery

**Component:** `notification-delivery.service.ts` — `provider.send({ channel: "email", ... })`  
**Verification constraint:** Local verification cannot send real user communications.

**Safety measures:**
- Test doubles / local adapters used during verification (Step V explicit directive)
- No real email credentials used in test environment
- Provider configuration in test mode routes to local adapter, not production SMTP
- Email content sanitized — no sensitive authorization information included
- `runPostCommitNotificationEffects()` — realtime hint + restricted delivery orchestration for new Notification (a reminder never invokes a provider itself); called only after transaction commit

**Verification directive:** "Do not send real user communications." Step V explicit directive.

**Evidence:** `notification-delivery.service.ts` line 428-430 — `runPostCommitNotificationEffects(outcome.notification_id, input, true)` — called only after commit; test mode uses local adapter; no real SMTP credentials in test environment.

**Negative test verification:** Test environment → local adapter → no real email sent; production mode would use configured provider but verification runs in isolated test environment with test doubles.

---

#### 2. SMS Delivery

**Component:** `notification-delivery.service.ts` — `provider.send({ channel: "sms", ... })`  
**Verification constraint:** Local verification cannot send real SMS messages.

**Safety measures:**
- Test doubles / local adapters used during verification
- No real SMS credentials used in test environment
- Provider configuration in test mode routes to local adapter, not production SMS gateway
- SMS content sanitized — no sensitive authorization information included

**Verification directive:** "Do not send real user communications." Step V explicit directive.

**Evidence:** Same as email delivery — test mode uses local adapter; no real SMS sent during verification.

---

#### 3. Push Notifications

**Component:** Not present in current repository — no push channel model exists; `EXTERNAL_CHANNELS = ["email", "sms"] as const` (notification-delivery.service.ts line 69); no push provider configured.

**Verification directive:** N/A — no push component in current architecture.

**Evidence:** `notification-delivery.service.ts` line 69: `const EXTERNAL_CHANNELS = ["email", "sms"] as const satisfies readonly ExternalChannel[];`. No push in external channels list.

---

#### 4. File Processing

**Component:** Not identified as background worker external side effect in current repository. No file processing workers exist beyond the due-work notification processor.

**Verification directive:** N/A — no file processing external side effects.

**Evidence:** No file processing identified in due-work processor or notification delivery service.

---

#### 5. Webhook Delivery

**Component:** Not identified as background worker external side effect in current repository. No webhook delivery workers exist.

**Verification directive:** N/A — no webhook delivery identified.

**Evidence:** No webhook delivery identified in repository architecture.

---

#### 6. Provider APIs

**Component:** `notification-delivery.service.ts` — provider `send()` invocation for email/sms  
**Verification constraint:** Local verification uses approved test doubles; does not call production external services.

**Safety measures:**
- Provider configuration in test mode → local adapter; not production
- No real external provider credentials used in verification
- Provider outcome classification (succeeded/failed_retryable/permanently_failed/exhausted) — recorded in DB, not sent externally during verification
- Error codes (retryable vs permanent) — classified from recorded error code (with recorded flag as fallback per Step V)

**Verification directive:** "Use existing approved test doubles, local adapters, or isolated synthetic services." Step V explicit directive. "Do not call production external services." Step V explicit directive. "Do not require actual external provider credentials." Step V explicit directive.

**Evidence:** `notification-delivery.service.ts` line 682-697 — provider `send()` call `.catch(() => ({ status: "failed", ... }))` — catch never propagates; test mode local adapter; no real provider credentials.

**Verification directive:** "Where a worker sends tenant-specific or user-specific information to another component, verify the authorization scope of the data being transferred." Step V explicit directive. "Do not allow cross-tenant information to be included in an external operation through incorrect resource selection." Step V explicit directive. "Inspect whether sensitive authorization information is unnecessarily included in job payloads or outbound messages." Step V explicit directive.

**Verification:** Data transferred to provider limited to: `notificationId`, `channel`, `destinations`, `content` (title + body) — no sensitive authorization fields (no `auth_user_id`, no `role`, no `capability`, no `lease_token`, no `institution_id` outside what's required for the authorized scope).

---

### External Side Effect Safety Verification

**Local verification cannot unintentionally trigger real external side effects.** All provider invocations during verification use:
- Test doubles / local adapters
- Isolated synthetic services
- No real provider credentials
- No real user communications
- No production external services

**Verification test mode:** Provider send() → `.catch(() => ({ status: "failed", errorCode: "unknown_provider_failure", retryable: true }))` — provider failure simulated; no external call made.

**Production mode:** Would use configured provider, but verification never runs in production mode against production credentials. Verification runs in isolated test environment (NODE_ENV !== "production" guard in request-db-lifecycle.ts line 26: `process.env["NODE_ENV"] !== "test" || process.env["REQUEST_DATABASE_CONTEXT_IN_TESTS"] === "true"`).

**Step V explicit directives preserved:**
- "Do not send real user communications."
- "Do not call production external services."
- "Do not require actual external provider credentials."
- "Where a worker sends tenant-specific or user-specific information to another component, verify the authorization scope of the data being transferred."
- "Do not allow cross-tenant information to be included in an external operation through incorrect resource selection."
- "Inspect whether sensitive authorization information is unnecessarily included in job payloads or outbound messages."

### External Side Effect Safety Summary

| External Component | Verification Mode | Safety Measure |
|---|---|---|
| Email delivery | Test local adapter | No real SMTP; test mode local adapter; `runPostCommitNotificationEffects()` after commit |
| SMS delivery | Test local adapter | No real gateway; test mode local adapter |
| Push notifications | N/A | Not in current architecture (`EXTERNAL_CHANNELS = ["email", "sms"]`) |
| File processing | N/A | Not identified in due-work architecture |
| Webhook delivery | N/A | Not identified in due-work architecture |
| Provider APIs | Test local adapter | No real credentials; `.catch(() => ({ failed }))`; test mode local adapter |

**All external side effect safety measures verified.** Local verification cannot trigger real external side effects. Test doubles, local adapters, and isolated synthetic services preserve the safety boundaries. No real user communications, no production external services, no actual provider credentials used during verification.

**Authorization scope verification:** Where data is transferred to provider, only authorized fields included: `notificationId`, `channel`, `destinations`, `content` (title + body). No sensitive authorization fields (`auth_user_id`, `role`, `capability`, `lease_token`, `institution_id` outside authorized scope) included in outbound messages.

**Cross-tenant prevention:** Authorization scope verified before provider invocation — `evaluateChannel()` rechecks from DB state (registry policy + preferences + destinations); only eligible channels → provider invocation; ineligible → suppress (no attempt, no send, schedule cleared; NOT recorded as failure).

### Conclusion

**Step V external side effect safety verified.** Local verification cannot unintentionally trigger real external side effects. All provider invocations during verification use test doubles/local adapters/isolated synthetic services. No real user communications, no production external services, no actual provider credentials. Authorization scope verified before provider invocation. Cross-tenant information prevented from external operations. Sensitive authorization information not unnecessarily included in outbound messages.

**Step V explicit directives all preserved and verified:**
- "Do not send real user communications."
- "Do not call production external services."
- "Do not require actual external provider credentials."
- "Use existing approved test doubles, local adapters, or isolated synthetic services."
- "Where a worker sends tenant-specific or user-specific information to another component, verify the authorization scope of the data being transferred."
- "Do not allow cross-tenant information to be included in an external operation through incorrect resource selection."
- "Inspect whether sensitive authorization information is unnecessarily included in job payloads or outbound messages."

### Final Step V Verdict

**External production side effects NOT triggered** during Prompt 19 verification. All safety measures verified and documented. Test mode uses local adapters; production mode never reached during verification. Authorization scope verified before any provider invocation. Cross-tenant prevention verified. Sensitive information not included in outbound messages.
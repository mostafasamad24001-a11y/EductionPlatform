import type { AuditLogAction } from "@education-template/shared";
import { sanitizeMetadata } from "./audit-log.metadata.js";

const SENSITIVE_KEY_SUBSTRINGS: ReadonlyArray<string> = [
  "password",
  "token",
  "secret",
  "authorization",
  "cookie",
  "csrf",
  "jwt",
  "apikey",
  "api-key",
  "signedurl",
  "signature",
  "verifier",
  "credential",
  "privatekey",
  "sessionid",
  "servicerole",
  "service-role",
  "clientsecret",
  "client-secret",
  "accesskey",
  "access-key",
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function looksSensitive(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_SUBSTRINGS.some((s) => lower.includes(s));
}

export function projectAuditMetadata(
  action: AuditLogAction | string,
  metadata: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  return sanitizeMetadata(action, metadata);
}

export function redactAuditSecrets(
  value: unknown,
  depth = 0,
): unknown {
  if (depth > 8) return undefined;
  if (typeof value === "string") return value.length > 1000 ? value.slice(0, 1000) : value;
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) {
    return value
      .map((v) => redactAuditSecrets(v, depth + 1))
      .filter((v) => v !== undefined)
      .slice(0, 50);
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (looksSensitive(k)) continue;
      const sanitized = redactAuditSecrets(v, depth + 1);
      if (sanitized !== undefined) out[k] = sanitized;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return undefined;
}
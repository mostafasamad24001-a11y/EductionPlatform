/**
 * Prompt 6 — migration 0041 content gates (no database needed).
 *
 * Guards the invariants the retry / scheduling layer depends on:
 *  - journal + file pairing (drizzle replay safety),
 *  - the intent status domain gains `exhausted` and `uncertain` (typed
 *    terminal states, legacy values preserved),
 *  - the retry schedule CHECK: next_attempt_at exists ONLY on failed_retryable,
 *  - the lease pair CHECK on both schedule-bearing tables,
 *  - scheduling columns/indexes (next_attempt_at, lease pair, reconciled_at,
 *    composite due indexes for the claim scans),
 *  - the reminder schedule table: bounded identity fields, UNIQUE dedupe key,
 *    bounded cancellation reasons, FK to institutions, RLS + exactly four
 *    tenant policies,
 *  - NO data statements at all: no legacy notification gains a retry
 *    schedule, no reminder is backfilled, nothing can send during an upgrade.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const journal = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../../../../packages/database/drizzle/meta/_journal.json", import.meta.url)),
    "utf8",
  ),
) as { entries: Array<{ idx: number; tag: string }> };

const sql = readFileSync(
  fileURLToPath(
    new URL("../../../../../packages/database/drizzle/0041_notification_retry_scheduling.sql", import.meta.url),
  ),
  "utf8",
);

const readinessManifest = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../../../../infra/supabase/readiness-manifest.json", import.meta.url)),
    "utf8",
  ),
) as { migrationSystem: { count: number; latest: string } };

describe("0041_notification_retry_scheduling migration", () => {
  it("is registered in the journal exactly once with idx 41", () => {
    const matches = journal.entries.filter(
      (entry) => entry.tag === "0041_notification_retry_scheduling",
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.idx).toBe(41);
    expect(journal.entries).toHaveLength(readinessManifest.migrationSystem.count);
    const tags = journal.entries.map((entry) => entry.tag);
    expect(tags).toEqual([...tags].sort()); // file order == journal order
  });

  it("keeps the readiness manifest synchronized with the migration chain", () => {
    expect(readinessManifest.migrationSystem.latest).toBe(
      journal.entries[journal.entries.length - 1]?.tag,
    );
    expect(readinessManifest.migrationSystem.count).toBe(journal.entries.length);
  });

  it("widens the intent status domain with the two terminal Prompt-6 states", () => {
    expect(sql).toContain(
      'ALTER TABLE "public"."notification_delivery_intents" DROP CONSTRAINT "notification_delivery_intents_status_ck"',
    );
    expect(sql).toContain(
      'CHECK ("notification_delivery_intents"."status" IN (\'ready\', \'succeeded\', \'failed_retryable\', \'failed_permanent\', \'exhausted\', \'uncertain\'))',
    );
    // every legacy value stays valid alongside the new ones
    for (const legacy of ["ready", "succeeded", "failed_retryable", "failed_permanent"]) {
      expect(sql).toContain(`'${legacy}'`);
    }
  });

  it("adds the retry schedule + claim columns and their CHECK constraints", () => {
    expect(sql).toContain('ALTER TABLE "notification_delivery_intents" ADD COLUMN "next_attempt_at"');
    expect(sql).toContain('ALTER TABLE "notification_delivery_intents" ADD COLUMN "lease_token"');
    expect(sql).toContain('ALTER TABLE "notification_delivery_intents" ADD COLUMN "lease_until"');
    // next_attempt_at is only ever allowed on a retryable failure
    expect(sql).toContain(
      'CHECK (("notification_delivery_intents"."next_attempt_at" IS NULL) OR ("notification_delivery_intents"."status" = \'failed_retryable\'))',
    );
    // lease is a (token, until) pair — never half-claimed
    expect(sql).toContain("notification_delivery_intents_lease_ck");
    expect(sql).toContain(
      'ALTER TABLE "notification_delivery_intents" ADD CONSTRAINT "notification_delivery_intents_lease_ck"',
    );
    // uncertainty marker on the attempt row
    expect(sql).toContain(
      'ALTER TABLE "notification_delivery_attempts" ADD COLUMN "reconciled_at"',
    );
  });

  it("creates the composite due indexes the claim scans rely on", () => {
    expect(sql).toContain(
      'CREATE INDEX "notification_delivery_intents_due_idx" ON "notification_delivery_intents" USING btree ("status","next_attempt_at")',
    );
    expect(sql).toContain(
      'CREATE INDEX "notification_reminder_schedules_due_idx" ON "notification_reminder_schedules" USING btree ("state","scheduled_for")',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "notification_reminder_schedules_dedupe_key_unique" ON "notification_reminder_schedules" USING btree ("dedupe_key")',
    );
    expect(sql).toContain(
      'CREATE INDEX "notification_reminder_schedules_source_idx" ON "notification_reminder_schedules" USING btree ("source_kind","source_id")',
    );
  });

  it("creates the reminder schedule as a bounded, payload-free row", () => {
    expect(sql).toContain('CREATE TABLE "notification_reminder_schedules"');
    for (const column of [
      "institution_id",
      "reminder_type",
      "source_kind",
      "source_id",
      "source_fingerprint",
      "scheduled_for",
      "state",
      "dedupe_key",
      "lease_token",
      "lease_until",
      "processed_at",
      "cancelled_at",
      "cancellation_reason",
    ]) {
      expect(sql).toContain(`"${column}"`);
    }
    // no freeform execution payload and no message content
    for (const forbidden of ["payload", "body", "handler", "cron", "contact"]) {
      expect(sql).not.toContain(`"${forbidden}"`);
    }
    // bounded identity lengths + lease pair + terminal coherence
    for (const constraint of [
      "notification_reminder_schedules_type_len_ck",
      "notification_reminder_schedules_source_kind_len_ck",
      "notification_reminder_schedules_fingerprint_len_ck",
      "notification_reminder_schedules_dedupe_len_ck",
      "notification_reminder_schedules_lease_ck",
      "notification_reminder_schedules_processed_ck",
      "notification_reminder_schedules_cancelled_ck",
      "notification_reminder_schedules_reason_ck",
    ]) {
      expect(sql).toContain(constraint);
    }
    // cancellation reasons are a closed set
    expect(sql).toContain(
      "('source_cancelled', 'source_rescheduled', 'source_completed', 'recipient_ineligible', 'policy_suppressed')",
    );
    expect(sql).toContain(
      'FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id")',
    );
  });

  it("enables RLS with exactly four tenant policies on the reminder table", () => {
    expect(
      sql.match(/ENABLE ROW LEVEL SECURITY/g),
    ).toHaveLength(1); // only the new reminder table
    for (const action of ["select", "insert", "update", "delete"]) {
      expect(sql).toContain(
        `CREATE POLICY "notification_reminder_schedules_tenant_${action}" ON "public"."notification_reminder_schedules"`,
      );
    }
    // tenant derived server-side from the validated membership
    expect(sql).toContain(
      '"institution_id" = "app_security"."validated_membership_institution"()',
    );
  });

  it("contains NO data statements: nothing is backfilled and nothing sends", () => {
    expect(sql.toUpperCase()).not.toContain("INSERT INTO");
    expect(sql.toUpperCase()).not.toContain("DELETE FROM");
    expect(sql).not.toMatch(/UPDATE\s+"/i); // only `ON UPDATE no action` is allowed
    // no notification, attempt or intent row is touched
    for (const table of [
      "notifications",
      "notification_recipients",
      "notification_delivery_intents",
      "notification_delivery_attempts",
    ]) {
      expect(sql).not.toMatch(new RegExp(`(UPDATE|INSERT INTO|DELETE FROM)[\\s\\S]{0,40}${table}`, "i"));
    }
  });
});

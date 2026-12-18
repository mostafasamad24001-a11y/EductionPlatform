/**
 * Prompt 5 — migration 0040 content gates (no database needed).
 *
 * Guards the invariants the delivery layer depends on:
 *  - journal + file exist and are paired (drizzle replay safety),
 *  - idempotency unique constraints (semantic, not time-window),
 *  - attempt-number uniqueness (crash/concurrency safety),
 *  - RLS enabled with tenant policies on both tables,
 *  - FK cascade so notification deletion removes delivery history,
 *  - the migration contains NO data backfill: legacy notifications never
 *    retroactively acquire delivery intents or attempts.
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

const migrationPath = fileURLToPath(
  new URL("../../../../../packages/database/drizzle/0040_notification_delivery.sql", import.meta.url),
);
const sql = readFileSync(migrationPath, "utf8");

describe("0040_notification_delivery migration", () => {
  it("is registered in the journal exactly once with idx 40", () => {
    const matches = journal.entries.filter(
      (entry) => entry.tag === "0040_notification_delivery",
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.idx).toBe(40);
    const tags = journal.entries.map((entry) => entry.tag);
    expect(tags).toEqual([...tags].sort()); // file order == journal order
  });

  it("creates both tables with typed CHECK constraints", () => {
    expect(sql).toContain('CREATE TABLE "notification_delivery_intents"');
    expect(sql).toContain('CREATE TABLE "notification_delivery_attempts"');
    expect(sql).toContain(
      "CHECK (\"notification_delivery_intents\".\"channel\" IN ('email', 'sms', 'push'))",
    );
    expect(sql).toContain(
      "CHECK (\"notification_delivery_intents\".\"status\" IN ('ready', 'succeeded', 'failed_retryable', 'failed_permanent'))",
    );
    expect(sql).toContain(
      "CHECK (\"notification_delivery_attempts\".\"status\" IN ('in_progress', 'succeeded', 'failed'))",
    );
    expect(sql).toContain('"attempt_number" >= 1');
  });

  it("enforces semantic idempotency at the database layer", () => {
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "notification_delivery_intents_notification_channel_unique" ON "notification_delivery_intents" ("notification_id", "channel")',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "notification_delivery_attempts_intent_attempt_unique" ON "notification_delivery_attempts" ("intent_id", "attempt_number")',
    );
    expect(sql).toContain('CREATE INDEX "notification_delivery_intents_status_idx"');
    expect(sql).toContain(
      'CREATE INDEX "notification_delivery_intents_channel_status_idx"',
    );
  });

  it("enables RLS with tenant policies on both tables", () => {
    expect(
      sql.match(/ENABLE ROW LEVEL SECURITY/g),
    ).toHaveLength(2);
    for (const table of [
      "notification_delivery_intents",
      "notification_delivery_attempts",
    ]) {
      for (const action of ["select", "insert", "update", "delete"]) {
        expect(sql).toContain(`CREATE POLICY "${table}_tenant_${action}"`);
      }
    }
    // Tenant scope derived via the owning notification (join-back pattern).
    expect(sql).toContain('"notifications"."institution_id" = "app_security"."validated_membership_institution"()');
  });

  it("cascades deletion from the notification", () => {
    expect(sql).toContain(
      'FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade',
    );
    expect(sql).toContain(
      'FOREIGN KEY ("intent_id") REFERENCES "public"."notification_delivery_intents"("id") ON DELETE cascade',
    );
  });

  it("contains no data backfill — legacy notifications never gain intents", () => {
    // No data statements at all: no INSERTs and no UPDATE "<table>" SET ...
    // (the only "UPDATE" text allowed is FK `ON UPDATE no action`).
    expect(sql.toUpperCase()).not.toContain("INSERT INTO");
    expect(sql).not.toMatch(/UPDATE\s+"/i);
  });
});

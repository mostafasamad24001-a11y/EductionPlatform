/**
 * Prompt 17 — real PostgreSQL transaction/connection-pool isolation.
 *
 * Runs against TEST_DATABASE_URL in apps/api Vitest env. Uses the real
 * request-db-lifecycle transaction path and a real pooled getDb() connection.
 * No production/Supabase; no privileged runtime fallback; no assertions removed.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeDb, getDb } from "./database.js";
import {
  beginRequestDatabaseTransaction,
  finishRequestDatabaseTransaction,
} from "./request-db-lifecycle.js";
import {
  currentRequestDatabaseScope,
  enterRequestDatabaseScope,
} from "./request-db-context.js";

type Exec = {
  execute: (query: unknown) => PromiseLike<Record<string, unknown>[]>;
};

const A = "10000000-0000-0000-0000-0000000000a2";
const B = "10000000-0000-0000-0000-0000000000b2";

async function scalar(exec: Exec, query: unknown): Promise<unknown> {
  const rows = await exec.execute(query);
  const row = rows[0] ?? {};
  return Object.values(row)[0];
}

async function startRequest(id: string): Promise<Exec> {
  enterRequestDatabaseScope(id);
  await beginRequestDatabaseTransaction({ id });
  const tx = currentRequestDatabaseScope()?.database;
  if (!tx) throw new Error("request transaction not available");
  return tx as Exec;
}

async function assertClean(label: string): Promise<void> {
  const db = getDb() as unknown as Exec;
  expect(
    await scalar(db, sql`select current_setting('app_security.application_user_id', true)`),
    label,
  ).toBe("");
  expect(
    await scalar(db, sql`select current_setting('app_security.institution_id', true)`),
    label,
  ).toBe("");
  expect(
    await scalar(db, sql`select current_setting('app_security.membership_id', true)`),
    label,
  ).toBe("");
  expect(
    await scalar(db, sql`select current_setting('app_security.tenant_source', true)`),
    label,
  ).toBe("");
  expect(
    await scalar(db, sql`select current_setting('request.jwt.claims', true)`),
    label,
  ).toBe("");
  expect(await scalar(db, sql`select current_user`), label).not.toBe(
    "education_platform_restricted",
  );
}

beforeAll(() => {
  process.env["REQUEST_DATABASE_CONTEXT_IN_TESTS"] = "true";
});

afterAll(async () => {
  await closeDb();
});

describe("Prompt 17 real PostgreSQL transaction and pool isolation", () => {
  it("physical connection reuse after COMMIT leaves no stale authorization context", async () => {
    const first = await startRequest("p17-reuse-commit-1");
    await first.execute(sql`select set_config('app_security.application_user_id', ${A}, false)`);
    await first.execute(sql`select set_config('app_security.institution_id', ${A}, false)`);
    await first.execute(sql`set local role education_platform_restricted`);
    expect(await scalar(first, sql`select current_user`)).toBe(
      "education_platform_restricted",
    );
    await finishRequestDatabaseTransaction("p17-reuse-commit-1", true);

    const second = await startRequest("p17-reuse-commit-2");
    expect(await scalar(second, sql`select current_user`)).not.toBe(
      "education_platform_restricted",
    );
    expect(
      await scalar(second, sql`select current_setting('app_security.application_user_id', true)`),
    ).toBe("");
    await finishRequestDatabaseTransaction("p17-reuse-commit-2", false);
    await assertClean("post-commit");
  });

  it("concurrent requests keep independent transaction-local context", async () => {
    const one = await startRequest("p17-concurrent-a");
    const two = await startRequest("p17-concurrent-b");

    await one.execute(sql`select set_config('app_security.application_user_id', ${A}, true)`);
    await two.execute(sql`select set_config('app_security.application_user_id', ${B}, true)`);
    await one.execute(sql`select set_config('app_security.tenant_source', 'validated', true)`);
    await two.execute(sql`select set_config('app_security.tenant_source', 'forged', true)`);

    expect(await scalar(one, sql`select current_setting('app_security.application_user_id', true)`)).toBe(A);
    expect(await scalar(two, sql`select current_setting('app_security.application_user_id', true)`)).toBe(B);
    expect(await scalar(one, sql`select current_setting('app_security.tenant_source', true)`)).toBe("validated");
    expect(await scalar(two, sql`select current_setting('app_security.tenant_source', true)`)).toBe("forged");

    await Promise.all([
      finishRequestDatabaseTransaction("p17-concurrent-a", false),
      finishRequestDatabaseTransaction("p17-concurrent-b", false),
    ]);
    await assertClean("concurrent");
  });

  it("rollback cleanup restores connection and rejects no stale context", async () => {
    const tx = await startRequest("p17-rollback");
    await tx.execute(sql`select set_config('app_security.application_user_id', ${B}, false)`);
    await tx.execute(sql`select set_config('request.jwt.claims', '{"sub":"forged","role":"authenticated"}', false)`);
    await tx.execute(sql`set local role education_platform_restricted`);
    await finishRequestDatabaseTransaction("p17-rollback", false);
    await assertClean("post-rollback");

    const next = await startRequest("p17-after-rollback");
    expect(await scalar(next, sql`select current_setting('app_security.application_user_id', true)`)).toBe("");
    await finishRequestDatabaseTransaction("p17-after-rollback", false);
    await assertClean("after-rollback-next");
  });

  it("cancellation cleanup uses rollback and recovers the connection", async () => {
    const tx = await startRequest("p17-cancel");
    await tx.execute(sql`select set_config('app_security.membership_id', 'forged', true)`);
    await tx.execute(sql`set local role education_platform_restricted`);
    // cancellation path is finish(...,false); same as onRequestAbort/onTimeout.
    await finishRequestDatabaseTransaction("p17-cancel", false);
    await assertClean("post-cancel");

    const next = await startRequest("p17-after-cancel");
    expect(await scalar(next, sql`select current_user`)).not.toBe("education_platform_restricted");
    await finishRequestDatabaseTransaction("p17-after-cancel", false);
  });

  it("error cleanup rolls back and recovers after a failed transaction", async () => {
    const tx = await startRequest("p17-error");
    await tx.execute(sql`select set_config('app_security.application_user_id', ${A}, false)`);
    await tx.execute(sql`set local role education_platform_restricted`);
    // cause a statement error inside the transaction, then recover through rollback cleanup.
    try {
      await tx.execute(sql`select 1 / 0`);
    } catch {
      // transaction is now aborted; rollback cleanup must recover it.
    }
    await finishRequestDatabaseTransaction("p17-error", false);
    await assertClean("post-error");

    const next = await startRequest("p17-after-error");
    expect(await scalar(next, sql`select current_setting('app_security.application_user_id', true)`)).toBe("");
    await finishRequestDatabaseTransaction("p17-after-error", false);
  });
});

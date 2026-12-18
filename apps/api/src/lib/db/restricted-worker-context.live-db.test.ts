/**
 * Prompt 19 — restricted worker DB context isolation (real PostgreSQL).
 *
 * Verifies worker transactions run under restricted role, cannot inherit stale
 * request/user GUC identity from pooled connections, and clean up before commit.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeDb, getDb } from "./database.js";
import { withRestrictedWorkerRole } from "./restricted-worker-context.js";

type Exec = { execute: (query: unknown) => PromiseLike<Record<string, unknown>[]> };

async function scalar(exec: Exec, query: unknown): Promise<unknown> {
  const rows = await exec.execute(query);
  return Object.values(rows[0] ?? {})[0];
}

async function assertPoolClean(): Promise<void> {
  const db = getDb() as unknown as Exec;
  expect(await scalar(db, sql`select current_setting('app_security.application_user_id', true)`)).toBe("");
  expect(await scalar(db, sql`select current_setting('app_security.institution_id', true)`)).toBe("");
  expect(await scalar(db, sql`select current_setting('request.jwt.claims', true)`)).toBe("");
  expect(await scalar(db, sql`select current_setting('app_security.tenant_source', true)`)).toBe("");
  expect(await scalar(db, sql`select current_user`)).not.toBe("education_platform_restricted");
}

beforeAll(() => {
  process.env["REQUEST_DATABASE_CONTEXT_IN_TESTS"] = "true";
});

afterAll(async () => {
  await closeDb();
});

describe("Prompt 19 restricted worker context", () => {
  it("runs worker work as restricted role with clean transaction context", async () => {
    const db = getDb();
    const seen = await withRestrictedWorkerRole(db, async (tx) => {
      const t = tx as unknown as Exec;
      return {
        role: await scalar(t, sql`select current_user`),
        appUser: await scalar(t, sql`select current_setting('app_security.application_user_id', true)`),
        inst: await scalar(t, sql`select current_setting('app_security.institution_id', true)`),
        jwt: await scalar(t, sql`select current_setting('request.jwt.claims', true)`),
      };
    });

    expect(seen.role).toBe("education_platform_restricted");
    expect(seen.appUser).toBe("");
    expect(seen.inst).toBe("");
    expect(seen.jwt).toBe("");
    await assertPoolClean();
  });

  it("does not inherit stale request GUCs left on a pooled connection", async () => {
    const db = getDb() as unknown as Exec;
    // Simulate stale session-level residue (should be impossible after Prompt 17, but defense-in-depth).
    await db.execute(sql`select set_config('app_security.application_user_id', '10000000-0000-0000-0000-0000000000a2', false)`);
    await db.execute(sql`select set_config('request.jwt.claims', '{"sub":"forged","role":"authenticated"}', false)`);
    await db.execute(sql`select set_config('app_security.tenant_source', 'validated', false)`);

    const seen = await withRestrictedWorkerRole(getDb(), async (tx) => {
      const t = tx as unknown as Exec;
      return {
        appUser: await scalar(t, sql`select current_setting('app_security.application_user_id', true)`),
        jwt: await scalar(t, sql`select current_setting('request.jwt.claims', true)`),
        source: await scalar(t, sql`select current_setting('app_security.tenant_source', true)`),
        role: await scalar(t, sql`select current_user`),
      };
    });

    expect(seen.role).toBe("education_platform_restricted");
    expect(seen.appUser).toBe("");
    expect(seen.jwt).toBe("");
    expect(seen.source).toBe("");
    await assertPoolClean();
  });

  it("cleans up after worker error and keeps pool reusable", async () => {
    const db = getDb();
    await expect(
      withRestrictedWorkerRole(db, async (tx) => {
        const t = tx as unknown as Exec;
        await t.execute(sql`select set_config('app_security.application_user_id', 'leak', true)`);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    await assertPoolClean();
    const after = await withRestrictedWorkerRole(db, async (tx) => {
      const t = tx as unknown as Exec;
      return scalar(t, sql`select current_setting('app_security.application_user_id', true)`);
    });
    expect(after).toBe("");
    await assertPoolClean();
  });
});

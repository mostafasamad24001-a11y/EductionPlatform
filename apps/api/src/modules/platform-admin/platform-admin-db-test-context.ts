import { eq, sql } from "drizzle-orm";
import {
  withRestrictedRequestContext,
  type ClaimBridgeClient,
  type ClaimBridgeExecutor,
} from "@education-template/database";
import { application_users, platform_administrators } from "@education-template/database/schema";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@education-template/database/schema";
import { randomUuid } from "@education-template/database/tests/helpers";

type TestDatabase = PostgresJsDatabase<typeof schema>;

/**
 * Live directory tests must exercise the same trusted claims and restricted
 * database role used by API requests. The fixture rows themselves are created
 * by the test database owner before the proxy is used by service repositories.
 */
export async function createPlatformAdminDbTestContext(ownerDb: TestDatabase): Promise<{
  serviceDb: TestDatabase;
  cleanup: () => Promise<void>;
}> {
  const authSubjectId = randomUuid();
  const email = `platform-db-test-${authSubjectId}@test.example.com`;
  await ownerDb.execute(sql`
    INSERT INTO "auth"."users" ("id") VALUES (${authSubjectId}::uuid)
  `);
  const [user] = await ownerDb
    .insert(application_users)
    .values({
      auth_user_id: authSubjectId,
      email,
      display_name: "Platform Directory Test",
      status: "active",
    })
    .returning({ id: application_users.id });
  if (!user) throw new Error("Could not create platform database test user");
  const [administrator] = await ownerDb
    .insert(platform_administrators)
    .values({ user_id: user.id, status: "active" })
    .returning({ id: platform_administrators.id });
  if (!administrator) {
    throw new Error("Could not create platform database test administrator");
  }

  const context = {
    claims: { sub: authSubjectId, role: "authenticated" as const },
  };
  const claimBridgeClient = ownerDb as unknown as ClaimBridgeClient;
  const serviceDb = new Proxy(ownerDb, {
    get(target, property) {
      if (property === "execute") {
        return (query: unknown) =>
          withRestrictedRequestContext(claimBridgeClient, context, (tx) =>
            Promise.resolve(
              tx.execute(query as Parameters<ClaimBridgeClient["execute"]>[0]),
            ),
          );
      }
      if (property === "transaction") {
        return (callback: unknown) =>
          withRestrictedRequestContext(claimBridgeClient, context, (tx) =>
            (callback as (tx: ClaimBridgeExecutor) => Promise<unknown>)(tx),
          );
      }
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as TestDatabase;

  return {
    serviceDb,
    cleanup: async () => {
      await ownerDb
        .delete(platform_administrators)
        .where(eq(platform_administrators.id, administrator.id));
      await ownerDb
        .delete(application_users)
        .where(eq(application_users.id, user.id));
      await ownerDb.execute(sql`
        DELETE FROM "auth"."users" WHERE "id" = ${authSubjectId}::uuid
      `);
    },
  };
}

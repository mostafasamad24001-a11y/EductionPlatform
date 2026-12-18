import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCiRoleEnvironment } from "./ci-bootstrap-roles.mjs";

const dev = "postgresql://postgres:fixture@localhost:5432/app_dev";
const testDb = "postgresql://postgres:fixture@localhost:5432/app_test";
const env = {
  CI: "true", GITHUB_ACTIONS: "true", NODE_ENV: "test",
  DB_TEST_CONFIRMATION: "development", DATABASE_URL: dev,
  DATABASE_MIGRATION_URL: dev, TEST_DATABASE_URL: testDb,
  TEST_DATABASE_ROLE_PASSWORD: "a".repeat(64),
};

test("accepts only the declared authenticated CI fixture", () => {
  const result = validateCiRoleEnvironment(env);
  assert.equal(new URL(result.admin).pathname, "/postgres");
  assert.equal(result.dev, dev);
  assert.equal(result.test, testDb);
});

for (const change of [
  { CI: "" }, { GITHUB_ACTIONS: "" }, { NODE_ENV: "production" },
  { DB_TEST_CONFIRMATION: "" },
  { DATABASE_URL: dev.replace("localhost", "production.invalid") },
  { TEST_DATABASE_URL: dev },
  { TEST_DATABASE_URL: testDb.replace("5432", "55449") },
  { TEST_DATABASE_URL: testDb.replace("postgres:fixture", "app:fixture") },
  { TEST_DATABASE_URL: testDb.replace("postgres:fixture", "postgres:different") },
  { DATABASE_MIGRATION_URL: testDb },
  { DATABASE_MIGRATION_URL: dev + "?sslmode=disable" },
  { TEST_DATABASE_ROLE_PASSWORD: "'; DROP ROLE postgres; --" },
  { TEST_DATABASE_ROLE_PASSWORD: "" },
]) {
  test(`rejects unsafe fixture configuration: ${Object.keys(change)[0]}`, () => {
    assert.throws(() => validateCiRoleEnvironment({ ...env, ...change }));
  });
}

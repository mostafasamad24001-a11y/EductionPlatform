import { defineConfig } from "vitest/config";

/**
 * Vitest config for database integration tests.
 *
 * Requires TEST_DATABASE_URL environment variable.
 * Tests will refuse to run if TEST_DATABASE_URL is not set.
 */
export default defineConfig({
  test: {
    include: ["tests/**/*.db.test.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Every suite shares ONE database (TEST_DATABASE_URL) and some suites use
    // table-wide cleanup (e.g. TRUNCATE audit_logs in afterAll) or cross-scoped
    // deletes. Running files in parallel makes those cleanups race other
    // suites' fixtures, so database test files run strictly one at a time.
    fileParallelism: false,
  },
});

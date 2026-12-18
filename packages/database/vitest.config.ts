import { defineConfig } from "vitest/config";

/**
 * Default vitest config — excludes database integration tests.
 * Database tests require TEST_DATABASE_URL and use vitest.config.db.ts.
 */
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["tests/**"],
  },
});

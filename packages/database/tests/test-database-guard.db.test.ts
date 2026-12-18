/**
 * Unit tests for the fail-closed test-database guard
 * (src/env/test-database-guard.ts).
 *
 * No live connection is opened: the guard only inspects environment values,
 * so these cases run in the `db:test` suite without touching a database.
 *
 * Covered contract:
 *   1. missing TEST_DATABASE_URL / wrong DB_TEST_CONFIRMATION -> throw
 *   2. TEST_DATABASE_URL equal to DATABASE_URL -> throw (exact and after
 *      normalisation of user, host alias, port, query and casing)
 *   3. remote host or production/reserved database name -> throw
 *   4. unparseable or non-postgres targets -> throw (fail closed)
 *   5. a correctly split local environment -> returns the test identity
 *
 * Error messages are asserted to name keys only - never a value.
 */
import { describe, it, expect } from "vitest";
import {
  TestDatabaseGuardError,
  assertLocalDevelopmentDatabaseUrl,
  assertSafeTestDatabaseUrl,
  databaseIdentityKey,
  normalizeDatabaseIdentity,
} from "../src/env/test-database-guard.js";

const DEV = "postgresql://postgres@127.0.0.1:55432/education_platform_dev";
const TEST = "postgresql://postgres@127.0.0.1:55432/education_grades_validation";

function safeEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    DATABASE_URL: DEV,
    TEST_DATABASE_URL: TEST,
    DB_TEST_CONFIRMATION: "development",
    ...overrides,
  };
}

function guardError(run: () => unknown): TestDatabaseGuardError {
  try {
    run();
  } catch (error) {
    if (error instanceof TestDatabaseGuardError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected TestDatabaseGuardError, but nothing was thrown");
}

describe("assertSafeTestDatabaseUrl - presence and confirmation", () => {
  it("throws when TEST_DATABASE_URL is missing", () => {
    const error = guardError(() =>
      assertSafeTestDatabaseUrl(
        safeEnv({ TEST_DATABASE_URL: undefined }),
      ),
    );
    expect(error.message).toContain("TEST_DATABASE_URL");
  });

  it("throws when TEST_DATABASE_URL is blank", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(safeEnv({ TEST_DATABASE_URL: "   " })),
    ).toThrow(TestDatabaseGuardError);
  });

  it("throws when DB_TEST_CONFIRMATION is missing", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(safeEnv({ DB_TEST_CONFIRMATION: undefined })),
    ).toThrow(/DB_TEST_CONFIRMATION/);
  });

  it("throws when DB_TEST_CONFIRMATION is any value other than development", () => {
    for (const value of ["", "  ", "Production", "prod", "true"]) {
      expect(() =>
        assertSafeTestDatabaseUrl(safeEnv({ DB_TEST_CONFIRMATION: value })),
      ).toThrow(/DB_TEST_CONFIRMATION/);
    }
  });
});

describe("assertSafeTestDatabaseUrl - dev database used as the test database", () => {
  it("throws when TEST_DATABASE_URL is byte-for-byte DATABASE_URL", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(safeEnv({ TEST_DATABASE_URL: DEV })),
    ).toThrow(/different database than DATABASE_URL/);
  });

  it("throws when only credentials differ", () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        ...safeEnv(),
        DATABASE_URL: "postgresql://postgres:secret@127.0.0.1:55432/education_platform_dev",
        TEST_DATABASE_URL:
          "postgresql://other:secret@127.0.0.1:55432/education_platform_dev",
      }),
    ).toThrow(/different database than DATABASE_URL/);
  });

  it("throws when the host is written as an alias (localhost vs 127.0.0.1)", () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        ...safeEnv(),
        DATABASE_URL: "postgresql://postgres@localhost:55432/education_platform_dev",
        TEST_DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/education_platform_dev",
      }),
    ).toThrow(/different database than DATABASE_URL/);
  });

  it("throws when one side omits the default port", () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        ...safeEnv(),
        DATABASE_URL: "postgresql://postgres@127.0.0.1/education_platform_dev",
        TEST_DATABASE_URL: "postgresql://postgres@127.0.0.1:5432/education_platform_dev",
      }),
    ).toThrow(/different database than DATABASE_URL/);
  });

  it("throws when only the URL casing differs", () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        ...safeEnv(),
        DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/Education_Platform_Dev",
        TEST_DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/education_platform_dev",
      }),
    ).toThrow(/different database than DATABASE_URL/);
  });

  it("throws when the targets differ only by query parameters", () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        ...safeEnv(),
        DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/education_platform_dev",
        TEST_DATABASE_URL:
          "postgresql://postgres@127.0.0.1:55432/education_platform_dev?sslmode=disable",
      }),
    ).toThrow(/different database than DATABASE_URL/);
  });

  it("throws when TEST_DATABASE_URL equals DATABASE_MIGRATION_URL", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        safeEnv({
          DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/education_platform_dev",
          DATABASE_MIGRATION_URL:
            "postgresql://postgres@127.0.0.1:55432/education_platform_dev_copy",
          TEST_DATABASE_URL:
            "postgresql://postgres@127.0.0.1:55432/education_platform_dev_copy",
        }),
      ),
    ).toThrow(/different database than DATABASE_MIGRATION_URL/);
  });

  it("cannot prove distinctness when DATABASE_URL is unparseable - fail closed", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(safeEnv({ DATABASE_URL: "not-a-url" })),
    ).toThrow(/DATABASE_URL must be a valid PostgreSQL connection URL/);
  });
});

describe("assertSafeTestDatabaseUrl - locality and naming", () => {
  it("throws for a remote host", () => {
    const remoteTargets = [
      "postgresql://postgres@db.example.com:5432/app_test",
      "postgresql://postgres@10.0.0.5:5432/app_test",
      "postgresql://postgres@[2001:db8::1]:5432/app_test",
    ];
    for (const testUrl of remoteTargets) {
      expect(() =>
        assertSafeTestDatabaseUrl(safeEnv({ TEST_DATABASE_URL: testUrl })),
      ).toThrow(/loopback/);
    }
  });

  it("throws for a production-named database", () => {
    for (const name of ["education_prod", "education_production", "prod"]) {
      expect(() =>
        assertSafeTestDatabaseUrl({
          ...safeEnv(),
          TEST_DATABASE_URL: `postgresql://postgres@127.0.0.1:55432/${name}`,
        }),
      ).toThrow(/production/);
    }
  });

  it("accepts ordinary database names (no false positive on normal words)", () => {
    for (const name of [
      "education_grades_validation",
      "app_test",
      "app_dev",
      "product_catalogue",
      "products",
    ]) {
      expect(() =>
        assertSafeTestDatabaseUrl(
          safeEnv({ TEST_DATABASE_URL: `postgresql://postgres@127.0.0.1:55432/${name}` }),
        ),
      ).not.toThrow();
    }
  });

  it("throws for a maintenance database", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        safeEnv({
          TEST_DATABASE_URL: "postgresql://postgres@127.0.0.1:55432/postgres",
        }),
      ),
    ).toThrow(/production or maintenance/);
  });
});

describe("assertSafeTestDatabaseUrl - malformed targets", () => {
  const bad: Array<[string, string]> = [
    ["not a url", "postgresql"],
    ["https://example.com/db", "scheme"],
    ["postgresql://127.0.0.1", "database name"],
    ["postgresql://user@/db", "host"],
  ];

  for (const [value, what] of bad) {
    it(`throws for a target missing a valid ${what}`, () => {
      expect(() =>
        assertSafeTestDatabaseUrl(safeEnv({ TEST_DATABASE_URL: value })),
      ).toThrow(TestDatabaseGuardError);
    });
  }

  it("never echoes the rejected value in its message", () => {
    const secretish = "postgresql://user:hunter2@db.internal:5432/education_prod";
    const error = guardError(() =>
      assertSafeTestDatabaseUrl(safeEnv({ TEST_DATABASE_URL: secretish })),
    );
    expect(error.message).not.toContain("hunter2");
    expect(error.message).not.toContain("db.internal");
    expect(error.message).not.toContain("education_prod");
    expect(error.message).toContain("TEST_DATABASE_URL");
  });
});

describe("assertSafeTestDatabaseUrl - correctly split local environment", () => {
  it("accepts distinct local targets and returns the test identity", () => {
    const identity = assertSafeTestDatabaseUrl(safeEnv());
    expect(identity.scope).toBe("loopback");
    expect(identity.host).toBe("localhost");
    expect(identity.port).toBe(55432);
    expect(identity.database).toBe("education_grades_validation");
  });

  it("accepts when DATABASE_MIGRATION_URL is absent", () => {
    expect(() => assertSafeTestDatabaseUrl(safeEnv())).not.toThrow();
  });
});

describe("assertLocalDevelopmentDatabaseUrl", () => {
  it("throws when DATABASE_URL is missing", () => {
    expect(() =>
      assertLocalDevelopmentDatabaseUrl({ DATABASE_URL: undefined }),
    ).toThrow(/DATABASE_URL is required/);
  });

  it("throws for a remote host", () => {
    expect(() =>
      assertLocalDevelopmentDatabaseUrl({
        DATABASE_URL: "postgresql://postgres@db.internal:5432/app",
      }),
    ).toThrow(/loopback/);
  });

  it("throws for a production or maintenance database name", () => {
    expect(() =>
      assertLocalDevelopmentDatabaseUrl({
        DATABASE_URL: "postgresql://postgres@127.0.0.1:5432/app_production",
      }),
    ).toThrow(/production or maintenance/);
    expect(() =>
      assertLocalDevelopmentDatabaseUrl({
        DATABASE_URL: "postgresql://postgres@127.0.0.1:5432/postgres",
      }),
    ).toThrow(/production or maintenance/);
  });

  it("returns the local identity for a valid target", () => {
    const identity = assertLocalDevelopmentDatabaseUrl({
      DATABASE_URL: DEV,
    });
    expect(identity.database).toBe("education_platform_dev");
  });
});

describe("normalizeDatabaseIdentity / databaseIdentityKey", () => {
  it("collapses loopback aliases and default ports to one key", () => {
    const a = normalizeDatabaseIdentity(
      "postgresql://postgres@127.0.0.1/APP_TEST",
    );
    const b = normalizeDatabaseIdentity(
      "postgresql://postgres:pw@localhost:5432/app_test?sslmode=disable",
    );
    expect(databaseIdentityKey(a)).toBe(databaseIdentityKey(b));
  });

  it("keeps different databases apart", () => {
    const a = normalizeDatabaseIdentity(DEV);
    const b = normalizeDatabaseIdentity(TEST);
    expect(databaseIdentityKey(a)).not.toBe(databaseIdentityKey(b));
  });

  it("marks non-loopback hosts as remote", () => {
    expect(normalizeDatabaseIdentity("postgresql://h:5432/db").scope).toBe(
      "remote",
    );
    expect(normalizeDatabaseIdentity("postgresql://[::1]:5432/db").scope).toBe(
      "loopback",
    );
    expect(
      normalizeDatabaseIdentity("postgresql://127.0.0.9:5432/db").scope,
    ).toBe("loopback");
  });

  it("defaults an omitted port to 5432", () => {
    expect(normalizeDatabaseIdentity("postgresql://localhost/db").port).toBe(
      5432,
    );
  });

  it("rejects an out-of-range port", () => {
    expect(() =>
      normalizeDatabaseIdentity("postgresql://localhost:0/db"),
    ).toThrow(TestDatabaseGuardError);
    expect(() =>
      normalizeDatabaseIdentity("postgresql://localhost:70000/db"),
    ).toThrow(TestDatabaseGuardError);
  });
});

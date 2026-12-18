import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  EMPTY_DATABASE_SECURITY_CONTEXT,
  JWT_CLAIMS_SOURCES,
  SECURITY_CONTEXT_SETTINGS,
  APP_SECURITY_FUNCTIONS,
  assertUuid,
  clearTransactionSecurityContext,
  isUuid,
  readDatabaseSecurityContext,
  setTransactionSecurityContext,
  transactionSecurityContextStatement,
} from "./security-context.js";
import type { DatabaseSecurityContextExecutor } from "./security-context.js";

const INSTITUTION_ID = "11111111-2222-4333-8444-555555555555";
const APPLICATION_USER_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const MEMBERSHIP_ID = "99999999-8888-4777-8666-555555555555";

function compile(statement: ReturnType<typeof transactionSecurityContextStatement>) {
  return new PgDialect().sqlToQuery(statement);
}

interface RecordedExecutor extends DatabaseSecurityContextExecutor {
  readonly calls: unknown[];
}

function createExecutor(
  rows: Record<string, unknown>[] = [],
): RecordedExecutor {
  const calls: unknown[] = [];
  return {
    calls,
    execute<TRow extends Record<string, unknown>>(
      _query: unknown,
    ): PromiseLike<TRow[]> {
      calls.push(_query);
      return Promise.resolve(rows as TRow[]);
    },
  };
}

describe("security context uuid helpers", () => {
  it("accepts uuids and rejects everything else", () => {
    expect(isUuid(INSTITUTION_ID)).toBe(true);
    expect(isUuid(INSTITUTION_ID.toUpperCase())).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid("")).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(undefined)).toBe(false);

    expect(assertUuid("institutionId", INSTITUTION_ID)).toBe(INSTITUTION_ID);
    expect(() => assertUuid("institutionId", "nope")).toThrow(
      "institutionId must be a UUID",
    );
    expect(() => assertUuid("applicationUserId", 42)).toThrow(TypeError);
  });
});

describe("transactionSecurityContextStatement", () => {
  it("writes every field with set_config(..., is_local => true)", () => {
    const { sql: text, params } = compile(
      transactionSecurityContextStatement({
        authSubject: "subject-1",
        applicationUserId: APPLICATION_USER_ID,
        institutionId: INSTITUTION_ID,
        membershipId: MEMBERSHIP_ID,
        platformAdmin: true,
      }),
    );

    expect(text.match(/set_config\(/g)).toHaveLength(6);
    expect(text.match(/, true\)/g)).toHaveLength(6);

    expect(params).toEqual([
      SECURITY_CONTEXT_SETTINGS.authSubject,
      "subject-1",
      SECURITY_CONTEXT_SETTINGS.applicationUserId,
      APPLICATION_USER_ID,
      SECURITY_CONTEXT_SETTINGS.institutionId,
      INSTITUTION_ID,
      SECURITY_CONTEXT_SETTINGS.membershipId,
      MEMBERSHIP_ID,
      SECURITY_CONTEXT_SETTINGS.platformAdmin,
      "true",
      SECURITY_CONTEXT_SETTINGS.tenantSource,
      "",
    ]);
  });

  it("parameterizes values instead of inlining them", () => {
    const statement = transactionSecurityContextStatement({
      institutionId: INSTITUTION_ID,
    });
    const { sql: text, params } = compile(statement);

    expect(text).not.toContain(INSTITUTION_ID);
    expect(params).toContain(INSTITUTION_ID);
    expect(params.filter((value) => value === INSTITUTION_ID)).toHaveLength(1);
  });

  it("clears absent fields to the empty string", () => {
    const { params } = compile(
      transactionSecurityContextStatement(EMPTY_DATABASE_SECURITY_CONTEXT),
    );

    expect(params).toEqual([
      SECURITY_CONTEXT_SETTINGS.authSubject,
      "",
      SECURITY_CONTEXT_SETTINGS.applicationUserId,
      "",
      SECURITY_CONTEXT_SETTINGS.institutionId,
      "",
      SECURITY_CONTEXT_SETTINGS.membershipId,
      "",
      SECURITY_CONTEXT_SETTINGS.platformAdmin,
      "",
      SECURITY_CONTEXT_SETTINGS.tenantSource,
      "",
    ]);
  });

  it("encodes platformAdmin as true/false and clears it when absent", () => {
    expect(
      compile(
        transactionSecurityContextStatement({ platformAdmin: false }),
      ).params,
    ).toContain("false");
    expect(
      compile(transactionSecurityContextStatement({ platformAdmin: true }))
        .params,
    ).toContain("true");
    expect(
      compile(transactionSecurityContextStatement({})).params,
    ).not.toContain("false");
  });

  it("rejects malformed uuids and empty subjects before they reach SQL", () => {
    expect(() =>
      transactionSecurityContextStatement({ institutionId: "oops" }),
    ).toThrow("institutionId must be a UUID");
    expect(() =>
      transactionSecurityContextStatement({ applicationUserId: "oops" }),
    ).toThrow("applicationUserId must be a UUID");
    expect(() =>
      transactionSecurityContextStatement({ membershipId: "oops" }),
    ).toThrow("membershipId must be a UUID");
    expect(() =>
      transactionSecurityContextStatement({ authSubject: "   " }),
    ).toThrow("authSubject must be a non-empty string");
    expect(() =>
      transactionSecurityContextStatement({ authSubject: "x".repeat(256) }),
    ).toThrow("at most 255 characters");
  });

  it("exposes stable settings and function names", () => {
    expect(Object.values(SECURITY_CONTEXT_SETTINGS)).toEqual([
      "app_security.auth_subject",
      "app_security.application_user_id",
      "app_security.institution_id",
      "app_security.membership_id",
      "app_security.platform_admin",
      "app_security.tenant_source",
    ]);
    expect(APP_SECURITY_FUNCTIONS.institutionId).toBe(
      "app_security.institution_id",
    );
    expect(JWT_CLAIMS_SOURCES).toEqual([
      "request.jwt.claims",
      "app_security.jwt_claims",
    ]);
  });
});

describe("setTransactionSecurityContext", () => {
  it("executes exactly one statement on the transaction executor", async () => {
    const executor = createExecutor();

    await setTransactionSecurityContext(executor, {
      institutionId: INSTITUTION_ID,
    });

    expect(executor.calls).toHaveLength(1);
  });

  it("propagates validation errors without touching the executor", async () => {
    const executor = createExecutor();

    await expect(
      setTransactionSecurityContext(executor, { institutionId: "bad" }),
    ).rejects.toThrow("institutionId must be a UUID");
    expect(executor.calls).toHaveLength(0);
  });

  it("clears the context through clearTransactionSecurityContext", async () => {
    const executor = createExecutor();

    await clearTransactionSecurityContext(executor);

    expect(executor.calls).toHaveLength(1);
    const recorded = new PgDialect().sqlToQuery(
      executor.calls[0] as Parameters<typeof compile>[0],
    );
    const cleared = compile(
      transactionSecurityContextStatement(EMPTY_DATABASE_SECURITY_CONTEXT),
    );
    expect(recorded.params).toEqual(cleared.params);
  });
});

describe("readDatabaseSecurityContext", () => {
  it("maps helper function results onto the resolved context", async () => {
    const executor = createExecutor([
      {
        auth_subject: "subject-1",
        application_user_id: APPLICATION_USER_ID,
        institution_id: INSTITUTION_ID,
        membership_id: MEMBERSHIP_ID,
        is_platform_admin: true,
      },
    ]);

    const resolved = await readDatabaseSecurityContext(executor);

    expect(resolved).toEqual({
      authSubject: "subject-1",
      applicationUserId: APPLICATION_USER_ID,
      institutionId: INSTITUTION_ID,
      membershipId: MEMBERSHIP_ID,
      platformAdmin: true,
    });
  });

  it("calls the helper functions by name", async () => {
    const executor = createExecutor();

    await readDatabaseSecurityContext(executor);

    expect(executor.calls).toHaveLength(1);
    const compiled = new PgDialect().sqlToQuery(
      executor.calls[0] as Parameters<typeof compile>[0],
    );
    const readerFunctions = [
      APP_SECURITY_FUNCTIONS.authSubject,
      APP_SECURITY_FUNCTIONS.applicationUserId,
      APP_SECURITY_FUNCTIONS.institutionId,
      APP_SECURITY_FUNCTIONS.membershipId,
      APP_SECURITY_FUNCTIONS.isPlatformAdmin,
    ];
    for (const fn of readerFunctions) {
      expect(compiled.sql).toContain(`${fn}()`);
    }
    expect(compiled.sql).not.toContain(APP_SECURITY_FUNCTIONS.jwtSource);
  });

  it("falls back to a fully unauthenticated context", async () => {
    const executor = createExecutor([]);

    const resolved = await readDatabaseSecurityContext(executor);

    expect(resolved).toEqual({
      authSubject: null,
      applicationUserId: null,
      institutionId: null,
      membershipId: null,
      platformAdmin: false,
    });
  });

  it("treats null database values and non-true admin flags as unauthenticated", async () => {
    const executor = createExecutor([
      {
        auth_subject: null,
        application_user_id: null,
        institution_id: null,
        membership_id: null,
        is_platform_admin: null,
      },
    ]);

    expect(await readDatabaseSecurityContext(executor)).toEqual({
      authSubject: null,
      applicationUserId: null,
      institutionId: null,
      membershipId: null,
      platformAdmin: false,
    });
  });
});

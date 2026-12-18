import { describe, expect, it } from "vitest";
import { parseDatabaseConfig } from "./database-client.types.js";

const LOCAL_URL = "postgresql://runner@127.0.0.1:55432/education_platform_dev";
const REMOTE_URL = "postgresql://app@db.example.test:5432/education";

describe("parseDatabaseConfig — runtime connection contract", () => {
  it("uses DATABASE_URL only, never migration credentials", () => {
    const config = parseDatabaseConfig({
      DATABASE_URL: LOCAL_URL,
      DATABASE_MIGRATION_URL: "postgresql://admin@db.example.test:5432/education",
    });
    expect(config.connectionString).toBe(LOCAL_URL);
  });

  it("fails closed when only the migration URL is present", () => {
    expect(() =>
      parseDatabaseConfig({
        DATABASE_MIGRATION_URL: "postgresql://admin@db.example.test:5432/education",
      }),
    ).toThrow(/DATABASE_URL is required/);
  });

  it("keeps local development independent of Supabase and TLS credentials", () => {
    const config = parseDatabaseConfig({ DATABASE_URL: LOCAL_URL, NODE_ENV: "development" });
    expect(config.sslMode).toBeUndefined();
    expect(config.connectionString).toBe(LOCAL_URL);
  });

  it("requires a remote PostgreSQL target and verified TLS in production", () => {
    const config = parseDatabaseConfig({ DATABASE_URL: REMOTE_URL, NODE_ENV: "production" });
    expect(config.sslMode).toBe("verify-full");
    expect(() =>
      parseDatabaseConfig({
        DATABASE_URL: LOCAL_URL,
        NODE_ENV: "production",
      }),
    ).toThrow(/remote production database/);
  });

  it("rejects production URLs that explicitly disable TLS", () => {
    expect(() =>
      parseDatabaseConfig({
        DATABASE_URL: `${REMOTE_URL}?sslmode=disable`,
        NODE_ENV: "production",
      }),
    ).toThrow(/must not disable TLS/);
  });

  it("keeps the existing driver pool default and bounds attempts", () => {
    const config = parseDatabaseConfig({ DATABASE_URL: LOCAL_URL });
    expect(config.maxConnections).toBe(10);
    expect(config.idleTimeoutSeconds).toBe(30);
    expect(config.connectTimeoutSeconds).toBe(10);
  });

  it("supports validated pool sizing and disables prepares for transaction poolers", () => {
    const config = parseDatabaseConfig({
      DATABASE_URL: LOCAL_URL,
      DATABASE_POOL_MAX: "4",
      DATABASE_IDLE_TIMEOUT_SECONDS: "45",
      DATABASE_CONNECT_TIMEOUT_SECONDS: "7",
      USE_PREPARED_STATEMENTS: "false",
    });
    expect(config.maxConnections).toBe(4);
    expect(config.idleTimeoutSeconds).toBe(45);
    expect(config.connectTimeoutSeconds).toBe(7);
    expect(config.prepareStatements).toBe(false);
  });

  it("rejects invalid pool values without including connection details", () => {
    expect(() =>
      parseDatabaseConfig({
        DATABASE_URL: LOCAL_URL,
        DATABASE_POOL_MAX: "101",
      }),
    ).toThrow(/DATABASE_POOL_MAX/);
  });

  it("passes optional server timeouts through without imposing a statement timeout by default", () => {
    const defaultConfig = parseDatabaseConfig({ DATABASE_URL: LOCAL_URL });
    expect(defaultConfig.connectionParameters).toEqual({});

    const boundedConfig = parseDatabaseConfig({
      DATABASE_URL: LOCAL_URL,
      DATABASE_STATEMENT_TIMEOUT_MS: "60000",
      DATABASE_LOCK_TIMEOUT_MS: "5000",
      DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS: "120000",
    });
    expect(boundedConfig.connectionParameters).toEqual({
      statement_timeout: 60_000,
      lock_timeout: 5_000,
      idle_in_transaction_session_timeout: 120_000,
    });
  });
});

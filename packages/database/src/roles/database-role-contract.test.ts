import { afterEach, describe, expect, it } from "vitest";
import {
  DATABASE_MIGRATION_OBJECT_ROLE,
  DATABASE_ROLE_NAMES,
  DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY,
  DATABASE_ROLE_PROVISIONING_URL,
  ROLE_ARCHITECTURE_DEFINITIONS,
  ROLE_ARCHITECTURE_MARKER,
  RoleArchitectureError,
  expectedRoleDefinition,
  parseMigrationObjectRole,
  parseRoleProvisioningTarget,
  quoteRoleIdentifier,
} from "./database-role-contract.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

let temporaryDirectory: string | undefined;

function makeFixture() {
  temporaryDirectory = mkdtempSync(join(tmpdir(), "p10-role-arch-abcdef-"));
  const dataDirectory = resolve(temporaryDirectory);
  const marker = {
    purpose: "education-platform-role-architecture",
    disposable: true,
    clusterName: "p10_role_arch_abcdef123456",
    adminRole: "p10_cluster_admin",
    port: 58000,
    dataDirectory,
  };
  writeFileSync(join(dataDirectory, "PG_VERSION"), "16\n");
  writeFileSync(
    join(dataDirectory, ROLE_ARCHITECTURE_MARKER),
    JSON.stringify(marker),
  );
  return {
    dataDirectory,
    marker,
    env: {
      NODE_ENV: "test",
      [DATABASE_ROLE_PROVISIONING_URL]:
        "postgresql://p10_cluster_admin@127.0.0.1:58000/postgres",
      [DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY]: dataDirectory,
    },
  };
}

afterEach(() => {
  if (temporaryDirectory) {
    rmSync(temporaryDirectory, { recursive: true, force: true });
    temporaryDirectory = undefined;
  }
});

describe("isolated database role provisioning contract", () => {
  it("accepts only an explicitly marked temporary PostgreSQL cluster", () => {
    const fixture = makeFixture();
    const target = parseRoleProvisioningTarget(fixture.env);
    expect(target.dataDirectory).toBe(fixture.dataDirectory);
    expect(target.marker.clusterName).toBe(fixture.marker.clusterName);
    expect(target.url).toBe(fixture.env[DATABASE_ROLE_PROVISIONING_URL]);
  });

  it("rejects missing provisioning configuration without a fallback", () => {
    expect(() => parseRoleProvisioningTarget({})).toThrow(
      DATABASE_ROLE_PROVISIONING_URL,
    );
  });

  it("rejects production mode before opening a connection", () => {
    const fixture = makeFixture();
    expect(() =>
      parseRoleProvisioningTarget({ ...fixture.env, NODE_ENV: "production" }),
    ).toThrow(/unavailable in production mode/);
  });

  it.each([
    ["remote host", "postgresql://p10_cluster_admin@db.example.test:58000/postgres"],
    ["wrong database", "postgresql://p10_cluster_admin@127.0.0.1:58000/education_platform_test"],
    ["password", "postgresql://p10_cluster_admin:secret@127.0.0.1:58000/postgres"],
    ["shared default port", "postgresql://p10_cluster_admin@127.0.0.1:55432/postgres"],
    ["port mismatch", "postgresql://p10_cluster_admin@127.0.0.1:58001/postgres"],
  ])("rejects %s before target provisioning", (_label, url) => {
    const fixture = makeFixture();
    expect(() =>
      parseRoleProvisioningTarget({
        ...fixture.env,
        [DATABASE_ROLE_PROVISIONING_URL]: url,
      }),
    ).toThrow(RoleArchitectureError);
  });

  it("rejects a missing or mismatched cluster marker", () => {
    const fixture = makeFixture();
    writeFileSync(
      join(fixture.dataDirectory, ROLE_ARCHITECTURE_MARKER),
      JSON.stringify({ ...fixture.marker, port: 58001 }),
    );
    expect(() => parseRoleProvisioningTarget(fixture.env)).toThrow(
      /URL does not match the port/,
    );
  });

  it("keeps the owner non-login and the executor/runtime login-only", () => {
    expect(ROLE_ARCHITECTURE_DEFINITIONS).toEqual([
      {
        name: DATABASE_ROLE_NAMES.owner,
        login: false,
        inherit: false,
        ownerRole: true,
      },
      {
        name: DATABASE_ROLE_NAMES.migrator,
        login: true,
        inherit: false,
        ownerRole: false,
      },
      {
        name: DATABASE_ROLE_NAMES.runtime,
        login: true,
        inherit: false,
        ownerRole: false,
      },
    ]);
    expect(expectedRoleDefinition(DATABASE_ROLE_NAMES.owner)?.login).toBe(false);
  });

  it("quotes only allowlisted lowercase PostgreSQL identifiers", () => {
    expect(quoteRoleIdentifier(DATABASE_ROLE_NAMES.owner)).toBe(
      '"education_platform_owner"',
    );
    expect(() => quoteRoleIdentifier('owner"; DROP ROLE p10_cluster_admin;--')).toThrow(
      /safe lowercase PostgreSQL identifier/,
    );
  });

  it("requires an explicit migration URL for the optional object role", () => {
    expect(parseMigrationObjectRole({})).toBeNull();

    expect(() =>
      parseMigrationObjectRole({
        [DATABASE_MIGRATION_OBJECT_ROLE]: DATABASE_ROLE_NAMES.owner,
      }),
    ).toThrow(/requires an explicit DATABASE_MIGRATION_URL/);

    expect(
      parseMigrationObjectRole({
        DATABASE_MIGRATION_URL: "postgresql://migrator@127.0.0.1:58000/db",
        [DATABASE_MIGRATION_OBJECT_ROLE]: DATABASE_ROLE_NAMES.owner,
      }),
    ).toBe(DATABASE_ROLE_NAMES.owner);
  });

  it("does not return or expose the provisioning username as a secret", () => {
    const fixture = makeFixture();
    const target = parseRoleProvisioningTarget(fixture.env);
    expect(target.url).not.toContain(":secret@");
    expect(basename(target.dataDirectory)).toMatch(/^p10-role-arch-/);
  });
});

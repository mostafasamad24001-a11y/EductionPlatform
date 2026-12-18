import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

export const DATABASE_ROLE_NAMES = {
  owner: "education_platform_owner",
  migrator: "education_platform_migrator",
  runtime: "education_platform_runtime",
} as const;

export const DATABASE_ROLE_PROVISIONING_URL =
  "DATABASE_ROLE_PROVISIONING_URL" as const;
export const DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY =
  "DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY" as const;
export const DATABASE_MIGRATION_OBJECT_ROLE =
  "DATABASE_MIGRATION_OBJECT_ROLE" as const;

export const ROLE_ARCHITECTURE_MARKER = "role-architecture-cluster.json";

const SAFE_ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;
const SAFE_CLUSTER_NAME = /^p10_role_arch_[a-z0-9_]{1,40}$/;
const SAFE_DATA_DIRECTORY = /^p10-role-arch-[a-zA-Z0-9-]{6,48}$/;

const LEGACY_REQUEST_ROLE_NAMES = [
  "education_platform_anon",
  "education_platform_authenticated",
  "education_platform_restricted",
  "education_platform_rls_probe_role",
] as const;

export type DatabaseRoleName = keyof typeof DATABASE_ROLE_NAMES;

export interface RoleProvisioningMarker {
  readonly purpose: "education-platform-role-architecture";
  readonly disposable: true;
  readonly clusterName: string;
  readonly adminRole: "p10_cluster_admin";
  readonly port: number;
  readonly dataDirectory: string;
}

export interface RoleProvisioningTarget {
  readonly url: string;
  readonly dataDirectory: string;
  readonly marker: RoleProvisioningMarker;
}

export interface RoleDefinition {
  readonly name: string;
  readonly login: boolean;
  readonly inherit: boolean;
  readonly ownerRole: boolean;
}

export const ROLE_ARCHITECTURE_DEFINITIONS: readonly RoleDefinition[] = [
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
];

export class RoleArchitectureError extends Error {
  readonly category: string;

  constructor(category: string, message: string) {
    super(message);
    this.name = "RoleArchitectureError";
    this.category = category;
  }
}

function isInsideDirectory(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`);
}

function readProvisioningMarker(dataDirectory: string): RoleProvisioningMarker {
  const markerPath = resolve(dataDirectory, ROLE_ARCHITECTURE_MARKER);
  try {
    if (lstatSync(markerPath).isSymbolicLink() || !statSync(markerPath).isFile()) {
      throw new Error("invalid marker file");
    }
    const parsed = JSON.parse(readFileSync(markerPath, "utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("invalid marker content");
    }
    const marker = parsed as Partial<RoleProvisioningMarker>;
    if (
      marker.purpose !== "education-platform-role-architecture" ||
      marker.disposable !== true ||
      marker.adminRole !== "p10_cluster_admin" ||
      typeof marker.clusterName !== "string" ||
      !SAFE_CLUSTER_NAME.test(marker.clusterName) ||
      typeof marker.port !== "number" ||
      !Number.isInteger(marker.port) ||
      marker.port < 1024 ||
      marker.port > 65535 ||
      typeof marker.dataDirectory !== "string" ||
      marker.dataDirectory !== dataDirectory
    ) {
      throw new Error("invalid marker fields");
    }
    return marker as RoleProvisioningMarker;
  } catch {
    throw new RoleArchitectureError(
      "isolation",
      "The explicitly disposable PostgreSQL cluster marker is missing or invalid.",
    );
  }
}

/**
 * Parse and prove the local target before opening a PostgreSQL connection.
 * This guard intentionally requires a fresh temporary cluster marker; a
 * loopback hostname or disposable database name alone is not sufficient.
 */
export function parseRoleProvisioningTarget(
  env: Record<string, string | undefined>,
): RoleProvisioningTarget {
  if (env["NODE_ENV"]?.trim() === "production") {
    throw new RoleArchitectureError(
      "environment",
      "Role provisioning is unavailable in production mode.",
    );
  }

  const rawUrl = env[DATABASE_ROLE_PROVISIONING_URL]?.trim();
  const rawDirectory = env[DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY]?.trim();
  if (!rawUrl || !rawDirectory) {
    throw new RoleArchitectureError(
      "configuration",
      `${DATABASE_ROLE_PROVISIONING_URL} and ${DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY} are required.`,
    );
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new RoleArchitectureError(
      "configuration",
      `${DATABASE_ROLE_PROVISIONING_URL} must be a valid PostgreSQL URL.`,
    );
  }
  if (
    (url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
    url.hostname !== "127.0.0.1" ||
    !url.port ||
    Number(url.port) === 5432 ||
    Number(url.port) === 55432 ||
    url.pathname !== "/postgres" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== "" ||
    decodeURIComponent(url.username) !== "p10_cluster_admin"
  ) {
    throw new RoleArchitectureError(
      "target",
      "Provisioning accepts only the password-free loopback administrator URL for the marked PostgreSQL cluster.",
    );
  }

  let dataDirectory: string;
  let tempDirectory: string;
  try {
    if (lstatSync(rawDirectory).isSymbolicLink()) {
      throw new Error("symbolic link data directory");
    }
    dataDirectory = realpathSync(rawDirectory);
    tempDirectory = realpathSync(tmpdir());
    const directoryStat = statSync(dataDirectory);
    if (!directoryStat.isDirectory()) {
      throw new Error("not a directory");
    }
    if (
      typeof process.getuid === "function" &&
      directoryStat.uid !== process.getuid()
    ) {
      throw new Error("temporary cluster owned by a different account");
    }
    // Windows reports only coarse ACL-derived mode bits (for example 0o444 or
    // 0o666) for directories, so the POSIX group/other mask cannot be used
    // there. The remaining checks (non-symlink path, realpath inside tmpdir,
    // prompt-specific name, PG_VERSION and the signed marker) still establish
    // the disposable-cluster boundary on Windows.
    if (
      process.platform !== "win32" &&
      (directoryStat.mode & 0o077) !== 0
    ) {
      throw new Error("temporary cluster directory is accessible to other users");
    }
    if (basename(dataDirectory) === rawDirectory || !SAFE_DATA_DIRECTORY.test(basename(dataDirectory))) {
      throw new Error("unexpected directory name");
    }
    if (!isInsideDirectory(tempDirectory, dataDirectory)) {
      throw new Error("outside temporary directory");
    }
    const version = readFileSync(resolve(dataDirectory, "PG_VERSION"), "utf8").trim();
    if (!/^(15|16|17|18)$/.test(version)) {
      throw new Error("unsupported PostgreSQL version");
    }
  } catch {
    throw new RoleArchitectureError(
      "isolation",
      "The data directory must be a PostgreSQL 15+ cluster created under the temporary directory for this prompt.",
    );
  }

  const marker = readProvisioningMarker(dataDirectory);
  if (
    marker.port !== Number(url.port) ||
    decodeURIComponent(url.username) !== marker.adminRole
  ) {
    throw new RoleArchitectureError(
      "isolation",
      "The URL does not match the port and administrator recorded for the disposable cluster.",
    );
  }

  return { url: rawUrl, dataDirectory, marker };
}

export function parseMigrationObjectRole(
  env: Record<string, string | undefined>,
): string | null {
  const raw = env[DATABASE_MIGRATION_OBJECT_ROLE];
  if (raw === undefined || raw.trim() === "") return null;
  const role = raw.trim();
  if (!SAFE_ROLE_NAME.test(role)) {
    throw new RoleArchitectureError(
      "migration-role",
      `${DATABASE_MIGRATION_OBJECT_ROLE} must be a lowercase PostgreSQL role identifier.`,
    );
  }
  if (!env["DATABASE_MIGRATION_URL"]?.trim()) {
    throw new RoleArchitectureError(
      "migration-role",
      `${DATABASE_MIGRATION_OBJECT_ROLE} requires an explicit DATABASE_MIGRATION_URL.`,
    );
  }
  return role;
}

export function expectedRoleDefinition(
  name: string,
): RoleDefinition | undefined {
  return ROLE_ARCHITECTURE_DEFINITIONS.find((role) => role.name === name);
}

export function expectedRequestRoleNames(): readonly string[] {
  return LEGACY_REQUEST_ROLE_NAMES;
}

export function quoteRoleIdentifier(name: string): string {
  if (!SAFE_ROLE_NAME.test(name)) {
    throw new RoleArchitectureError(
      "role-name",
      "Role names must use a safe lowercase PostgreSQL identifier.",
    );
  }
  return `"${name}"`;
}

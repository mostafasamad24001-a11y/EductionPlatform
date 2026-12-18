import { pathToFileURL } from "node:url";
import {
  RoleArchitectureError,
} from "./database-role-contract.js";
import { provisionRoleArchitectureFromEnvironment } from "./role-provisioning.js";

function safeSqlState(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)
    ? code
    : undefined;
}

export async function runRoleProvisioningCommand(
  env: Record<string, string | undefined>,
): Promise<void> {
  const result = await provisionRoleArchitectureFromEnvironment(env);
  const action =
    result.createdRoles.length > 0
      ? `created ${result.createdRoles.length} role(s)`
      : "verified existing roles";
  const membership = result.membershipCreated
    ? "created the single migration-to-owner SET membership"
    : "verified the single migration-to-owner SET membership";
  console.log(
    `LOCAL ROLE ARCHITECTURE PASS: ${action}; ${membership}; PostgreSQL ${Math.floor(result.serverVersion / 10000)}.`,
  );
}

async function main(): Promise<void> {
  try {
    await runRoleProvisioningCommand(process.env);
  } catch (error) {
    if (error instanceof RoleArchitectureError) {
      console.error(
        `LOCAL ROLE ARCHITECTURE FAIL [${error.category}]: ${error.message}`,
      );
    } else {
      const sqlState = safeSqlState(error);
      const errorType =
        error instanceof Error ? error.name : "UnknownError";
      console.error(
        `LOCAL ROLE ARCHITECTURE FAIL [database] (${errorType}${sqlState ? `, SQLSTATE ${sqlState}` : ""}); target details omitted.`,
      );
    }
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}

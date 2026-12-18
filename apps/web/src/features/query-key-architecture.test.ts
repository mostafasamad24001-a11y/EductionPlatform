import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { academicKeys } from "./academics/academic-keys";
import { authorizationKeys } from "./authorization/authorization-keys";
import { invitationKeys } from "./admin-invitations/invitation-keys";
import { meKeys } from "./auth/me-keys";
import { platformAdminKeys } from "./platform-admin/platform-admin-keys";
import { recurrenceKeys } from "./timetable/recurrences/recurrence-keys";
import { notificationKeys } from "./notifications/notification-keys";
import { timetableKeys } from "./timetable/timetable-keys";
import { institutionConfigKeys } from "./institution-config/institution-config-keys";

describe("query key isolation — Prompt 8", () => {
  it("tenant dimension separates keys (same user, different institution)", () => {
    expect(academicKeys.years("inst-a")).not.toEqual(academicKeys.years("inst-b"));
    expect(authorizationKeys.context("user-1", "inst-a")).not.toEqual(
      authorizationKeys.context("user-1", "inst-b"),
    );
    expect(invitationKeys.list("inst-a")).not.toEqual(invitationKeys.list("inst-b"));
    expect(institutionConfigKeys.current("inst-a")).not.toEqual(
      institutionConfigKeys.current("inst-b"),
    );
  });

  it("identity dimension separates keys (same institution, different user)", () => {
    expect(authorizationKeys.context("user-1", "inst-a")).not.toEqual(
      authorizationKeys.context("user-2", "inst-a"),
    );
    expect(platformAdminKeys.administratorsRoot("user-1")).not.toEqual(
      platformAdminKeys.administratorsRoot("user-2"),
    );
    expect(platformAdminKeys.institutionDetail("user-1", "inst-a")).not.toEqual(
      platformAdminKeys.institutionDetail("user-2", "inst-a"),
    );
  });

  it("platform family carries no tenant dimension (global plane by construction)", () => {
    expect(platformAdminKeys.administratorsRoot("user-1")).toEqual([
      "platform-admin",
      "user-1",
      "administrators",
    ]);
  });

  it("meKeys preserve the historical byte-identical shapes", () => {
    expect(meKeys.all).toEqual(["me"]);
    expect(meKeys.self).toEqual(["me"]);
    expect(meKeys.institutions).toEqual(["me", "institutions"]);
  });

  it("invitation and recurrence families expose canonical roots", () => {
    expect(invitationKeys.all).toEqual(["invitations"]);
    expect(invitationKeys.list("inst-a")).toEqual(["invitations", "inst-a"]);
    expect(recurrenceKeys.all).toEqual(["recurrences"]);
    expect(notificationKeys.all).toEqual(["notifications"]);
    expect(timetableKeys.all).toEqual(["timetable"]);
    expect(institutionConfigKeys.all).toEqual(["institution-config"]);
    expect(institutionConfigKeys.current("inst-a")).toEqual([
      "institution-config",
      "inst-a",
    ]);
    expect(academicKeys.all).toEqual(["academics"]);
    expect(authorizationKeys.all).toEqual(["authorization"]);
  });

  it("invalidation root prefix-matches every family member", () => {
    // ["me"] must prefix-match the nested institutions key.
    expect(["me", "institutions"].slice(0, meKeys.all.length)).toEqual(meKeys.all);
  });
});

// ---------------------------------------------------------------------------
// Static scan: production code may only build query keys through factories.
// ---------------------------------------------------------------------------

// Vitest runs with cwd = apps/web (package root).
const SRC_ROOT = join(process.cwd(), "src");

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\./.test(entry)) {
      yield full;
    }
  }
}

function productionFiles(): string[] {
  return [...walk(SRC_ROOT)];
}

function stripComments(line: string): string {
  if (/^\s*(\/\/|\*|\/\*)/.test(line)) return "";
  return line;
}

describe("static scan — no hand-written query keys in production code", () => {
  it("finds no raw `queryKey: [...]` array literals (factory spread roots allowed)", () => {
    const offenders: string[] = [];
    for (const file of productionFiles()) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((raw, i) => {
        const line = stripComments(raw);
        if (/queryKey:\s*\[(?!\.\.\.)/.test(line)) {
          offenders.push(`${file}:${i + 1}: ${raw.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("finds no raw legacy family literals outside their factories", () => {
    const factoryAllowlist = [
      join("auth", "me-keys.ts"),
      join("admin-invitations", "invitation-keys.ts"),
      join("recurrences", "recurrence-keys.ts"),
    ];
    const offenders: string[] = [];
    for (const file of productionFiles()) {
      if (factoryAllowlist.some((allowed) => file.endsWith(allowed))) continue;
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((raw, i) => {
        const line = stripComments(raw);
        if (/\[\s*"(me|invitations|recurrences)\s*[,\]]/.test(line)) {
          offenders.push(`${file}:${i + 1}: ${raw.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("every queryFn receives the AbortSignal (cancellable reads)", () => {
    const offenders: string[] = [];
    for (const file of productionFiles()) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((raw, i) => {
        if (/queryFn:/.test(raw) && !/signal/.test(raw)) {
          offenders.push(`${file}:${i + 1}: ${raw.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("mutations never receive the AbortSignal (writes are not cancellable)", () => {
    const offenders: string[] = [];
    for (const file of productionFiles()) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((raw, i) => {
        if (/mutationFn:/.test(raw) && /signal/.test(raw)) {
          offenders.push(`${file}:${i + 1}: ${raw.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});

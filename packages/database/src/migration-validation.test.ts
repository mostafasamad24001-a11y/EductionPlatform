import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  loadMigrationSource,
  MigrationSafetyError,
  validateAppliedLedger,
} from "../migration-validation.mjs";
import { LEGACY_MIGRATION_HASHES } from "../migration-hash-aliases.mjs";

const packageDirectory = process.cwd();
const drizzleDirectory = resolve(packageDirectory, "drizzle");
const temporaryDirectories: string[] = [];

function makeFixture(
  entries: Array<{ idx: number; tag: string; when: number }>,
): string {
  const root = mkdtempSync(join(tmpdir(), "migration-validation-"));
  temporaryDirectories.push(root);
  mkdirSync(join(root, "meta"), { recursive: true });
  writeFileSync(
    join(root, "meta", "_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: entries.map((entry) => ({
        ...entry,
        version: "7",
        breakpoints: true,
      })),
    }),
  );
  for (const entry of entries) {
    writeFileSync(join(root, `${entry.tag}.sql`), `SELECT ${entry.idx};\n`);
  }
  return root;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("migration source validation", () => {
  it("accepts the current canonical chain and preserves its established timestamp exceptions", () => {
    const source = loadMigrationSource(drizzleDirectory, LEGACY_MIGRATION_HASHES);

    // Explicit baseline: 64 canonical migrations through Prompt 28 (0064).
    // Keep these independent of the journal to detect unexpected chain drift.
    expect(source.migrations).toHaveLength(64);
    expect(source.migrations.at(-1)?.tag).toBe("0064_prompt28_attachment_integrity");
    expect(source.distinctHistoricalAliasCount).toBe(0);

    const notification = source.migrations.find(
      (migration) => migration.tag === "0041_notification_retry_scheduling",
    );
    const rawBytesHash = createHash("sha256")
      .update(readFileSync(join(drizzleDirectory, `${notification?.tag}.sql`)))
      .digest("hex");
    expect(notification?.hash).toBe(
      "67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd",
    );
    expect(LEGACY_MIGRATION_HASHES[notification?.tag ?? ""]).toEqual([
      notification?.hash,
    ]);
    expect(rawBytesHash).not.toBe(notification?.hash);
  });

  it("rejects duplicate journal indices before opening a database connection", () => {
    const root = makeFixture([
      { idx: 0, tag: "0000_first", when: 100 },
      { idx: 0, tag: "0001_second", when: 200 },
    ]);

    expect(() => loadMigrationSource(root)).toThrow(MigrationSafetyError);
    expect(() => loadMigrationSource(root)).toThrow(/entry at position 1 is invalid/);
  });

  it("rejects an unjournaled SQL file", () => {
    const root = makeFixture([{ idx: 0, tag: "0000_first", when: 100 }]);
    writeFileSync(join(root, "9999_orphan.sql"), "SELECT 1;\n");

    expect(() => loadMigrationSource(root)).toThrow(/unjournaled SQL file/);
  });

  it("rejects a timestamp regression not in the established exception list", () => {
    const root = makeFixture([
      { idx: 0, tag: "0000_first", when: 100 },
      { idx: 1, tag: "0001_second", when: 99 },
    ]);

    expect(() => loadMigrationSource(root)).toThrow(/timestamp order is unsupported/);
  });

  it("rejects aliases that are malformed, unscoped, or assigned ambiguously", () => {
    const root = makeFixture([{ idx: 0, tag: "0000_first", when: 100 }]);
    const hash = createHash("sha256").update("SELECT 0;\n", "utf8").digest("hex");

    expect(() => loadMigrationSource(root, { missing_tag: [hash] })).toThrow(
      /not scoped to a canonical migration/,
    );
    expect(() => loadMigrationSource(root, { "0000_first": ["not-a-hash"] })).toThrow(
      /alias for 0000_first is malformed/,
    );
  });
});

describe("applied migration ledger validation", () => {
  it("accepts only an ordered canonical prefix and does not require consecutive ledger IDs", () => {
    const root = makeFixture([
      { idx: 0, tag: "0000_first", when: 100 },
      { idx: 1, tag: "0001_second", when: 200 },
    ]);
    const { migrations, identityByHash } = loadMigrationSource(root);

    expect(
      validateAppliedLedger(migrations, identityByHash, [
        { id: 2, hash: migrations[0]?.hash, created_at: "100" },
      ]),
    ).toBe(1);
  });

  it("rejects unknown fingerprints, duplicate identities, non-prefix history, and metadata drift", () => {
    const root = makeFixture([
      { idx: 0, tag: "0000_first", when: 100 },
      { idx: 1, tag: "0001_second", when: 200 },
      { idx: 2, tag: "0002_third", when: 300 },
    ]);
    const { migrations, identityByHash } = loadMigrationSource(root);
    const row = (index: number) => ({
      id: index + 1,
      hash: migrations[index]?.hash,
      created_at: String(migrations[index]?.when),
    });

    expect(() =>
      validateAppliedLedger(migrations, identityByHash, [
        { id: 1, hash: "f".repeat(64), created_at: "100" },
      ]),
    ).toThrow(/unsupported fingerprint/);
    expect(() =>
      validateAppliedLedger(migrations, identityByHash, [row(0), { ...row(0), id: 2 }]),
    ).toThrow(/duplicate, out-of-order, or incomplete/);
    expect(() =>
      validateAppliedLedger(migrations, identityByHash, [row(0), row(2)]),
    ).toThrow(/duplicate, out-of-order, or incomplete/);
    expect(() =>
      validateAppliedLedger(migrations, identityByHash, [
        { ...row(0), created_at: "101" },
      ]),
    ).toThrow(/metadata does not match/);
  });

  it("rejects an unreadable ledger row identity", () => {
    const root = makeFixture([{ idx: 0, tag: "0000_first", when: 100 }]);
    const { migrations, identityByHash } = loadMigrationSource(root);

    expect(() =>
      validateAppliedLedger(migrations, identityByHash, [
        { id: 0, hash: migrations[0]?.hash, created_at: "100" },
      ]),
    ).toThrow(/invalid or unordered record identities/);
  });
});


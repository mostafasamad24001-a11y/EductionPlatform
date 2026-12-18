export interface CanonicalMigration {
  position: number;
  idx: number;
  tag: string;
  when: number;
  sqlContent: string;
  hash: string;
}

export class MigrationSafetyError extends Error {
  category: string;
  constructor(category: string, message: string);
}

export function loadMigrationSource(
  drizzleDir: string,
  legacyHashes?: Record<string, string[]>,
): {
  journal: {
    version: string;
    dialect: string;
    entries: Array<Record<string, unknown>>;
  };
  migrations: CanonicalMigration[];
  identityByHash: Map<string, number>;
  canonicalOwners: Map<string, number>;
  aliasOwners: Map<string, number>;
  distinctHistoricalAliasCount: number;
};

export function validateAppliedLedger(
  migrations: CanonicalMigration[],
  identityByHash: ReadonlyMap<string, number>,
  rows: Array<{
    id: number | string;
    hash: unknown;
    created_at: number | string | bigint;
  }>,
): number;

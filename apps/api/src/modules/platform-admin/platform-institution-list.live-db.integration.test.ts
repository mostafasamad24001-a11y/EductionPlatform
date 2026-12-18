import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { inArray } from "drizzle-orm";
import {
  getTestDb,
  closeTestDb,
  randomUuid,
} from "@education-template/database/tests/helpers";
import { institutions, institution_configs } from "@education-template/database/schema";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";

let db: PostgresJsDatabase<typeof schema>;
let serviceDb: PostgresJsDatabase<typeof schema>;
let platformContext: Awaited<ReturnType<typeof createPlatformAdminDbTestContext>> | undefined;
vi.mock("../../lib/db/database.js", () => ({
  getDb: () => serviceDb,
  closeDb: vi.fn(),
}));

import { createPlatformAdminDbTestContext } from "./platform-admin-db-test-context.js";
import { platformInstitutionService } from "./platform-institution.service.js";

/**
 * Institution list search/sort/config readiness against live PostgreSQL
 * (Phase 3 — Prompt 4). Exercises the real ILIKE escaping, ordering and the
 * LEFT JOIN on `institution_configs` that unit mocks cannot prove.
 */

const createdIds: string[] = [];
const configIds: string[] = [];
let token: string;
let alphaId: string;
let betaId: string;
let gammaId: string;
let percentId: string;

beforeAll(async () => {
  db = getTestDb();
  platformContext = await createPlatformAdminDbTestContext(db);
  serviceDb = platformContext.serviceDb;
});

afterAll(async () => {
  if (configIds.length) {
    await db
      .delete(institution_configs)
      .where(inArray(institution_configs.institution_id, configIds));
  }
  if (createdIds.length) {
    await db.delete(institutions).where(inArray(institutions.id, createdIds));
  }
  await platformContext?.cleanup();
  await closeTestDb();
});

async function createInstitution(name: string, slug: string): Promise<string> {
  const id = randomUuid();
  await db.insert(institutions).values({ id, name, slug, timezone: "UTC" });
  createdIds.push(id);
  return id;
}

function listQuery(overrides: Partial<Parameters<typeof platformInstitutionService.list>[0]>) {
  return {
    limit: 50,
    offset: 0,
    status: undefined,
    search: undefined,
    sortBy: "createdAt" as const,
    sortDirection: "desc" as const,
    ...overrides,
  };
}

async function seedFixture() {
  token = randomUuid().slice(0, 8);
  alphaId = await createInstitution(
    `Lifecycle Smoke ${token} Alpha`,
    `lifecycle-smoke-${token}-alpha`,
  );
  betaId = await createInstitution(
    `Lifecycle Smoke ${token} Beta`,
    `lifecycle-smoke-${token}-beta`,
  );
  gammaId = await createInstitution(
    `Other Gamma ${token}`,
    `other-gamma-${token}`,
  );
  percentId = await createInstitution(
    `Percent 100% Unique ${token}`,
    `percent-${token}`,
  );
}

function idsOf(
  result: Awaited<ReturnType<typeof platformInstitutionService.list>>,
): string[] {
  return result.items.map((item) => item.id);
}

describe("platformInstitutionService list — live search, sort, configReady", () => {
  it("L1: search matches slug case-insensitively and never leaks other rows", async () => {
    await seedFixture();

    const result = await platformInstitutionService.list(
      listQuery({ search: `SMOKE-${token}` }),
    );

    expect(idsOf(result).sort()).toEqual([alphaId, betaId].sort());
    expect(idsOf(result)).not.toContain(gammaId);
    expect(result.total).toBe(2);
    expect(result.hasMore).toBe(false);
    for (const item of result.items) {
      expect(item.configReady).toBe(false);
    }
  });

  it("L2: LIKE metacharacters are escaped — `%` alone matches only literal percent", async () => {
    const wildcard = await platformInstitutionService.list(
      listQuery({ search: "%" }),
    );
    expect(idsOf(wildcard)).not.toContain(alphaId);
    expect(idsOf(wildcard)).not.toContain(betaId);
    expect(idsOf(wildcard)).not.toContain(gammaId);

    const literal = await platformInstitutionService.list(
      listQuery({ search: `100% Unique ${token}` }),
    );
    expect(idsOf(literal)).toEqual([percentId]);
  });

  it("L3: sortBy=name + asc orders alphabetically; blank search is a no-op filter", async () => {
    const sorted = await platformInstitutionService.list(
      listQuery({
        search: `smoke-${token}`,
        sortBy: "name",
        sortDirection: "asc",
      }),
    );
    expect(idsOf(sorted)).toEqual([alphaId, betaId]);

    const blank = await platformInstitutionService.list(
      listQuery({ search: "   " }),
    );
    expect(idsOf(blank)).toContain(alphaId);
  });

  it("L4: status filter combines with search", async () => {
    await db
      .update(institutions)
      .set({ status: "suspended" })
      .where(inArray(institutions.id, [betaId]));

    const activeOnly = await platformInstitutionService.list(
      listQuery({ search: `smoke-${token}`, status: "active" }),
    );
    expect(idsOf(activeOnly)).toEqual([alphaId]);

    const suspendedOnly = await platformInstitutionService.list(
      listQuery({ search: `smoke-${token}`, status: "suspended" }),
    );
    expect(idsOf(suspendedOnly)).toEqual([betaId]);
  });

  it("L5: limit + hasMore paginate the search result", async () => {
    const page = await platformInstitutionService.list(
      listQuery({
        search: `smoke-${token}`,
        limit: 1,
        sortBy: "name",
        sortDirection: "asc",
      }),
    );
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe(alphaId);
    expect(page.total).toBe(2);
    expect(page.hasMore).toBe(true);
  });

  it("L6: inserting institution_configs flips configReady on list and detail", async () => {
    await db.insert(institution_configs).values({ institution_id: alphaId });
    configIds.push(alphaId);

    const listed = await platformInstitutionService.list(
      listQuery({ search: `smoke-${token}` }),
    );
    const byId = Object.fromEntries(
      listed.items.map((item) => [item.id, item.configReady]),
    );
    expect(byId[alphaId]).toBe(true);
    expect(byId[betaId]).toBe(false);

    const alphaDetail = await platformInstitutionService.getById(alphaId);
    expect(alphaDetail.institution.configReady).toBe(true);

    const betaDetail = await platformInstitutionService.getById(betaId);
    expect(betaDetail.institution.configReady).toBe(false);
  });
});

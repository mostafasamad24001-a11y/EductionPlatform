/**
 * Test helper for creating transaction-capable database mocks.
 * Reusable across service and HTTP integration tests.
 */

import { vi } from "vitest";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";

/* eslint-disable @typescript-eslint/no-explicit-any -- drizzle transaction/database generics are intentionally open in this test helper */

/**
 * Creates a mock Drizzle transaction that chains through to a mock executor.
 * The executor must provide the actual repository methods needed by the test.
 */
export function createMockTransaction<TExecutor extends Record<string, unknown>>(
  mockExecutor: TExecutor
): PostgresJsTransaction<any, any> & TExecutor {
  const mockTx = {
    ...mockExecutor,
    // Drizzle transaction methods
    rollback: vi.fn(),
    commit: vi.fn(),
    // Make it look like a PostgresJsTransaction
    [Symbol.toStringTag]: "PostgresJsTransaction",
  } as unknown as PostgresJsTransaction<any, any> & TExecutor;

  return mockTx;
}

/**
 * Creates a mock database that supports .transaction() callback pattern.
 * The callback receives a transaction-capable mock executor.
 */
export function createMockDbWithTransaction<TExecutor extends Record<string, unknown>>(
  mockExecutor: TExecutor
): PostgresJsDatabase<any> & { transaction: (callback: (tx: TExecutor) => Promise<unknown>) => Promise<unknown> } {
  const mockTransaction = createMockTransaction(mockExecutor);

  return {
    ...mockExecutor,
    transaction: vi.fn(async (callback: (tx: TExecutor) => Promise<unknown>) => {
      return callback(mockTransaction);
    }),
  } as unknown as PostgresJsDatabase<any> & { transaction: (callback: (tx: TExecutor) => Promise<unknown>) => Promise<unknown> };
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Standard test actor fixture matching ActorContext type exactly.
 */
export function createTestActor(overrides: Partial<{
  institutionId: string;
  actorMembershipId: string;
  actorDisplayName: string | null;
  actorRoles: readonly string[];
}> = {}): {
  institutionId: string;
  actorMembershipId: string;
  actorDisplayName: string | null;
  actorRoles: readonly string[];
} {
  return {
    institutionId: "test-institution-001",
    actorMembershipId: "test-membership-001",
    actorDisplayName: "Test Actor",
    actorRoles: ["admin"],
    ...overrides,
  };
}

/**
 * Creates a mock getDb that returns a transaction-capable mock database.
 * Use this in tests that mock getDb() directly.
 */
export function createMockGetDb<TExecutor extends Record<string, unknown>>(mockExecutor: TExecutor) {
  const mockDb = createMockDbWithTransaction(mockExecutor);
  return vi.fn(() => mockDb);
}

/**
 * Creates a mock repository object with the specified methods.
 * Each method returns a resolved value by default; tests can override with mockResolvedValue/mockRejectedValue.
 */
export function createMockRepository<T extends Record<string, unknown>>(
  methods: { [K in keyof T]: T[K] | Promise<T[K]> | undefined }
): T {
  const mockRepo: Record<string, unknown> = {};
  for (const [key, defaultValue] of Object.entries(methods)) {
    mockRepo[key] = vi.fn().mockResolvedValue(defaultValue);
  }
  return mockRepo as T;
}

/**
 * Standard mock for preHandler database calls (tenant context, authorization, etc.).
 * Used in HTTP integration tests where preHandlers query the database.
 */
export function createPreHandlerMockDb(): Record<string, ReturnType<typeof vi.fn>> {
  return {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue([]),
    then: vi.fn().mockImplementation((resolve: (value: unknown[]) => void) => resolve([])),
  };
}

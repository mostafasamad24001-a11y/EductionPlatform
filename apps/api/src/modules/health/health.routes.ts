import type { FastifyInstance, FastifyPluginOptions } from "fastify";
import { sql } from "drizzle-orm";
import { healthCheckResponseSchema } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";

/**
 * Health check route module.
 *
 * Registers:
 * - GET /api/v1/health       — liveness; process status only, no dependencies
 * - GET /api/v1/health/ready — readiness; bounded read-only `SELECT 1`
 *
 * The liveness route is intentionally unchanged (plan 23): orchestrators must
 * be able to distinguish "process is up" from "dependencies are reachable".
 */
export const READINESS_TIMEOUT_MS = 2_000;

export type ReadinessProbe = () => Promise<void>;

export interface HealthRouteOptions extends FastifyPluginOptions {
  readinessProbe?: ReadinessProbe;
}

/**
 * Bound the probe wait so a hung connection can never stall a readiness
 * response. The in-flight query itself is not cancelled; only the wait is
 * bounded, which is what keeps the route from ever returning a 500.
 */
function withTimeout(work: PromiseLike<unknown>, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Readiness probe exceeded ${ms}ms`));
    }, ms);

    Promise.resolve(work).then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Default readiness probe: read-only `SELECT 1` through the shared pool.
 * Throws on connect/query/timeout failure; the route converts that to 503.
 */
export async function probeDatabaseReadiness(): Promise<void> {
  const db = getDb();
  await withTimeout(db.execute(sql`select 1`), READINESS_TIMEOUT_MS);
}

export async function healthRoutes(
  app: FastifyInstance,
  options: HealthRouteOptions = {},
): Promise<void> {
  const readinessProbe = options.readinessProbe ?? probeDatabaseReadiness;

  app.get("/api/v1/health", async (_request, reply) => {
    const response = {
      status: "ok" as const,
      timestamp: new Date().toISOString(),
      version: "0.1.0",
    };

    // Validate response shape at runtime against the shared schema
    healthCheckResponseSchema.parse(response);

    return reply.status(200).send(response);
  });

  app.get("/api/v1/health/ready", async (_request, reply) => {
    const timestamp = new Date().toISOString();

    try {
      await readinessProbe();
    } catch {
      // Dependency failure is reported as 503 with no diagnostic detail;
      // this route must never surface a 500 (plan 42).
      return reply.status(503).send({ status: "unavailable", timestamp });
    }

    return reply.status(200).send({ status: "ready", timestamp });
  });
}

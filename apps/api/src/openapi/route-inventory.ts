import type { FastifyInstance } from "fastify";

/**
 * Registered-route inventory (PHASE 2 PROMPT 9).
 *
 * An independent, structure-preserving list of everything the router actually
 * serves. The OpenAPI document is generated from the same `onRoute` hook by
 * @fastify/swagger, but it drops HEAD routes and its own UI routes, so it
 * cannot be compared against itself. This inventory is the second opinion the
 * contract test diffs against — every entry must either be documented or be
 * on the explicit, justified exclusion list (auto-generated HEAD, CORS
 * preflight, Swagger UI).
 */
export interface RouteInventoryEntry {
  /** Single HTTP method, e.g. "GET". */
  method: string;
  /** Router path exactly as Fastify registered it, e.g. "/api/v1/me/:id". */
  url: string;
}

declare module "fastify" {
  interface FastifyInstance {
    /** Populated by {@link registerRouteInventory}; read-only for consumers. */
    routeInventory: RouteInventoryEntry[];
  }
}

export function registerRouteInventory(app: FastifyInstance): void {
  const routes: RouteInventoryEntry[] = [];
  app.decorate("routeInventory", routes);
  app.addHook("onRoute", (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      routes.push({ method, url: route.url });
    }
  });
}

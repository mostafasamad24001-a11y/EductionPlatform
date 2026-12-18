import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import Fastify, { type FastifyInstance, type HTTPMethods } from "fastify";
import { z } from "zod";
import { apiErrorResponseSchema } from "@education-template/shared";
import type { AppConfig } from "../config/env.js";

/**
 * OpenAPI contract / drift check (PHASE 2 PROMPT 9).
 *
 * The published document is treated as a contract, not as documentation: it
 * must describe exactly what the router serves, every operation must carry a
 * unique stable id, authentication must be declared, error components must
 * resolve, and the Swagger UI must stay a development/test surface.
 */

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(async () => {}),
}));

const TEST_CONFIG: AppConfig = {
  mode: "test",
  authMode: "local",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

const HTTP_METHODS = new Set([
  "GET",
  "PUT",
  "POST",
  "DELETE",
  "OPTIONS",
  "HEAD",
  "PATCH",
  "TRACE",
]);

/**
 * Routes Fastify owns but the document must not: auto-generated HEAD
 * companions (@fastify/swagger skips them by design), CORS preflight, and the
 * Swagger UI's own surface.
 */
function isUndocumentedRoute(method: string, url: string): boolean {
  if (method === "HEAD" || method === "OPTIONS") return true;
  if (url === "*" || url.startsWith("/api/docs")) return true;
  return false;
}

/** OpenAPI `{param}` -> Fastify `:param`. */
function toRouterPath(openApiPath: string): string {
  return openApiPath.replace(/\{([^}]+)\}/g, ":$1");
}

interface OpenApiOperation {
  operationId?: string;
  security?: Array<Record<string, string[]>>;
  responses?: Record<string, unknown>;
  parameters?: Array<{
    name?: string;
    in?: string;
    required?: boolean;
    schema?: { type?: string; format?: string };
  }>;
}

type OpenApiDocument = {
  openapi?: string;
  paths?: Record<string, Record<string, unknown>>;
  security?: Array<Record<string, string[]>>;
  components?: {
    schemas?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
  };
};

function listOperations(
  doc: OpenApiDocument,
): Array<{ method: string; path: string; operation: OpenApiOperation }> {
  const operations: Array<{
    method: string;
    path: string;
    operation: OpenApiOperation;
  }> = [];
  for (const [path, pathItem] of Object.entries(doc.paths ?? {})) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method.toUpperCase())) continue;
      operations.push({
        method: method.toUpperCase(),
        path,
        operation: operation as OpenApiOperation,
      });
    }
  }
  return operations;
}

/** Walk the document collecting every `$ref` string. */
function collectRefs(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, out);
    return out;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === "$ref" && typeof value === "string") out.push(value);
      else collectRefs(value, out);
    }
  }
  return out;
}

/** Resolve a local JSON pointer (`#/components/schemas/X`) against the doc. */
function resolves(document: unknown, ref: string): boolean {
  if (!ref.startsWith("#/")) return false;
  let cursor: unknown = document;
  for (const rawSegment of ref.slice(2).split("/")) {
    const segment = rawSegment.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!cursor || typeof cursor !== "object") return false;
    cursor = (cursor as Record<string, unknown>)[segment];
    if (cursor === undefined) return false;
  }
  return true;
}

describe("OpenAPI contract", () => {
  let app: FastifyInstance;
  let doc: OpenApiDocument;
  let operations: Array<{
    method: string;
    path: string;
    operation: OpenApiOperation;
  }>;

  beforeAll(async () => {
    const { buildApp } = await import("../app.js");
    app = await buildApp(TEST_CONFIG);
    await app.ready();
    doc = (app as unknown as { swagger: () => OpenApiDocument }).swagger();
    operations = listOperations(doc);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it("publishes an OpenAPI 3.1 document with a non-empty path inventory", () => {
    expect(doc.openapi).toBe("3.1.0");
    expect(operations.length).toBeGreaterThan(100);
  });

  it("converts Zod 4 schemas into useful OpenAPI validation shapes", async () => {
    const { toJsonSchema } = await import("./index.js");
    const schema = toJsonSchema(
      z
        .object({
          name: z.string().trim().min(2),
          category: z.enum(["core", "optional"]).nullable(),
          search: z.string().trim().transform((value) => value || undefined).optional(),
        })
        .strict(),
    ) as {
      $schema?: string;
      type?: string;
      required?: string[];
      properties?: Record<string, Record<string, unknown>>;
      additionalProperties?: boolean;
    };

    expect(schema.type).toBe("object");
    expect(schema.required).toEqual(expect.arrayContaining(["name", "category"]));
    expect(schema.required).not.toContain("search");
    expect(schema.properties?.["name"]).toMatchObject({
      type: "string",
      minLength: 2,
    });
    expect(schema.properties?.["category"]).toMatchObject({
      type: "string",
      enum: ["core", "optional"],
      nullable: true,
    });
    expect(schema.properties?.["search"]).toMatchObject({ type: "string" });
    expect(schema.additionalProperties).toBe(false);
    expect(schema.$schema).toBeUndefined();
  });

  it("documents every registered route and invents no phantom operations", () => {
    const documented = new Set(
      operations.map((entry) => `${entry.method} ${toRouterPath(entry.path)}`),
    );

    const undocumented = app.routeInventory
      .filter((route) => !isUndocumentedRoute(route.method, route.url))
      .map((route) => `${route.method} ${route.url}`)
      .filter((key) => !documented.has(key));

    expect(undocumented).toEqual([]);

    const phantom = [...documented].filter((key) => {
      const separator = key.indexOf(" ");
      const method = key.slice(0, separator);
      const url = key.slice(separator + 1);
      return !app.hasRoute({ method: method as HTTPMethods, url });
    });

    expect(phantom).toEqual([]);
  });

  it("gives every operation a unique, non-empty operationId", () => {
    for (const entry of operations) {
      const where = `${entry.method} ${entry.path}`;
      const id = entry.operation.operationId;
      expect(typeof id, `${where} has no operationId`).toBe("string");
      expect(id, where).not.toBe("");
    }

    const ids = operations.map((entry) => entry.operation.operationId);
    const unique = new Set(ids);
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
    expect(duplicates).toEqual([]);
    expect(unique.size).toBe(ids.length);
  });

  it("publishes the registered source-backed Calendar and Holiday routes", () => {
    expect(doc.paths?.["/api/v1/calendar/read/model"]?.["get"]).toBeDefined();
    expect(doc.paths?.["/api/v1/calendar/read/day"]?.["get"]).toBeDefined();
    expect(doc.paths?.["/api/v1/holidays"]?.["get"]).toBeDefined();
    expect(doc.paths?.["/api/v1/holidays"]?.["post"]).toBeDefined();
    expect(doc.paths?.["/api/v1/holidays/{id}"]?.["get"]).toBeDefined();

    const modelOperation = doc.paths?.["/api/v1/calendar/read/model"]?.[
      "get"
    ] as OpenApiOperation;
    expect(modelOperation.security).toEqual([{ bearerAuth: [] }]);
  });

  it("declares authentication on the document and on every operation override", () => {
    expect(doc.security).toEqual([{ bearerAuth: [] }]);

    const schemes = doc.components?.securitySchemes ?? {};
    expect(Object.keys(schemes).sort()).toEqual(["bearerAuth", "cookieAuth"]);

    for (const entry of operations) {
      for (const requirement of entry.operation.security ?? []) {
        const names = Object.keys(requirement);
        expect(
          names.length,
          `${entry.method} ${entry.path} declares an empty security requirement`,
        ).toBeGreaterThan(0);
        for (const name of names) {
          expect(
            schemes[name],
            `${entry.method} ${entry.path} references unknown scheme ${name}`,
          ).toBeDefined();
        }
      }
    }

    // The canonical refresh session must advertise its cookie scheme.
    for (const path of ["/api/v1/auth/refresh", "/api/v1/auth/logout"]) {
      const operation = (doc.paths?.[path]?.["post"] ?? {}) as OpenApiOperation;
      expect(operation.security).toEqual([{ cookieAuth: [] }]);
    }
  });

  it("publishes the canonical error components and only local, resolvable refs", () => {
    const schemas = doc.components?.schemas ?? {};
    expect(Object.keys(schemas).sort()).toEqual([
      "ApiError",
      "ForbiddenError",
      "RateLimitedError",
      "ValidationError",
    ]);

    for (const name of [
      "ApiError",
      "ValidationError",
      "RateLimitedError",
      "ForbiddenError",
    ]) {
      const schema = schemas[name] as {
        type?: string;
        required?: string[];
        properties?: {
          success?: { enum?: boolean[] };
          error?: {
            required?: string[];
            properties?: Record<string, unknown>;
          };
        };
      };
      expect(schema.type, name).toBe("object");
      expect(schema.required, name).toEqual(
        expect.arrayContaining(["success", "error"]),
      );
      expect(schema.properties?.success?.enum, name).toEqual([false]);
      expect(schema.properties?.error?.required, name).toEqual(
        expect.arrayContaining(["code", "message"]),
      );
      expect(
        schema.properties?.error?.properties?.["requestId"],
        `${name} must publish requestId`,
      ).toBeDefined();
      expect(
        (schema.properties?.error?.properties?.["requestId"] as { type?: string })
          .type,
        `${name} requestId must accept the configured correlation string`,
      ).toBe("string");
    }

    const apiError = schemas["ApiError"] as {
      properties?: {
        error?: { properties?: Record<string, unknown> };
      };
    };
    expect(
      apiError.properties?.error?.properties?.["retryAfter"],
      "ApiError must publish the optional retry hint",
    ).toBeDefined();
    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests",
          retryAfter: 3,
          requestId: "trace-from-proxy",
        },
      }).success,
    ).toBe(true);

    const dangling = collectRefs(doc).filter((ref) => !resolves(doc, ref));
    expect(dangling).toEqual([]);
  });

  it("publishes UUID params for key item routes", () => {
    const routes = [
      ...[
        "/api/v1/academic-years/{id}",
        "/api/v1/academic-terms/{id}",
        "/api/v1/academic-programs/{id}",
        "/api/v1/academic-levels/{id}",
        "/api/v1/academic-cohorts/{id}",
        "/api/v1/academic-enrollments/{id}",
        "/api/v1/subjects/{id}",
        "/api/v1/subject-offerings/{id}",
        "/api/v1/offering-enrollments/{id}",
        "/api/v1/scheduled-sessions/{id}",
      ].map((path) => ({ path, param: "id", methods: ["get", "patch", "delete"] })),
      {
        path: "/api/v1/teaching-assignments/{id}",
        param: "id",
        methods: ["get", "delete"],
      },
      {
        path: "/api/v1/invitations/{invitationId}",
        param: "invitationId",
        methods: ["delete"],
      },
      {
        path: "/api/v1/invitations/{invitationId}/reissue",
        param: "invitationId",
        methods: ["post"],
      },
    ];
    for (const { path, param, methods } of routes) {
      for (const method of methods) {
        const operation = doc.paths?.[path]?.[method] as
          | OpenApiOperation
          | undefined;
        expect(operation, `${method.toUpperCase()} ${path}`).toBeDefined();
        const idParameter = operation?.parameters?.find(
          (parameter) => parameter.name === param && parameter.in === "path",
        );
        expect(idParameter, `${method.toUpperCase()} ${path} ${param}`).toMatchObject({
          required: true,
          schema: { type: "string" },
        });
      }
    }
  });

  it("documents only canonical error envelopes on operation responses", () => {
    const violations: string[] = [];

    for (const entry of operations) {
      for (const [status, response] of Object.entries(
        entry.operation.responses ?? {},
      )) {
        if (!/^[45]\d\d$/.test(status)) continue;

        const schema = (
          response as {
            content?: Record<string, { schema?: Record<string, unknown> }>;
          }
        ).content?.["application/json"]?.schema;

        const where = `${entry.method} ${entry.path} ${status}`;
        if (!schema) {
          violations.push(`${where}: no application/json schema`);
          continue;
        }

        const required = (schema["required"] as string[] | undefined) ?? [];
        if (!required.includes("success") || !required.includes("error")) {
          violations.push(`${where}: envelope must require success and error`);
          continue;
        }

        const error = schema["properties"] as
          | Record<
              string,
              { required?: string[]; properties?: Record<string, unknown> }
            >
          | undefined;
        const errorSchema = error?.["error"];
        const errorRequired = errorSchema?.required ?? [];
        if (!errorRequired.includes("code") || !errorRequired.includes("message")) {
          violations.push(`${where}: error must require code and message`);
        }

        if (status === "429" && !errorSchema?.properties?.["retryAfter"]) {
          violations.push(`${where}: 429 must publish retryAfter`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("gives every operation at least one response", () => {
    const withoutResponses = operations
      .filter(
        (entry) =>
          !entry.operation.responses ||
          Object.keys(entry.operation.responses).length === 0,
      )
      .map((entry) => `${entry.method} ${entry.path}`);
    expect(withoutResponses).toEqual([]);
  });

  it("documents the institution list and detail reads (Phase 3 — Prompt 4)", () => {
    const list = doc.paths?.["/api/v1/platform/institutions"]?.[
      "get"
    ] as OpenApiOperation;
    const detail = doc.paths?.["/api/v1/platform/institutions/{institutionId}"]?.[
      "get"
    ] as OpenApiOperation;

    expect(list).toBeDefined();
    expect(detail).toBeDefined();
    expect(list.operationId).toBe("listPlatformInstitutions");
    expect(detail.operationId).toBe("getPlatformInstitution");

    const queryNames = (list.parameters ?? [])
      .filter((parameter) => parameter.in === "query")
      .map((parameter) => parameter.name)
      .sort();
    expect(queryNames).toEqual([
      "limit",
      "offset",
      "search",
      "sortBy",
      "sortDirection",
      "status",
    ]);

    const pathNames = (detail.parameters ?? [])
      .filter((parameter) => parameter.in === "path")
      .map((parameter) => parameter.name);
    expect(pathNames).toEqual(["institutionId"]);
  });

  it("documents the global user directory list and detail reads (Phase 3 — Prompt 5)", () => {
    const list = doc.paths?.["/api/v1/platform/users"]?.["get"] as
      OpenApiOperation;
    const detail = doc.paths?.["/api/v1/platform/users/{applicationUserId}"]?.[
      "get"
    ] as OpenApiOperation;

    expect(list).toBeDefined();
    expect(detail).toBeDefined();
    expect(list.operationId).toBe("listPlatformUsers");
    expect(detail.operationId).toBe("getPlatformUser");

    const queryNames = (list.parameters ?? [])
      .filter((parameter) => parameter.in === "query")
      .map((parameter) => parameter.name)
      .sort();
    expect(queryNames).toEqual([
      "limit",
      "offset",
      "search",
      "sortBy",
      "sortDirection",
      "status",
    ]);

    const pathNames = (detail.parameters ?? [])
      .filter((parameter) => parameter.in === "path")
      .map((parameter) => parameter.name);
    expect(pathNames).toEqual(["applicationUserId"]);
  });
});

describe("Swagger UI exposure is environment-gated", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const productionConfig: AppConfig = {
    mode: "production",
    authMode: "local",
    port: 0,
    host: "127.0.0.1",
    corsOrigin: "https://example.test",
    logLevel: "error",
  };

  async function docsRouteRegistered(config: AppConfig): Promise<boolean> {
    const { registerOpenApi } = await import("./index.js");
    const instance = Fastify();
    await registerOpenApi(instance, { config });
    await instance.ready();
    const registered = instance.hasRoute({
      method: "GET",
      url: "/api/docs/json",
    });
    await instance.close();
    return registered;
  }

  it("serves the document in development and test by default", async () => {
    vi.stubEnv("API_DOCS_ENABLED", "true");
    expect(await docsRouteRegistered({ ...productionConfig, mode: "test" })).toBe(
      true,
    );
  });

  it("hides the Swagger UI in production unless explicitly opted in", async () => {
    vi.stubEnv("API_DOCS_ENABLED", "false");
    expect(await docsRouteRegistered(productionConfig)).toBe(false);
  });

  it("keeps production opt-in working through API_DOCS_ENABLED", async () => {
    vi.stubEnv("API_DOCS_ENABLED", "true");
    expect(await docsRouteRegistered(productionConfig)).toBe(true);
  });

  it("stays hidden in production when the flag is not set to true", async () => {
    vi.stubEnv("API_DOCS_ENABLED", "");
    expect(await docsRouteRegistered(productionConfig)).toBe(false);
  });
});

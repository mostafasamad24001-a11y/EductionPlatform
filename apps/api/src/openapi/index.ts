import { FastifyInstance, FastifyPluginOptions } from "fastify";
import { z } from "zod";
import fastifySwagger from "@fastify/swagger";
import fastifySwaggerUi from "@fastify/swagger-ui";

import { resolveConfig, type AppConfig } from "../config/env.js";

import { errorSchemas, ErrorSchemasType } from "./error-schemas.js";
export { errorSchemas };
export type { ErrorSchemasType };

export function toJsonSchema(schema: z.ZodType) {
  const generated = z.toJSONSchema(schema, {
    target: "openapi-3.0",
    io: "input",
    unrepresentable: "any",
  });
  return Object.fromEntries(
    Object.entries(generated).filter(([key]) => key !== "$schema"),
  );
}

/** Deep-clone a JSON schema, removing `default` and strict-object keywords. */
function normalizeValidationSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(normalizeValidationSchema);
  }
  if (node !== null && typeof node === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      // Ajv strict mode refuses `default` inside `oneOf` branches
      // (mode-discriminated unions); the handler's Zod parse applies
      // defaults authoritatively anyway.
      if (key === "default") continue;
      // Dropping `additionalProperties: false` keeps Fastify's Ajv from
      // SILENTLY DELETING undeclared keys before the handler runs — the
      // source Zod schema is `.strict()`, so unknown keys must surface as
      // 400 VALIDATION_ERROR, not disappear (a hybrid all-day+timed payload
      // would otherwise degrade into a valid all-day payload).
      if (key === "additionalProperties" && value === false) continue;
      result[key] = normalizeValidationSchema(value);
    }
    return result;
  }
  return node;
}

/**
 * JSON schema for Fastify route validation (compiled by Ajv).
 *
 * Same document as `toJsonSchema`, normalized so Ajv stays permissive and
 * the source Zod schema remains the single strict authority: handlers
 * re-parse every payload/query with the Zod schema, which rejects unknown
 * keys, applies defaults, and enforces cross-field refinements.
 */
export function toJsonSchemaForValidation(schema: z.ZodType) {
  return normalizeValidationSchema(toJsonSchema(schema));
}

/** HTTP methods that can carry an OpenAPI operation object. */
const OPERATION_METHODS = new Set([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
]);

/**
 * Deterministic `operationId` derived from method + path.
 *
 * Path parameters become plain segments (`{id}` -> `Id`), separators are
 * folded into camelCase. Because the source pair (method, path) is unique in
 * the document, the generated id is unique too — and the contract test proves
 * it rather than trusting it.
 */
export function toOperationId(method: string, path: string): string {
  const segments = path
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) =>
      segment
        .replace(/^\{|\}$/g, "")
        .split(/[^A-Za-z0-9]+/)
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(""),
    );
  return method.toLowerCase() + segments.join("");
}

/** Structural view of an OpenAPI document (avoids a hard openapi-types dep). */
interface OpenApiOperationObject {
  operationId?: string;
}
interface OpenApiPathItemObject {
  [key: string]: unknown;
}
interface OpenApiDocumentLike {
  paths?: Record<string, OpenApiPathItemObject>;
}

/**
 * Stamp every operation with a unique `operationId`.
 *
 * @fastify/swagger only copies an operationId that a route author set by hand,
 * so without this the published document has none — which breaks every
 * code generator and every client-side route reference. Applied as
 * `transformObject` so route handlers never carry OpenAPI-only metadata.
 */
function withOperationIds(document: OpenApiDocumentLike | undefined): unknown {
  const paths = document?.paths;
  if (paths) {
    for (const [path, pathItem] of Object.entries(paths)) {
      if (!pathItem || typeof pathItem !== "object") continue;
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!OPERATION_METHODS.has(method)) continue;
        if (!operation || typeof operation !== "object") continue;
        const target = operation as OpenApiOperationObject;
        if (!target.operationId) {
          target.operationId = toOperationId(method, path);
        }
      }
    }
  }
  return document;
}

export interface OpenApiOptions extends FastifyPluginOptions {
  config?: AppConfig;
}

export async function registerOpenApi(app: FastifyInstance, options: { config?: AppConfig } = {}) {
  const config = options.config ?? resolveConfig(process.env);
  const isProduction = config.mode === "production";
  const docsEnabled = isProduction ? process.env["API_DOCS_ENABLED"] === "true" : process.env["API_DOCS_ENABLED"] !== "false";
  if (!docsEnabled) { app.log.info("OpenAPI documentation disabled"); return; }
  await app.register(fastifySwagger, {
    openapi: {
      openapi: "3.1.0",
      info: { title: "Education Platform API", version: "0.1.0" },
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
          // Canonical refresh session (PHASE 2 PROMPT 5): an HttpOnly cookie
          // scoped to /api/v1/auth, paired with the X-CSRF-Token header.
          cookieAuth: { type: "apiKey", in: "cookie", name: "edu_refresh" },
        },
        schemas: {
          ApiError: errorSchemas.ApiError,
          ValidationError: errorSchemas.ValidationError,
          RateLimitedError: errorSchemas.RateLimitedError,
          ForbiddenError: errorSchemas.ForbiddenError,
        }
      },
      security: [{ bearerAuth: [] }]
    },
    transformObject: ({
      openapiObject,
    }: {
      openapiObject?: OpenApiDocumentLike;
    }) => withOperationIds(openapiObject),
  } as FastifyPluginOptions);
  await app.register(fastifySwaggerUi, { routePrefix: "/api/docs" });
  app.log.info("OpenAPI documentation enabled at /api/docs");
}

export async function registerOpenApiWithConfig(app: FastifyInstance, config: AppConfig) {
  await registerOpenApi(app, { config });
}
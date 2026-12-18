import type { FastifyInstance } from "fastify";
import { buildApiSecurityHeaders } from "@education-template/shared";

/**
 * Security-header contract (RELEASE-HARDENING-PLAN 40, PHASE 2 PROMPT 4).
 *
 * A single centralized set of headers is applied to every API response,
 * and only when the route has not already set them. Values are sourced
 * from the canonical shared helper so they cannot drift from the web
 * preview / production manifest policy. Strict-Transport-Security is
 * never emitted over plain HTTP local development.
 */
export function registerSecurityHeaders(app: FastifyInstance): void {
  const headers = buildApiSecurityHeaders();
  app.addHook("onSend", async (_request, reply, payload) => {
    for (const [name, value] of Object.entries(headers)) {
      if (name === "Content-Security-Policy") continue;
      if (!reply.hasHeader(name)) {
        reply.header(name, value);
      }
    }

    if (!reply.hasHeader("Content-Security-Policy")) {
      const contentType = reply.getHeader("content-type");
      if (typeof contentType === "string" && contentType.includes("text/html")) {
        reply.header(
          "Content-Security-Policy",
          "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'",
        );
      } else {
        reply.header("Content-Security-Policy", headers["Content-Security-Policy"]);
      }
    }

    return payload;
  });
}

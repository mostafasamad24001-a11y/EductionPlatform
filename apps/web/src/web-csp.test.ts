/**
 * Web content-security-policy contract (Phase 2, Prompt 9).
 *
 * Two audit findings are locked in here:
 *
 *  1. `media-src` / `frame-src` were never declared, so they silently fell
 *     back to `default-src`. That hides the real policy: a blob: media URL
 *     would be blocked by `default-src 'self'`, and nothing documents that
 *     embedding is forbidden. Both directives are now explicit.
 *
 *  2. index.html used to carry an inline <script> that production CSP
 *     (`script-src 'self'`, no 'unsafe-inline') blocks, so the RTL correction
 *     never ran for Arabic users. The script now lives in public/ and is
 *     referenced with src=, which `'self'` allows. This test fails if anyone
 *     puts an inline script body back.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildWebProductionContentSecurityPolicy,
  buildWebDevelopmentContentSecurityPolicy,
  WEB_PRODUCTION_CONTENT_SECURITY_POLICY,
} from "@education-template/shared";

const INDEX_HTML = [
  resolve(process.cwd(), "index.html"),
  resolve(process.cwd(), "apps/web/index.html"),
].find((candidate) => existsSync(candidate));

if (!INDEX_HTML) {
  throw new Error("could not locate apps/web/index.html from the test root");
}

const indexHtml = readFileSync(INDEX_HTML, "utf8");
const devCsp = buildWebDevelopmentContentSecurityPolicy("http://localhost:3001");

/** Returns the value of a directive, e.g. policyDirective(csp, "frame-src"). */
function policyDirective(csp: string, directive: string): string | undefined {
  const match = new RegExp(`(?:^|;\\s*)${directive}\\s+([^;]+)`).exec(csp);
  return match?.[1]?.trim();
}

function scriptTags(html: string): Array<{ attrs: string; body: string }> {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(
    (match) => ({ attrs: match[1] ?? "", body: match[2] ?? "" }),
  );
}

describe("web CSP - declared directives", () => {
  it("allows only the configured HTTPS API and Supabase origins for production connections", () => {
    const csp = buildWebProductionContentSecurityPolicy(
      "https://api.example.test/api/v1",
      "https://project.supabase.co",
    );
    expect(policyDirective(csp, "connect-src")).toBe(
      "'self' https://api.example.test https://project.supabase.co",
    );
    expect(csp).not.toContain("*");
  });

  it("does not add insecure or malformed production connection origins", () => {
    const csp = buildWebProductionContentSecurityPolicy(
      "http://api.example.test/api/v1",
      "/api/v1",
    );
    expect(policyDirective(csp, "connect-src")).toBe("'self'");
  });

  it("normalizes explicit default ports and ignores invalid authorities", () => {
    const csp = buildWebProductionContentSecurityPolicy(
      "https://API.EXAMPLE.TEST:443/api/v1",
      "https://user@project.supabase.co",
    );
    expect(policyDirective(csp, "connect-src")).toBe(
      "'self' https://api.example.test",
    );
  });

  it("declares frame-src explicitly instead of inheriting default-src", () => {
    for (const [name, csp] of [
      ["production", WEB_PRODUCTION_CONTENT_SECURITY_POLICY],
      ["development", devCsp],
    ] as const) {
      expect(policyDirective(csp, "frame-src"), name).toBe("'none'");
    }
  });

  it("declares media-src explicitly instead of inheriting default-src", () => {
    for (const [name, csp] of [
      ["production", WEB_PRODUCTION_CONTENT_SECURITY_POLICY],
      ["development", devCsp],
    ] as const) {
      const media = policyDirective(csp, "media-src");
      expect(media, name).toContain("'self'");
      expect(media, name).toContain("blob:");
    }
  });

  it("keeps default-src as the fallback floor", () => {
    expect(policyDirective(WEB_PRODUCTION_CONTENT_SECURITY_POLICY, "default-src")).toBe(
      "'self'",
    );
  });

  it("never allows inline script execution in production", () => {
    const scriptSrc = policyDirective(
      WEB_PRODUCTION_CONTENT_SECURITY_POLICY,
      "script-src",
    );
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).toContain("'self'");
  });
});

describe("index.html - no inline script bodies", () => {
  const tags = scriptTags(indexHtml);

  it("references every script by src, never by inline body", () => {
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) {
      expect(tag.attrs, `inline script body: ${tag.body.slice(0, 60)}`).toMatch(
        /\bsrc\s*=/i,
      );
      expect(tag.body.trim()).toBe("");
    }
  });

  it("loads the locale boot script from same origin so 'self' allows it", () => {
    expect(indexHtml).toContain('src="/locale-boot.js"');
    const bootScript = resolve(INDEX_HTML, "../public/locale-boot.js");
    expect(existsSync(bootScript)).toBe(true);
  });

  it("keeps the module entry as the only other script", () => {
    const srcs = tags.map((tag) => /\bsrc\s*=\s*"([^"]+)"/i.exec(tag.attrs)?.[1]);
    expect(srcs).toEqual(["/locale-boot.js", "/src/main.tsx"]);
  });
});

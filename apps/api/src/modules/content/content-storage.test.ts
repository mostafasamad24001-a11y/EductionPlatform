import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

const SUPABASE_URL = "https://test.supabase.co";
const SERVICE_ROLE_KEY = "test-service-role-key";
const originalFetch = globalThis.fetch;
const originalEnv = {
  provider: process.env["STORAGE_PROVIDER"],
  url: process.env["SUPABASE_URL"],
  key: process.env["SUPABASE_SERVICE_ROLE_KEY"],
  bucket: process.env["SUPABASE_STORAGE_BUCKET"],
  localRoot: process.env["STORAGE_LOCAL_ROOT"],
  localSecret: process.env["STORAGE_LOCAL_SIGNING_SECRET"],
};
let localRoot: string | undefined;

async function withAdapter(
  fetchHandler: (url: string, init: RequestInit) => Promise<Response>,
  run: (adapter: typeof import("./content-storage.js").contentStorageAdapter) => Promise<void>,
) {
  process.env["STORAGE_PROVIDER"] = "supabase";
  process.env["SUPABASE_URL"] = SUPABASE_URL;
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = SERVICE_ROLE_KEY;
  process.env["SUPABASE_STORAGE_BUCKET"] = "content";
  globalThis.fetch = vi.fn(fetchHandler) as typeof fetch;
  vi.resetModules();
  const { contentStorageAdapter } = await import("./content-storage.js");
  await run(contentStorageAdapter);
}

afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of [
    ["STORAGE_PROVIDER", originalEnv.provider],
    ["SUPABASE_URL", originalEnv.url],
    ["SUPABASE_SERVICE_ROLE_KEY", originalEnv.key],
    ["SUPABASE_STORAGE_BUCKET", originalEnv.bucket],
    ["STORAGE_LOCAL_ROOT", originalEnv.localRoot],
    ["STORAGE_LOCAL_SIGNING_SECRET", originalEnv.localSecret],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (localRoot) {
    await rm(localRoot, { recursive: true, force: true });
    localRoot = undefined;
  }
  vi.resetModules();
});

describe("provider-backed content storage", () => {
  it("normalizes Supabase's relative signed-upload response and bounds its lifetime", async () => {
    await withAdapter(async (_url, init) => {
      expect(init.method).toBe("POST");
      const payload = JSON.parse(String(init.body));
      expect(payload.expiresIn).toBe(30 * 60);
      expect(payload.upsert).toBe(false);
      return new Response(JSON.stringify({
        signedURL: "/storage/v1/object/upload/sign/content/content/tenant/offering/item/attachment.pdf?token=opaque",
      }));
    }, async (adapter) => {
      const result = await adapter.createSignedUploadUrl(
        "content/tenant/offering/item/attachment.pdf",
        "application/pdf",
        1024,
      );
      expect(result.uploadUrl).toBe(
        "https://test.supabase.co/storage/v1/object/upload/sign/content/content/tenant/offering/item/attachment.pdf?token=opaque",
      );
      expect(result.requiredHeaders["Content-Type"]).toBe("application/pdf");
      expect(result.requiredHeaders["x-upsert"]).toBe("false");
      expect(result.uploadUrl).not.toContain(SERVICE_ROLE_KEY);
    });
  });

  it("normalizes signed-download URLs and reports only provider-safe metadata", async () => {
    await withAdapter(async (url) => {
      expect(String(url)).toContain("/storage/v1/object/sign/content/content/tenant/file.pdf");
      return new Response(JSON.stringify({
        signedURL: "/storage/v1/object/sign/content/content/tenant/file.pdf?token=opaque",
      }));
    }, async (adapter) => {
      const result = await adapter.createSignedDownloadUrl("content/tenant/file.pdf");
      expect(result.url).toBe(
        "https://test.supabase.co/storage/v1/object/sign/content/content/tenant/file.pdf?token=opaque",
      );
      expect(result.url).not.toContain(SERVICE_ROLE_KEY);
    });
  });

  it("rejects invalid database keys before contacting the provider", async () => {
    const fetchMock = vi.fn();
    await withAdapter(fetchMock as unknown as (url: string, init: RequestInit) => Promise<Response>, async (adapter) => {
      await expect(adapter.createSignedDownloadUrl("content/../private.pdf")).rejects.toThrow("Invalid object key");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("rejects a provider capability URL that points outside the configured project", async () => {
    await withAdapter(async () => new Response(JSON.stringify({
      signedURL: "https://attacker.example/object/sign/content/file?token=opaque",
    })), async (adapter) => {
      await expect(adapter.createSignedDownloadUrl("content/file.pdf")).rejects.toThrow("untrusted capability URL");
    });
  });

  it("sanitizes provider transport errors before they can expose a capability", async () => {
    await withAdapter(async () => {
      throw new Error("failed for https://test.supabase.co/private?token=secret-sentinel");
    }, async (adapter) => {
      let message = "";
      try {
        await adapter.createSignedDownloadUrl("content/file.pdf");
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toContain("Supabase storage request failed");
      expect(message).not.toContain("secret-sentinel");
    });
  });

  it("treats local octet-stream metadata as unknown and leaves signature verification authoritative", async () => {
    localRoot = await mkdtemp(join(tmpdir(), "edu-content-storage-"));
    process.env["STORAGE_PROVIDER"] = "local";
    process.env["STORAGE_LOCAL_ROOT"] = localRoot;
    process.env["STORAGE_LOCAL_SIGNING_SECRET"] = "test-local-storage-secret";
    vi.resetModules();

    const { contentStorageAdapter } = await import("./content-storage.js");
    const { getStorageProvider } = await import("./storage-provider-factory.js");
    const provider = getStorageProvider();
    const parts = {
      institutionId: "tenant",
      subjectOfferingId: "offering",
      contentItemId: "item",
      attachmentId: "attachment",
      mimeType: "application/pdf",
    };
    const key = provider.createObjectKey(parts);
    const bytes = Buffer.from("%PDF-1.7");
    await provider.putObject(key, Readable.from([bytes]), {
      contentType: "application/pdf",
      expectedSize: bytes.byteLength,
    });

    await expect(contentStorageAdapter.statObject(key.value)).resolves.toEqual({
      exists: true,
      byteSize: bytes.byteLength,
    });
  });
});

import Fastify from "fastify";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = {
  provider: process.env["STORAGE_PROVIDER"],
  localRoot: process.env["STORAGE_LOCAL_ROOT"],
  localSecret: process.env["STORAGE_LOCAL_SIGNING_SECRET"],
};
let storageRoot: string | undefined;

afterEach(async () => {
  if (storageRoot) {
    await rm(storageRoot, { recursive: true, force: true });
    storageRoot = undefined;
  }
  for (const [key, value] of [
    ["STORAGE_PROVIDER", originalEnv.provider],
    ["STORAGE_LOCAL_ROOT", originalEnv.localRoot],
    ["STORAGE_LOCAL_SIGNING_SECRET", originalEnv.localSecret],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.resetModules();
});

describe("local development storage upload route", () => {
  it("accepts a signed PDF upload and prevents capability replay from overwriting it", async () => {
    storageRoot = await mkdtemp(join(tmpdir(), "edu-local-route-"));
    process.env["STORAGE_PROVIDER"] = "local";
    process.env["STORAGE_LOCAL_ROOT"] = storageRoot;
    process.env["STORAGE_LOCAL_SIGNING_SECRET"] = "test-local-storage-secret";
    vi.resetModules();

    const { getStorageProvider } = await import("./storage-provider-factory.js");
    const { registerLocalDevStorageRoutes } = await import("./local-dev-storage.routes.js");
    const provider = getStorageProvider();
    const key = provider.createObjectKey({
      institutionId: "tenant",
      subjectOfferingId: "offering",
      contentItemId: "item",
      attachmentId: "attachment",
      mimeType: "application/pdf",
    });
    const initialBytes = Buffer.from("%PDF-1.7");
    const capability = await provider.createSignedWriteUrl(key, 60, {
      contentType: "application/pdf",
      expectedSize: initialBytes.byteLength,
    });
    const app = Fastify({ logger: false, routerOptions: { maxParamLength: 2048 } });
    app.decorate("applyRateLimitPolicy", (_policy: string) => async () => undefined);
    await app.register(registerLocalDevStorageRoutes);
    await app.ready();

    const first = await app.inject({
      method: "POST",
      url: capability.uploadUrl,
      headers: { "content-type": "application/pdf" },
      payload: initialBytes,
    });
    expect(first.statusCode).toBe(201);

    const replay = await app.inject({
      method: "POST",
      url: capability.uploadUrl,
      headers: { "content-type": "application/pdf" },
      payload: Buffer.from("%PDF-1.8"),
    });
    expect(replay.statusCode).toBe(409);
    await expect(readFile(join(storageRoot, key.value))).resolves.toEqual(initialBytes);

    await app.close();
  });

  it("rejects a signed upload that exceeds its reserved byte size", async () => {
    storageRoot = await mkdtemp(join(tmpdir(), "edu-local-route-size-"));
    process.env["STORAGE_PROVIDER"] = "local";
    process.env["STORAGE_LOCAL_ROOT"] = storageRoot;
    process.env["STORAGE_LOCAL_SIGNING_SECRET"] = "test-local-storage-secret";
    vi.resetModules();

    const { getStorageProvider } = await import("./storage-provider-factory.js");
    const { registerLocalDevStorageRoutes } = await import("./local-dev-storage.routes.js");
    const provider = getStorageProvider();
    const key = provider.createObjectKey({
      institutionId: "tenant",
      subjectOfferingId: "offering",
      contentItemId: "item",
      attachmentId: "oversize",
      mimeType: "application/pdf",
    });
    const capability = await provider.createSignedWriteUrl(key, 60, {
      contentType: "application/pdf",
      expectedSize: 5,
    });
    const app = Fastify({ logger: false, routerOptions: { maxParamLength: 2048 } });
    app.decorate("applyRateLimitPolicy", (_policy: string) => async () => undefined);
    await app.register(registerLocalDevStorageRoutes);
    await app.ready();

    const response = await app.inject({
      method: "POST",
      url: capability.uploadUrl,
      headers: { "content-type": "application/pdf" },
      payload: Buffer.from("%PDF-1.7"),
    });
    expect(response.statusCode).toBe(400);
    await expect(readFile(join(storageRoot, key.value))).rejects.toMatchObject({ code: "ENOENT" });

    await app.close();
  });
});

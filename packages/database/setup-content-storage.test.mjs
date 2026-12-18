import test from "node:test";
import assert from "node:assert/strict";
import {
  CONTENT_STORAGE_BUCKET_CONTRACT,
  provisionContentBucket,
} from "./setup-content-storage.mjs";

test("updates an existing bucket to the private source-backed contract", async () => {
  const calls = [];
  const result = await provisionContentBucket({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "not-a-real-secret",
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(null, { status: calls.length === 1 ? 200 : 200 });
    },
  });

  assert.equal(result, "updated");
  assert.equal(calls[0]?.init.method, "HEAD");
  assert.equal(calls[1]?.init.method, "PUT");
  const payload = JSON.parse(String(calls[1]?.init.body));
  assert.equal(Object.hasOwn(payload, "id"), false);
  assert.equal(payload.public, false);
  assert.equal(payload.file_size_limit, 52_428_800);
  assert.deepEqual(payload.allowed_mime_types, CONTENT_STORAGE_BUCKET_CONTRACT.allowedMimeTypes);
});

test("creates a missing bucket with private access", async () => {
  const calls = [];
  const result = await provisionContentBucket({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "not-a-real-secret",
    fetchImpl: async (_url, init) => {
      calls.push(init);
      return new Response(null, { status: calls.length === 1 ? 404 : 200 });
    },
  });

  assert.equal(result, "created");
  assert.equal(calls[1]?.method, "POST");
  assert.equal(JSON.parse(String(calls[1]?.body)).public, false);
});

test("rejects non-HTTPS targets before making a provider request", async () => {
  let requested = false;
  await assert.rejects(
    provisionContentBucket({
      supabaseUrl: "http://example.supabase.co",
      serviceRoleKey: "not-a-real-secret",
      fetchImpl: async () => {
        requested = true;
        return new Response(null, { status: 200 });
      },
    }),
    /HTTPS project origin/,
  );
  assert.equal(requested, false);
});

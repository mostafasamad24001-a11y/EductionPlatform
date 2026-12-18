#!/usr/bin/env node

/**
 * Explicit Supabase bucket provisioning for production operators.
 *
 * This script is never run as part of local development or automated builds.
 * It creates or updates only the configured content bucket, and always
 * enforces private visibility and the application allowlist.
 */

import { pathToFileURL } from "node:url";

export const CONTENT_STORAGE_BUCKET_CONTRACT = Object.freeze({
  defaultName: "content",
  public: false,
  fileSizeLimit: 52_428_800,
  allowedMimeTypes: Object.freeze([
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "image/png",
    "image/jpeg",
    "image/gif",
    "audio/mpeg",
    "audio/wav",
  ]),
});

function validateConfig({ supabaseUrl, serviceRoleKey, bucketName }) {
  if (typeof supabaseUrl !== "string" || supabaseUrl.trim() === "") {
    throw new Error("SUPABASE_URL is required.");
  }
  if (typeof serviceRoleKey !== "string" || serviceRoleKey.trim() === "") {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required.");
  }
  let url;
  try {
    url = new URL(supabaseUrl);
  } catch {
    throw new Error("SUPABASE_URL must be a valid project URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== "" ||
    (url.pathname !== "" && url.pathname !== "/")
  ) {
    throw new Error("SUPABASE_URL must be an HTTPS project origin.");
  }
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(bucketName)) {
    throw new Error("SUPABASE_STORAGE_BUCKET must be a valid bucket name.");
  }
  return url.origin;
}

function contractPayload(bucketName, creating = false) {
  return {
    ...(creating ? { id: bucketName, name: bucketName } : {}),
    public: CONTENT_STORAGE_BUCKET_CONTRACT.public,
    file_size_limit: CONTENT_STORAGE_BUCKET_CONTRACT.fileSizeLimit,
    allowed_mime_types: [...CONTENT_STORAGE_BUCKET_CONTRACT.allowedMimeTypes],
  };
}

export async function provisionContentBucket({
  supabaseUrl,
  serviceRoleKey,
  bucketName = CONTENT_STORAGE_BUCKET_CONTRACT.defaultName,
  fetchImpl = fetch,
}) {
  const origin = validateConfig({ supabaseUrl, serviceRoleKey, bucketName });
  const headers = {
    Authorization: `Bearer ${serviceRoleKey}`,
    apikey: serviceRoleKey,
    "Content-Type": "application/json",
  };
  const bucketPath = `/storage/v1/bucket/${encodeURIComponent(bucketName)}`;
  const lookup = await fetchImpl(new URL(bucketPath, origin), {
    method: "HEAD",
    headers,
  });

  if (lookup.status === 404) {
    const created = await fetchImpl(new URL("/storage/v1/bucket", origin), {
      method: "POST",
      headers,
      body: JSON.stringify(contractPayload(bucketName, true)),
    });
    if (!created.ok) {
      throw new Error(`Failed to create private storage bucket (HTTP ${created.status}).`);
    }
    return "created";
  }
  if (!lookup.ok) {
    throw new Error(`Failed to inspect storage bucket (HTTP ${lookup.status}).`);
  }

  const updated = await fetchImpl(new URL(bucketPath, origin), {
    method: "PUT",
    headers,
    body: JSON.stringify(contractPayload(bucketName)),
  });
  if (!updated.ok) {
    throw new Error(`Failed to enforce private storage bucket settings (HTTP ${updated.status}).`);
  }
  return "updated";
}

async function main() {
  const result = await provisionContentBucket({
    supabaseUrl: process.env["SUPABASE_URL"],
    serviceRoleKey: process.env["SUPABASE_SERVICE_ROLE_KEY"],
    bucketName: process.env["SUPABASE_STORAGE_BUCKET"] || CONTENT_STORAGE_BUCKET_CONTRACT.defaultName,
  });
  console.log(`Private content storage bucket ${result}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    // Do not print provider response bodies or configuration values.
    console.error(error instanceof Error ? error.message : "Storage setup failed.");
    process.exitCode = 1;
  });
}

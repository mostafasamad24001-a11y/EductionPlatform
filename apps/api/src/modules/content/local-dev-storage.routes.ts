/**
 * Local Development Storage Routes (Phase 1, Prompt 6).
 *
 * Redeems signed capabilities issued by the LocalStorageProvider.
 * These routes are ONLY registered when STORAGE_PROVIDER=local.
 *
 * Endpoints:
 *   GET  /api/v1/dev-storage/read/:capability   - Stream object content
 *   POST /api/v1/dev-storage/write/:capability  - Accept object upload
 *
 * The capability token is an HMAC-signed payload containing:
 *   { op: "read"|"write", key: string, exp: timestamp, ct?: string, sz?: number }
 *
 * These routes are NOT protected by authentication - the capability IS the auth.
 * They are only registered in local mode, so no production exposure.
 *
 * Security contract (PHASE 2 PROMPT 9):
 * - Every failure is an AppError, so status code, envelope and requestId come
 *   from the central handler; no route serializes an error body.
 * - Both endpoints are charged against the STORAGE_OPERATION policy. There is
 *   no principal on a capability-authenticated request, so the policy falls
 *   back to the peer address — which is exactly the bucket an unauthenticated
 *   caller can be limited by.
 */

import { Readable } from "node:stream";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import {
  ALLOWED_MIME_TYPES,
  CONTENT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_CONTENT_TYPES,
} from "@education-template/shared";
import { getStorageProvider } from "./storage-provider-factory.js";
import { LocalStorageProvider, type ObjectKey, StorageError } from "@education-template/database";
import {
  DevStorageUnavailableError,
  SignedAccessExpiredError,
  SignedAccessInvalidError,
  SignedObjectNotFoundError,
  SignedRequestBodyError,
  toStorageFailure,
} from "./dev-storage-errors.js";

/**
 * The local storage layer cannot persist a declared content-type per object,
 * so reads surface "application/octet-stream". For canonical image assets we
 * recover a safe inline-displayable type from the trusted object-key
 * extension the provider accepted at storage time — never from request input.
 */
const CONTENT_TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function effectiveStoredContentType(
  key: ObjectKey,
  storedContentType: string | undefined,
): string {
  if (storedContentType !== undefined && storedContentType !== "application/octet-stream") {
    return storedContentType;
  }
  const lower = key.value.toLowerCase();
  for (const [ext, type] of Object.entries(CONTENT_TYPE_BY_EXTENSION)) {
    if (lower.endsWith(ext)) {
      return type;
    }
  }
  return storedContentType ?? "application/octet-stream";
}

/**
 * Register local dev storage routes.
 * Only called when STORAGE_PROVIDER=local.
 */
export async function registerLocalDevStorageRoutes(app: FastifyInstance): Promise<void> {
  const storageOperation = app.applyRateLimitPolicy("STORAGE_OPERATION");

  // Byte uploads MUST arrive as a raw buffer body, not a JSON one. Scope-limited
  // to this plugin context so no other route loses its JSON body parsing.
  const rawUploadTypes = new Set<string>([
    ...ALLOWED_MIME_TYPES,
    ...SUPPORT_ATTACHMENT_CONTENT_TYPES,
    "image/webp",
    "application/octet-stream",
  ]);
  for (const type of rawUploadTypes) {
    if (app.hasContentTypeParser(type)) app.removeContentTypeParser(type);
    app.addContentTypeParser(type, {
      parseAs: "buffer",
      bodyLimit: CONTENT_ATTACHMENT_MAX_BYTES,
    }, (_request, body, done) => {
      done(null, body as Buffer);
    });
  }

  // --- GET: stream object content with safe headers -----------------------
  app.get(
    "/api/v1/dev-storage/read/:capability",
    { preHandler: [storageOperation] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { capability } = request.params as { capability: string };

      const provider = getStorageProvider();
      if (!(provider instanceof LocalStorageProvider)) {
        throw new DevStorageUnavailableError();
      }

      const key = await provider.validateSignedReadCapability(capability);
      if (!key) {
        throw new SignedAccessExpiredError();
      }

      const result = await provider.getObject(key);
      if (!result) {
        throw new SignedObjectNotFoundError();
      }

      // Stream the object
      reply.header("Content-Type", effectiveStoredContentType(result.metadata.key, result.metadata.contentType));
      reply.header("Content-Length", result.metadata.byteSize.toString());
      reply.header("Cache-Control", "private, no-store, max-age=0");
      reply.header("X-Content-Type-Options", "nosniff");

      // Convert web stream to Node stream for Fastify
      const nodeStream = Readable.fromWeb(result.stream as ReadableStream<Uint8Array>);
      return reply.send(nodeStream);
    },
  );

  // POST /api/v1/dev-storage/write/:capability
  app.post(
    "/api/v1/dev-storage/write/:capability",
    { bodyLimit: CONTENT_ATTACHMENT_MAX_BYTES, preHandler: [storageOperation] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { capability } = request.params as { capability: string };

      const provider = getStorageProvider();
      if (!(provider instanceof LocalStorageProvider)) {
        throw new DevStorageUnavailableError();
      }

      const key = await provider.validateSignedWriteCapability(capability);
      if (!key) {
        throw new SignedAccessExpiredError();
      }

      try {
        const raw = request.body as unknown;
        let stream: NodeJS.ReadableStream | undefined;
        if (raw && typeof (raw as NodeJS.ReadableStream).pipe === "function") {
          stream = raw as NodeJS.ReadableStream;
        } else if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
          // Raw byte payloads arrive as buffers in this plugin scope; wrap into
          // a stream so putObject's streaming API is satisfied.
          stream = Readable.from(Buffer.from(raw)) as unknown as NodeJS.ReadableStream;
        }
        if (!stream) {
          throw new SignedRequestBodyError();
        }

        // Use the provider's verifyCapability method (exposed for this purpose)
        const capabilityData = provider.verifyCapability(capability);
        if (!capabilityData?.valid || !capabilityData.capability) {
          throw new SignedAccessInvalidError();
        }

        await provider.putObject(
          key,
          stream as unknown as ReadableStream<Uint8Array> | NodeJS.ReadableStream,
          {
            contentType: capabilityData.capability.ct,
            expectedSize: capabilityData.capability.sz,
            overwrite: false,
          },
        );

        return reply.code(201).send({ success: true });
      } catch (error) {
        if (error instanceof StorageError) {
          throw toStorageFailure(error);
        }
        throw error;
      }
    },
  );
}

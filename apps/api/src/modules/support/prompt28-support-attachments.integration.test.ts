import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { StorageProvider } from "@education-template/database";
import { createObjectKey, sha256Hex } from "@education-template/database";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let root: string;
let provider: StorageProvider;
let supportAttachmentsService: typeof import("./support-attachments.service.js")["supportAttachmentsService"];
let withCanonicalAttachmentCompensation: typeof import("./support-attachments.service.js")["withCanonicalAttachmentCompensation"];
let SupportAttachmentInvalidError: typeof import("./support-errors.js")["SupportAttachmentInvalidError"];

const originalEnv = {
  provider: process.env["STORAGE_PROVIDER"],
  root: process.env["STORAGE_LOCAL_ROOT"],
  secret: process.env["STORAGE_LOCAL_SIGNING_SECRET"],
};

async function readAll(stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream): Promise<Buffer> {
  const iterable = typeof (stream as NodeJS.ReadableStream).pipe === "function"
    ? (stream as NodeJS.ReadableStream)
    : Readable.fromWeb(stream as ReadableStream<Uint8Array>);
  const chunks: Buffer[] = [];
  for await (const chunk of iterable as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

const institutionId = randomUUID();
const caseId = randomUUID();
const messageId = randomUUID();

function stagingKey(): string {
  return `institutions/${institutionId}/support/staging/${randomUUID()}`;
}

async function stagePdf(bytes: Buffer): Promise<string> {
  const key = stagingKey();
  await provider.putObject(createObjectKey(key), Readable.from([bytes]), {
    contentType: "application/pdf",
    expectedSize: bytes.byteLength,
    overwrite: false,
  });
  return key;
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "edu-p28-support-"));
  process.env["STORAGE_PROVIDER"] = "local";
  process.env["STORAGE_LOCAL_ROOT"] = root;
  process.env["STORAGE_LOCAL_SIGNING_SECRET"] = "p28-support-storage-secret";
  vi.resetModules();

  const factory = await import("../content/storage-provider-factory.js");
  provider = factory.getStorageProvider();
  ({ supportAttachmentsService, withCanonicalAttachmentCompensation } =
    await import("./support-attachments.service.js"));
  ({ SupportAttachmentInvalidError } = await import("./support-errors.js"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
  for (const [key, value] of [
    ["STORAGE_PROVIDER", originalEnv.provider],
    ["STORAGE_LOCAL_ROOT", originalEnv.root],
    ["STORAGE_LOCAL_SIGNING_SECRET", originalEnv.secret],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.resetModules();
});

describe("Prompt 28 support attachment integrity with a real local provider", () => {
  it("stores the SHA-256 of actual bytes and refuses a mutated object on access", async () => {
    const bytes = Buffer.from("%PDF-1.7\nPrompt 28 support fixture\n%%EOF\n");
    const objectKey = await stagePdf(bytes);
    const rows = await supportAttachmentsService.finalizeToMessage(
      institutionId,
      caseId,
      messageId,
      [{ objectKey, originalFilename: "support.pdf", contentType: "application/pdf" }],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.content_sha256).toBe(sha256Hex(bytes));
    expect(rows[0]?.byte_size).toBe(bytes.byteLength);
    const stored = await provider.getObject(createObjectKey(rows[0]!.object_key));
    expect(stored).not.toBeNull();
    expect(await readAll(stored!.stream)).toEqual(bytes);

    const expected = { sha256: rows[0]!.content_sha256, byteSize: rows[0]!.byte_size };
    await expect(supportAttachmentsService.signedReadAccess(rows[0]!.object_key, expected))
      .resolves.toMatchObject({ url: expect.stringContaining("/api/v1/dev-storage/read/") });

    const tampered = Buffer.from("%PDF-1.7\nTampered support fixture\n%%EOF\n");
    await provider.putObject(createObjectKey(rows[0]!.object_key), Readable.from([tampered]), {
      contentType: "application/pdf",
      expectedSize: tampered.byteLength,
      overwrite: true,
    });
    await expect(supportAttachmentsService.signedReadAccess(rows[0]!.object_key, expected))
      .rejects.toBeInstanceOf(SupportAttachmentInvalidError);
  });

  it("deletes canonical objects when the caller transaction fails after finalize", async () => {
    const bytes = Buffer.from("%PDF-1.7\nCompensation fixture\n%%EOF\n");
    const objectKey = await stagePdf(bytes);
    const rows = await supportAttachmentsService.finalizeToMessage(
      institutionId,
      caseId,
      messageId,
      [{ objectKey, originalFilename: "compensate.pdf", contentType: "application/pdf" }],
    );
    const canonicalKey = rows[0]!.object_key;
    expect(await provider.getMetadata(createObjectKey(canonicalKey))).not.toBeNull();

    await expect(withCanonicalAttachmentCompensation(async (track) => {
      track(rows);
      throw new Error("metadata insert failed");
    })).rejects.toThrow("metadata insert failed");

    expect(await provider.getMetadata(createObjectKey(canonicalKey))).toBeNull();
  });

  it("rejects a reservation whose declared type does not match its bytes", async () => {
    const bytes = Buffer.from("%PDF-1.7\nWrong type fixture\n%%EOF\n");
    const objectKey = await stagePdf(bytes);
    await expect(supportAttachmentsService.finalizeToMessage(
      institutionId,
      caseId,
      messageId,
      [{ objectKey, originalFilename: "wrong.png", contentType: "image/png" }],
    )).rejects.toBeInstanceOf(SupportAttachmentInvalidError);
    expect(await provider.getMetadata(createObjectKey(objectKey))).toBeNull();
  });
});



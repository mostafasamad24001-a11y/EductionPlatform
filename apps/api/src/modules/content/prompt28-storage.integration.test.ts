import Fastify, { type FastifyInstance } from "fastify";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import type { StorageProvider } from "@education-template/database";
import { sha256Hex } from "@education-template/database";
import {
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  content_attachments,
  content_items,
  institutions,
  institution_memberships,
  offering_enrollments,
  subjects,
  subject_offerings,
  teaching_assignments,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
let storageRoot: string;
let app: FastifyInstance;
let provider: StorageProvider;
let contentManagementService: typeof import("./content.service.js")["contentManagementService"];
let contentUploadService: typeof import("./content-upload.service.js")["contentUploadService"];
let contentManagementReadService: typeof import("./content-read.service.js")["contentManagementReadService"];
let ContentIntegrityMismatchError: typeof import("./content-errors.js").ContentIntegrityMismatchError;
let ContentItemNotFoundError: typeof import("./content-errors.js").ContentItemNotFoundError;

vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const originalEnv = {
  provider: process.env["STORAGE_PROVIDER"],
  root: process.env["STORAGE_LOCAL_ROOT"],
  secret: process.env["STORAGE_LOCAL_SIGNING_SECRET"],
};
const institutionIds: string[] = [];

interface Context {
  institutionId: string;
  teacherId: string;
  offeringId: string;
}

async function createContext(label: string): Promise<Context> {
  const [institution] = await db.insert(institutions).values({
    name: label,
    slug: `p28-storage-${randomUuid()}`,
    timezone: "Asia/Baghdad",
  }).returning();
  institutionIds.push(institution!.id);

  const [user] = await db.insert(application_users).values({
    email: uniqueEmail("p28storage"),
    status: "active",
    display_name: "Teacher",
  }).returning();
  const [teacher] = await db.insert(institution_memberships).values({
    institution_id: institution!.id,
    user_id: user!.id,
    status: "active",
  }).returning();
  const [year] = await db.insert(academic_years).values({
    institution_id: institution!.id,
    name: label,
    start_date: "2026-01-01",
    end_date: "2027-12-31",
  }).returning();
  const [term] = await db.insert(academic_terms).values({
    institution_id: institution!.id,
    academic_year_id: year!.id,
    sequence: 1,
    name: label,
    start_date: "2026-01-01",
    end_date: "2027-12-31",
  }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({
    institution_id: institution!.id,
    academic_year_id: year!.id,
    name: label,
  }).returning();
  const [subject] = await db.insert(subjects).values({
    institution_id: institution!.id,
    name: label,
  }).returning();
  const [offering] = await db.insert(subject_offerings).values({
    institution_id: institution!.id,
    subject_id: subject!.id,
    academic_term_id: term!.id,
    academic_cohort_id: cohort!.id,
  }).returning();
  await db.insert(teaching_assignments).values({
    institution_id: institution!.id,
    institution_membership_id: teacher!.id,
    subject_offering_id: offering!.id,
  });

  return { institutionId: institution!.id, teacherId: teacher!.id, offeringId: offering!.id };
}

const policy = (ctx: Context) => ({
  callerMembershipId: ctx.teacherId,
  broad: false,
});
const actor = (ctx: Context) =>
  createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId });

async function createDraft(ctx: Context) {
  return contentManagementService.create(
    ctx.institutionId,
    policy(ctx),
    { subjectOfferingId: ctx.offeringId, title: "Binary proof", contentType: "file" },
    actor(ctx),
  );
}

async function uploadBytes(url: string, bytes: Buffer, contentType: string) {
  const response = await app.inject({
    method: "POST",
    url,
    headers: { "content-type": contentType },
    payload: bytes,
  });
  expect(response.statusCode).toBe(201);
}

beforeAll(async () => {
  db = getTestDb();
  storageRoot = await mkdtemp(join(tmpdir(), "edu-p28-content-"));
  process.env["STORAGE_PROVIDER"] = "local";
  process.env["STORAGE_LOCAL_ROOT"] = storageRoot;
  process.env["STORAGE_LOCAL_SIGNING_SECRET"] = "p28-local-storage-secret";
  vi.resetModules();

  ({ contentManagementService } = await import("./content.service.js"));
  ({ contentUploadService } = await import("./content-upload.service.js"));
  ({ contentManagementReadService } = await import("./content-read.service.js"));
  ({ ContentIntegrityMismatchError, ContentItemNotFoundError } = await import("./content-errors.js"));
  const factory = await import("./storage-provider-factory.js");
  provider = factory.getStorageProvider();
  const { registerLocalDevStorageRoutes } = await import("./local-dev-storage.routes.js");

  app = Fastify({ logger: false, routerOptions: { maxParamLength: 2048 } });
  app.decorate("applyRateLimitPolicy", (_policy: string) => async () => undefined);
  await app.register(registerLocalDevStorageRoutes);
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  if (institutionIds.length) {
    await db.delete(content_attachments).where(inArray(content_attachments.institution_id, institutionIds));
    await db.delete(content_items).where(inArray(content_items.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    const users = await db.select({ id: institution_memberships.user_id })
      .from(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    const { audit_logs } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => {
      await tx.delete(audit_logs).where(inArray(audit_logs.institution_id, institutionIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    if (users.length) {
      await db.delete(application_users).where(inArray(application_users.id, users.map((row) => row.id)));
    }
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
  await rm(storageRoot, { recursive: true, force: true });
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

describe("Prompt 28 content attachment persistence with a real local provider", () => {
  it("stores a real PDF, persists its SHA-256, serves the same bytes and refuses tampering", async () => {
    const ctx = await createContext("P28 lifecycle");
    const draft = await createDraft(ctx);
    const bytes = Buffer.from("%PDF-1.7\nPrompt 28 binary fixture\n%%EOF\n");

    const reservation = await contentUploadService.reserveAttachment(
      ctx.institutionId,
      draft.id,
      policy(ctx),
      { originalFilename: "proof.pdf", mimeType: "application/pdf", byteSize: bytes.byteLength },
      actor(ctx),
    );
    // The metadata row exists BEFORE any capability is handed to a client.
    const [rowAfterReserve] = await db.select()
      .from(content_attachments)
      .where(and(
        eq(content_attachments.institution_id, ctx.institutionId),
        eq(content_attachments.content_item_id, draft.id),
      ));
    expect(rowAfterReserve?.storage_state).toBe("pending_upload");

    await uploadBytes(reservation.uploadUrl, bytes, "application/pdf");
    await contentUploadService.confirmAttachment(
      ctx.institutionId,
      draft.id,
      policy(ctx),
      actor(ctx),
    );

    const [row] = await db.select()
      .from(content_attachments)
      .where(and(
        eq(content_attachments.institution_id, ctx.institutionId),
        eq(content_attachments.content_item_id, draft.id),
      ));
    expect(row?.storage_state).toBe("ready");
    expect(row?.content_sha256).toBe(sha256Hex(bytes));

    const download = await contentManagementReadService.download(
      ctx.institutionId,
      draft.id,
      policy(ctx),
    );
    const response = await app.inject({ method: "GET", url: download.url });
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(bytes);

    // Simulate an out-of-band mutation of the stored object. The next
    // authorization must fail before minting another download capability.
    const tampered = Buffer.from("%PDF-1.7\nTampered fixture\n%%EOF\n");
    await provider.putObject(
      { value: row!.object_key },
      Readable.from([tampered]),
      { contentType: "application/pdf", expectedSize: tampered.byteLength, overwrite: true },
    );
    await expect(contentManagementReadService.download(
      ctx.institutionId,
      draft.id,
      policy(ctx),
    )).rejects.toBeInstanceOf(ContentIntegrityMismatchError);
  });

  it("refuses a reservation for another tenant's content item", async () => {
    const owner = await createContext("P28 owner");
    const other = await createContext("P28 other");
    const draft = await createDraft(owner);
    await expect(contentUploadService.reserveAttachment(
      other.institutionId,
      draft.id,
      policy(other),
      { originalFilename: "proof.pdf", mimeType: "application/pdf", byteSize: 8 },
      actor(other),
    )).rejects.toBeInstanceOf(ContentItemNotFoundError);
  });

  it("cleanup removes an expired pending object but preserves a ready attachment", async () => {
    const ctx = await createContext("P28 cleanup");
    const ready = await createDraft(ctx);
    const pending = await createDraft(ctx);
    const bytes = Buffer.from("%PDF-1.7\ncleanup\n%%EOF\n");

    const readyReservation = await contentUploadService.reserveAttachment(
      ctx.institutionId,
      ready.id,
      policy(ctx),
      { originalFilename: "ready.pdf", mimeType: "application/pdf", byteSize: bytes.byteLength },
      actor(ctx),
    );
    await uploadBytes(readyReservation.uploadUrl, bytes, "application/pdf");
    await contentUploadService.confirmAttachment(ctx.institutionId, ready.id, policy(ctx), actor(ctx));

    const pendingReservation = await contentUploadService.reserveAttachment(
      ctx.institutionId,
      pending.id,
      policy(ctx),
      { originalFilename: "pending.pdf", mimeType: "application/pdf", byteSize: bytes.byteLength },
      actor(ctx),
    );
    await uploadBytes(pendingReservation.uploadUrl, bytes, "application/pdf");
    await db.update(content_attachments)
      .set({ upload_expires_at: new Date("2020-01-01T00:00:00Z") })
      .where(and(
        eq(content_attachments.institution_id, ctx.institutionId),
        eq(content_attachments.content_item_id, pending.id),
      ));

    const result = await contentUploadService.cleanupExpiredAttachments({ dryRun: false, limit: 100 });
    expect(result.dryRun).toBe(false);
    const remaining = await db.select()
      .from(content_attachments)
      .where(inArray(content_attachments.content_item_id, [ready.id, pending.id]));
    expect(remaining.map((row) => row.content_item_id)).toEqual([ready.id]);
    expect(remaining[0]?.storage_state).toBe("ready");
  });
});

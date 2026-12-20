import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  content_items,
  content_attachments,
  institutions,
  subject_offerings,
  subjects,
  academic_years,
  academic_terms,
  academic_cohorts,
  institution_memberships,
  application_users,
} from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid } from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;

const instIds: string[] = [];
const contentItemIds: string[] = [];
const attachmentIds: string[] = [];

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (attachmentIds.length) await db.delete(content_attachments).where(inArray(content_attachments.id, attachmentIds));
  if (contentItemIds.length) await db.delete(content_items).where(inArray(content_items.id, contentItemIds));
  if (instIds.length) {
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, instIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, instIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, instIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, instIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, instIds));
    const users = await db.select({ id: institution_memberships.user_id })
      .from(institution_memberships).where(inArray(institution_memberships.institution_id, instIds));
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, instIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, instIds));
  }
  await closeTestDb();
});

async function createInstitution(name: string): Promise<string> {
  const slug = `content-test-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUuid().slice(0, 6)}`;
  const [row] = await db.insert(institutions).values({ name, slug }).returning();
  instIds.push(row!.id);
  return row!.id;
}

async function createOffering(instId: string, label: string): Promise<{ offeringId: string; membershipId: string }> {
  const [year] = await db.insert(academic_years).values({
    institution_id: instId, name: `${label}-year-${randomUuid().slice(0, 4)}`, start_date: "2026-01-01", end_date: "2026-12-31",
  }).returning();
  const [term] = await db.insert(academic_terms).values({
    institution_id: instId, academic_year_id: year!.id, sequence: 1, name: `${label}-term-${randomUuid().slice(0, 4)}`,
    start_date: "2026-01-01", end_date: "2026-06-30",
  }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({
    institution_id: instId, academic_year_id: year!.id, name: `${label}-cohort-${randomUuid().slice(0, 4)}`,
  }).returning();
  const [subject] = await db.insert(subjects).values({
    institution_id: instId, name: `${label}-subject-${randomUuid().slice(0, 4)}`,
  }).returning();
  const [offering] = await db.insert(subject_offerings).values({
    institution_id: instId, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id,
  }).returning();

  const [user] = await db.insert(application_users).values({
    email: `content-test-${randomUuid().slice(0, 8)}@test.com`, status: "active", display_name: label,
  }).returning();
  const [membership] = await db.insert(institution_memberships).values({
    institution_id: instId, user_id: user!.id, status: "active",
  }).returning();

  return { offeringId: offering!.id, membershipId: membership!.id };
}

function contentItemValues(overrides: Partial<{
  institution_id: string;
  subject_offering_id: string;
  title: string;
  content_type: "file" | "url";
  external_url: string | null;
  status: string;
  created_by_membership_id: string;
  updated_by_membership_id: string;
}> = {}) {
  return {
    institution_id: overrides.institution_id ?? "",
    subject_offering_id: overrides.subject_offering_id ?? "",
    title: overrides.title ?? "Test Content",
    content_type: overrides.content_type as "file" | "url" ?? "file",
    external_url: overrides.external_url ?? null,
    status: overrides.status ?? "draft",
    created_by_membership_id: overrides.created_by_membership_id ?? "",
    updated_by_membership_id: overrides.updated_by_membership_id ?? "",
  };
}

function attachmentValues(overrides: Partial<{
  institution_id: string;
  subject_offering_id: string;
  content_item_id: string;
  object_key: string;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  storage_state: string;
}> = {}) {
  return {
    institution_id: overrides.institution_id ?? "",
    subject_offering_id: overrides.subject_offering_id ?? "",
    content_item_id: overrides.content_item_id ?? "",
    object_key: overrides.object_key ?? `content/test/${randomUuid()}.pdf`,
    original_filename: overrides.original_filename ?? "test.pdf",
    mime_type: overrides.mime_type ?? "application/pdf",
    byte_size: overrides.byte_size ?? 1024,
    storage_state: overrides.storage_state ?? "pending_upload",
  };
}

describe("Content database contract", () => {
  describe("A. Insert valid content_items", () => {
    it("should insert a file-type content item with all columns", async () => {
      const instId = await createInstitution("File Item");
      const { offeringId, membershipId } = await createOffering(instId, "FileItem");
      const values = contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "Lecture Notes", content_type: "file", status: "draft",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      });
      const [row] = await db.insert(content_items).values(values).returning();
      contentItemIds.push(row!.id);
      expect(row!.id).toBeDefined();
      expect(row!.title).toBe("Lecture Notes");
      expect(row!.content_type).toBe("file");
      expect(row!.external_url).toBeNull();
      expect(row!.status).toBe("draft");
      expect(row!.institution_id).toBe(instId);
      expect(row!.subject_offering_id).toBe(offeringId);
    });

    it("should insert a url-type content item with external_url", async () => {
      const instId = await createInstitution("URL Item");
      const { offeringId, membershipId } = await createOffering(instId, "URLItem");
      const values = contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "Video Lecture", content_type: "url", external_url: "https://example.com/video.mp4",
        status: "draft", created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      });
      const [row] = await db.insert(content_items).values(values).returning();
      contentItemIds.push(row!.id);
      expect(row!.content_type).toBe("url");
      expect(row!.external_url).toBe("https://example.com/video.mp4");
    });
  });

  describe("B. Insert valid content_attachments", () => {
    it("should insert an attachment with subject_offering_id and object_key", async () => {
      const instId = await createInstitution("Attachment");
      const { offeringId, membershipId } = await createOffering(instId, "Attach");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "Item", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);

      const values = attachmentValues({
        institution_id: instId, subject_offering_id: offeringId,
        content_item_id: item!.id, object_key: `content/${instId}/${offeringId}/${item!.id}/att.pdf`,
      });
      const [row] = await db.insert(content_attachments).values(values).returning();
      attachmentIds.push(row!.id);
      expect(row!.id).toBeDefined();
      expect(row!.subject_offering_id).toBe(offeringId);
      expect(row!.object_key).toBe(values.object_key);
    });
  });

  describe("C. CHECK constraints on content_items", () => {
    it("should reject invalid status", async () => {
      const instId = await createInstitution("Bad Status");
      const { offeringId, membershipId } = await createOffering(instId, "BadStatus");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          status: "invalid_status", created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });

    it("should reject invalid content_type", async () => {
      const instId = await createInstitution("Bad ContentType");
      const { offeringId, membershipId } = await createOffering(instId, "BadCT");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_type: "invalid_type" as "file", created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });

    it("should reject file type with external_url set (type_url_check)", async () => {
      const instId = await createInstitution("File With URL");
      const { offeringId, membershipId } = await createOffering(instId, "FileURL");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_type: "file", external_url: "https://example.com/file.pdf",
          created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });

    it("should reject url type without external_url (type_url_check)", async () => {
      const instId = await createInstitution("URL No URL");
      const { offeringId, membershipId } = await createOffering(instId, "URLNoURL");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_type: "url", external_url: null,
          created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });

    it("should reject title > 200 chars", async () => {
      const instId = await createInstitution("Long Title");
      const { offeringId, membershipId } = await createOffering(instId, "LongTitle");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          title: "x".repeat(201),
          created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });

    it("should reject empty title", async () => {
      const instId = await createInstitution("Empty Title");
      const { offeringId, membershipId } = await createOffering(instId, "EmptyTitle");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          title: "",
          created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });

    it("should reject external_url > 2048 chars", async () => {
      const instId = await createInstitution("Long URL");
      const { offeringId, membershipId } = await createOffering(instId, "LongURL");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_type: "url", external_url: "https://example.com/" + "x".repeat(2048),
          created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });
  });

  describe("D. CHECK constraints on content_attachments", () => {
    it("should reject byte_size = 0", async () => {
      const instId = await createInstitution("Zero Size");
      const { offeringId, membershipId } = await createOffering(instId, "ZeroSize");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "Zero", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_item_id: item!.id, byte_size: 0,
        }))
      ).rejects.toThrow();
    });

    it("should reject byte_size > 52428800", async () => {
      const instId = await createInstitution("Huge Size");
      const { offeringId, membershipId } = await createOffering(instId, "HugeSize");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "Huge", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_item_id: item!.id, byte_size: 52428801,
        }))
      ).rejects.toThrow();
    });

    it("should reject invalid storage_state", async () => {
      const instId = await createInstitution("Bad State");
      const { offeringId, membershipId } = await createOffering(instId, "BadState");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "BadState", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_item_id: item!.id, storage_state: "invalid_state",
        }))
      ).rejects.toThrow();
    });

    it("should reject filename > 255 chars", async () => {
      const instId = await createInstitution("Long Filename");
      const { offeringId, membershipId } = await createOffering(instId, "LongFN");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "LongFN", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_item_id: item!.id, original_filename: "x".repeat(256),
        }))
      ).rejects.toThrow();
    });

    it("should reject object_key > 1024 chars", async () => {
      const instId = await createInstitution("Long ObjectKey");
      const { offeringId, membershipId } = await createOffering(instId, "LongOK");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "LongOK", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_item_id: item!.id, object_key: "x".repeat(1025),
        }))
      ).rejects.toThrow();
    });
  });

  describe("E. UNIQUE constraints", () => {
    it("should reject second attachment for same item (institution_item_unique)", async () => {
      const instId = await createInstitution("Dup Attach");
      const { offeringId, membershipId } = await createOffering(instId, "DupAttach");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "DupAttach", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      const base = attachmentValues({
        institution_id: instId, subject_offering_id: offeringId,
        content_item_id: item!.id,
      });
      const [att] = await db.insert(content_attachments).values(base).returning();
      attachmentIds.push(att!.id);
      await expect(
        db.insert(content_attachments).values({
          ...base, object_key: `content/${randomUuid()}/other.pdf`,
        })
      ).rejects.toThrow();
    });

    it("should reject duplicate object_key (object_key_unique)", async () => {
      const instId = await createInstitution("Dup ObjectKey");
      const { offeringId, membershipId } = await createOffering(instId, "DupOK");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "DupOK", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      const key = `content/${randomUuid()}/dup.pdf`;
      const [att] = await db.insert(content_attachments).values(attachmentValues({
        institution_id: instId, subject_offering_id: offeringId,
        content_item_id: item!.id, object_key: key,
      })).returning();
      attachmentIds.push(att!.id);

      const instId2 = await createInstitution("Dup ObjectKey 2");
      const { offeringId: offeringId2, membershipId: membershipId2 } = await createOffering(instId2, "DupOK2");
      const [item2] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId2, subject_offering_id: offeringId2,
        title: "DupOK2", content_type: "file",
        created_by_membership_id: membershipId2, updated_by_membership_id: membershipId2,
      })).returning();
      contentItemIds.push(item2!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId2, subject_offering_id: offeringId2,
          content_item_id: item2!.id, object_key: key,
        }))
      ).rejects.toThrow();
    });
  });

  describe("F. FK constraints", () => {
    it("should reject attachment with non-existent institution", async () => {
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: randomUuid(), subject_offering_id: randomUuid(),
          content_item_id: randomUuid(),
        }))
      ).rejects.toThrow();
    });

    it("should reject attachment with non-existent content_item", async () => {
      const instId = await createInstitution("FK No Item");
      const { offeringId } = await createOffering(instId, "FKNoItem");
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instId, subject_offering_id: offeringId,
          content_item_id: randomUuid(),
        }))
      ).rejects.toThrow();
    });

    it("should reject content_item with non-existent subject_offering", async () => {
      const instId = await createInstitution("FK No Offering");
      const { membershipId } = await createOffering(instId, "FKNoOffering");
      await expect(
        db.insert(content_items).values(contentItemValues({
          institution_id: instId, subject_offering_id: randomUuid(),
          created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
        }))
      ).rejects.toThrow();
    });
  });

  describe("G. RESTRICT delete constraints", () => {
    it("should reject deleting institution with content", async () => {
      const instId = await createInstitution("Restrict Delete Inst");
      const { offeringId, membershipId } = await createOffering(instId, "RestrictDel");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "RestrictDel", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.delete(institutions).where(eq(institutions.id, instId))
      ).rejects.toThrow();
    });

    it("should reject deleting subject_offering with content", async () => {
      const instId = await createInstitution("Restrict Delete SO");
      const { offeringId, membershipId } = await createOffering(instId, "RestrictSO");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "RestrictSO", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.delete(subject_offerings).where(eq(subject_offerings.id, offeringId))
      ).rejects.toThrow();
    });
  });

  describe("H. Draft file with 0 attachments is valid", () => {
    it("should allow a draft file-type content item with no attachment", async () => {
      const instId = await createInstitution("Draft No Attach");
      const { offeringId, membershipId } = await createOffering(instId, "DraftNA");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "Draft No Attach", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      expect(item!.id).toBeDefined();
      const count = await db.select({ id: content_attachments.id })
        .from(content_attachments)
        .where(eq(content_attachments.content_item_id, item!.id));
      expect(count).toHaveLength(0);
    });
  });

  describe("I. Composite FK: attachment references (institution_id, subject_offering_id, content_item_id)", () => {
    it("should enforce composite FK for attachment referencing content_item", async () => {
      const instId = await createInstitution("Composite FK");
      const { offeringId, membershipId } = await createOffering(instId, "CompFK");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instId, subject_offering_id: offeringId,
        title: "CompFK", content_type: "file",
        created_by_membership_id: membershipId, updated_by_membership_id: membershipId,
      })).returning();
      contentItemIds.push(item!.id);
      const [att] = await db.insert(content_attachments).values(attachmentValues({
        institution_id: instId, subject_offering_id: offeringId,
        content_item_id: item!.id,
      })).returning();
      attachmentIds.push(att!.id);
      expect(att!.institution_id).toBe(instId);
      expect(att!.subject_offering_id).toBe(offeringId);
      expect(att!.content_item_id).toBe(item!.id);
    });

    it("should reject attachment with wrong institution for existing content_item", async () => {
      const instA = await createInstitution("Comp FK A");
      const instB = await createInstitution("Comp FK B");
      const { offeringId: offeringA, membershipId: membershipA } = await createOffering(instA, "CompFKA");
      const { offeringId: offeringB } = await createOffering(instB, "CompFKB");
      const [item] = await db.insert(content_items).values(contentItemValues({
        institution_id: instA, subject_offering_id: offeringA,
        title: "CompFKA", content_type: "file",
        created_by_membership_id: membershipA, updated_by_membership_id: membershipA,
      })).returning();
      contentItemIds.push(item!.id);
      await expect(
        db.insert(content_attachments).values(attachmentValues({
          institution_id: instB, subject_offering_id: offeringB,
          content_item_id: item!.id,
        }))
      ).rejects.toThrow();
    });
  });

  describe("J. Schema inventory", () => {
    it("has expected columns on content_items", async () => {
      const columns = await db.execute<{ column_name: string }>(sql`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='content_items'
        ORDER BY ordinal_position
      `);
      expect(columns.map((r) => r.column_name)).toEqual([
        "id", "institution_id", "subject_offering_id", "title", "description",
        "content_type", "external_url", "status",
        "created_by_membership_id", "updated_by_membership_id",
        "created_at", "updated_at",
      ]);
    });

    it("has expected columns on content_attachments", async () => {
      const columns = await db.execute<{ column_name: string }>(sql`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='content_attachments'
        ORDER BY ordinal_position
      `);
      expect(columns.map((r) => r.column_name)).toEqual([
        "id", "institution_id", "subject_offering_id", "content_item_id",
        "object_key", "original_filename", "mime_type", "byte_size",
        "storage_state", "upload_expires_at",
        "created_at", "updated_at",
        "content_sha256", // Added by 0064_prompt28_attachment_integrity.
      ]);
    });

    it("has expected indexes on content_items", async () => {
      const indexes = await db.execute<{ indexname: string }>(sql`
        SELECT indexname FROM pg_indexes
        WHERE schemaname='public' AND tablename='content_items'
        ORDER BY indexname
      `);
      const names = indexes.map((r) => r.indexname);
      expect(names).toContain("content_items_pkey");
      expect(names).toContain("content_items_institution_offering_id_unique");
    });

    it("has expected indexes on content_attachments", async () => {
      const indexes = await db.execute<{ indexname: string }>(sql`
        SELECT indexname FROM pg_indexes
        WHERE schemaname='public' AND tablename='content_attachments'
        ORDER BY indexname
      `);
      const names = indexes.map((r) => r.indexname);
      expect(names).toContain("content_attachments_pkey");
      expect(names).toContain("content_attachments_institution_item_unique");
      expect(names).toContain("content_attachments_object_key_unique");
    });
  });
});

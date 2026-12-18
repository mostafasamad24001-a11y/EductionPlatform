import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import { institutions, rooms } from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid } from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>; const institutionIds: string[] = [];
beforeAll(() => { db = getTestDb(); });
afterAll(async () => { await db.delete(rooms).where(inArray(rooms.institution_id, institutionIds));
  await db.delete(institutions).where(inArray(institutions.id, institutionIds)); await closeTestDb(); });
async function institution(label: string) { const [row] = await db.insert(institutions).values({ name: label,
  slug: `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUuid().slice(0, 8)}` }).returning(); institutionIds.push(row.id); return row.id; }

describe("rooms database contracts", () => {
  it("enforces case-insensitive name and code uniqueness including archived rooms", async () => {
    const id = await institution("Rooms uniqueness");
    await db.insert(rooms).values({ institution_id: id, name: "Room 101", code: "A-101", status: "archived" });
    await expect(db.insert(rooms).values({ institution_id: id, name: "room 101" })).rejects.toThrow();
    await expect(db.insert(rooms).values({ institution_id: id, name: "Other", code: "a-101" })).rejects.toThrow();
  });
  it("allows the same normalized identity in another institution", async () => {
    const first = await institution("Rooms first"); const second = await institution("Rooms second");
    await db.insert(rooms).values([{ institution_id: first, name: "Lab", code: "L1" }, { institution_id: second, name: "lab", code: "l1" }]);
  });
  it("enforces status", async () => {
    const id = await institution("Rooms status");
    await expect(db.execute(sql`INSERT INTO rooms (institution_id,name,status) VALUES (${id}, 'Bad', 'inactive')`)).rejects.toThrow();
  });
  it("has the exact room conflict index and preserves physical duplicate index", async () => {
    const rows = await db.execute<{ indexname: string; indexdef: string }>(sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='scheduled_sessions' AND indexname IN ('scheduled_sessions_room_conflict_idx','scheduled_sessions_offering_date_time_unique') ORDER BY indexname`);
    const definitions = new Map(rows.map((row) => [row.indexname, row.indexdef]));
    expect(definitions.get("scheduled_sessions_room_conflict_idx")).toContain("(institution_id, room_id, date, start_time)");
    expect(definitions.get("scheduled_sessions_room_conflict_idx")).toContain("room_id IS NOT NULL");
    expect(definitions.get("scheduled_sessions_room_conflict_idx")).toContain("status = 'scheduled'");
    expect(definitions.get("scheduled_sessions_room_conflict_idx")).not.toContain("end_time");
    expect(definitions.get("scheduled_sessions_offering_date_time_unique")).toContain("(institution_id, subject_offering_id, date, start_time)");
  });
});

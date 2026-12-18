import { and, asc, eq, ilike, or } from "drizzle-orm";
import { rooms } from "@education-template/database";
import type { ListRoomsQuery } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

// Some isolated route tests replace the database package with a minimal mock
// that intentionally contains only the tables exercised by that test.
const roomTable = rooms ?? ({} as typeof rooms);

export const roomSelection = {
  id: roomTable.id, institutionId: roomTable.institution_id, name: roomTable.name,
  code: roomTable.code, building: roomTable.building, floor: roomTable.floor,
  status: roomTable.status, createdAt: roomTable.created_at, updatedAt: roomTable.updated_at,
};
export type RoomRow = typeof rooms.$inferSelect;

export const roomRepository = {
  async list(db: DbExecutor, institutionId: string, query: ListRoomsQuery) {
    const conditions = [eq(roomTable.institution_id, institutionId)];
    if (query.status) conditions.push(eq(roomTable.status, query.status));
    if (query.q) {
      const pattern = `%${query.q}%`;
      conditions.push(or(ilike(roomTable.name, pattern), ilike(roomTable.code, pattern), ilike(roomTable.building, pattern))!);
    }
    return db.select(roomSelection).from(roomTable).where(and(...conditions))
      .orderBy(asc(roomTable.name), asc(roomTable.id)).limit(query.limit + 1).offset(query.offset);
  },
  async find(db: DbExecutor, institutionId: string, id: string) {
    const rows = await db.select(roomSelection).from(roomTable)
      .where(and(eq(roomTable.institution_id, institutionId), eq(roomTable.id, id))).limit(1);
    return rows[0] ?? null;
  },
  async findForShare(db: DbExecutor, institutionId: string, id: string) {
    const rows = await db.select(roomSelection).from(roomTable)
      .where(and(eq(roomTable.institution_id, institutionId), eq(roomTable.id, id))).limit(1).for("share");
    return rows[0] ?? null;
  },
  async create(db: DbExecutor, value: typeof rooms.$inferInsert) {
    const rows = await db.insert(roomTable).values(value).returning(roomSelection);
    if (!rows[0]) throw new Error("Room insert returned no row");
    return rows[0];
  },
  async update(db: DbExecutor, institutionId: string, id: string, value: Partial<typeof rooms.$inferInsert>) {
    const rows = await db.update(roomTable).set({ ...value, updated_at: new Date() })
      .where(and(eq(roomTable.institution_id, institutionId), eq(roomTable.id, id))).returning(roomSelection);
    return rows[0] ?? null;
  },
};


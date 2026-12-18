import { and, asc, eq, ilike, or } from "drizzle-orm";
import { session_types } from "@education-template/database";
import type { ListSessionTypesQuery } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

const sessionTypeTable = session_types ?? ({} as typeof session_types);

export const sessionTypeSelection = {
  id: sessionTypeTable.id,
  institutionId: sessionTypeTable.institution_id,
  name: sessionTypeTable.name,
  code: sessionTypeTable.code,
  status: sessionTypeTable.status,
  createdAt: sessionTypeTable.created_at,
  updatedAt: sessionTypeTable.updated_at,
};

export const sessionTypeRepository = {
  async list(db: DbExecutor, institutionId: string, query: ListSessionTypesQuery) {
    const conditions = [eq(sessionTypeTable.institution_id, institutionId)];
    if (query.status) conditions.push(eq(sessionTypeTable.status, query.status));
    if (query.q) {
      const pattern = `%${query.q}%`;
      conditions.push(or(ilike(sessionTypeTable.name, pattern), ilike(sessionTypeTable.code, pattern))!);
    }
    return db.select(sessionTypeSelection).from(sessionTypeTable).where(and(...conditions))
      .orderBy(asc(sessionTypeTable.name), asc(sessionTypeTable.id))
      .limit(query.limit + 1).offset(query.offset);
  },

  async find(db: DbExecutor, institutionId: string, id: string) {
    const rows = await db.select(sessionTypeSelection).from(sessionTypeTable)
      .where(and(eq(sessionTypeTable.institution_id, institutionId), eq(sessionTypeTable.id, id))).limit(1);
    return rows[0] ?? null;
  },

  async findForShare(db: DbExecutor, institutionId: string, id: string) {
    const rows = await db.select(sessionTypeSelection).from(sessionTypeTable)
      .where(and(eq(sessionTypeTable.institution_id, institutionId), eq(sessionTypeTable.id, id)))
      .limit(1).for("share");
    return rows[0] ?? null;
  },

  async create(db: DbExecutor, value: typeof session_types.$inferInsert) {
    const rows = await db.insert(sessionTypeTable).values(value).returning(sessionTypeSelection);
    if (!rows[0]) throw new Error("Session type insert returned no row");
    return rows[0];
  },

  async update(
    db: DbExecutor,
    institutionId: string,
    id: string,
    value: Partial<typeof session_types.$inferInsert>,
  ) {
    const rows = await db.update(sessionTypeTable).set({ ...value, updated_at: new Date() })
      .where(and(eq(sessionTypeTable.institution_id, institutionId), eq(sessionTypeTable.id, id)))
      .returning(sessionTypeSelection);
    return rows[0] ?? null;
  },
};


import { createDatabase, closeDatabase, parseDatabaseConfig, ensureRuntimeRestrictedRoleMembership } from "@education-template/database";
for (const db of ["p29_medium","p29_large"]) {
  const c = createDatabase(parseDatabaseConfig({ DATABASE_URL: `postgresql://p10_cluster_admin@127.0.0.1:55449/${db}` }));
  const r = await ensureRuntimeRestrictedRoleMembership(c.db);
  console.log(db, JSON.stringify(r));
  await closeDatabase(c.client);
}

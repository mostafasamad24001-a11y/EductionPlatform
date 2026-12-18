import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import postgres from "postgres";
import { sql as dsql } from "drizzle-orm";
import {
  createDatabase,
  closeDatabase,
  parseDatabaseConfig,
  withRestrictedRequestContext,
} from "@education-template/database";

const base = "postgresql://p10_cluster_admin@127.0.0.1:55449";
const docsDir = path.resolve(process.cwd(), "../../docs/database-completion/stage-07");
const seedSummary = JSON.parse(fs.readFileSync(path.join(docsDir, "prompt-29-profile-seed-summary.json"), "utf8"));

async function verify(entry) {
  const dbName = `p29_${entry.profile}`;
  const s = entry.samples[0];
  const authId = randomUUID();
  const otherInst = entry.insts.find((id) => id !== s.inst);
  const admin = postgres(`${base}/${dbName}`, { max: 1 });
  await admin`insert into auth.users(id) values (${authId}) on conflict do nothing`;
  await admin`update application_users set auth_user_id = ${authId} where id = ${s.userId}`;
  const conn = createDatabase(parseDatabaseConfig({ DATABASE_URL: `${base}/${dbName}` }));
  const out = { profile: entry.profile, dbName, errors: [] };

  try {
    const identity = await admin`
      select current_user, inet_server_port() as port,
             pg_get_userbyid((select oid from pg_roles where rolname = current_user)) as role_name
    `;
    const roleFlags = await admin`
      select rolname, rolsuper, rolbypassrls, rolcanlogin, rolinherit
      from pg_roles
      where rolname in ('p10_cluster_admin','education_platform_runtime','education_platform_authenticated','education_platform_restricted')
      order by rolname
    `;
    out.clusterIdentity = identity[0] ? { ...identity[0], port: Number(identity[0].port) } : null;
    out.roleFlags = roleFlags;

    out.adminCounts = {
      own: Number((await admin`select count(*)::int as c from grade_entries where institution_id = ${s.inst}`)[0].c),
      other: Number((await admin`select count(*)::int as c from grade_entries where institution_id = ${otherInst}`)[0].c),
    };

    out.restricted = await withRestrictedRequestContext(conn.db, {
      claims: { role: "authenticated", sub: authId },
      tenant: { institutionId: s.inst, membershipId: s.member },
    }, async (tx) => {
      const ctx = await tx.execute(dsql`
        select
          current_user as current_user,
          session_user as session_user,
          current_setting('role', true) as role_setting,
          current_setting('row_security', true) as row_security,
          current_setting('app_security.institution_id', true) as institution_id,
          current_setting('app_security.membership_id', true) as membership_id,
          current_setting('app_security.tenant_source', true) as tenant_source,
          current_setting('request.jwt.claims', true) as request_jwt_claims
      `);
      const own = await tx.execute(dsql`select count(*)::int as c from grade_entries where institution_id = ${s.inst}`);
      const other = await tx.execute(dsql`select count(*)::int as c from grade_entries where institution_id = ${otherInst}`);
      const contentOwn = await tx.execute(dsql`select count(*)::int as c from content_items where institution_id = ${s.inst}`);
      const contentOther = await tx.execute(dsql`select count(*)::int as c from content_items where institution_id = ${otherInst}`);
      return {
        context: ctx[0],
        gradeEntries: { own: own[0]?.c, otherTenant: other[0]?.c },
        contentItems: { own: contentOwn[0]?.c, otherTenant: contentOther[0]?.c },
      };
    });
    out.rlsEnforced = out.restricted.context?.current_user === "education_platform_authenticated"
      && out.restricted.context?.row_security === "on"
      && out.restricted.context?.institution_id === s.inst
      && out.restricted.context?.membership_id === s.member
      && out.restricted.context?.tenant_source === "validated"
      && Number(out.restricted.gradeEntries.otherTenant) === 0
      && Number(out.restricted.contentItems.otherTenant) === 0;
  } catch (e) {
    out.errors.push(`${e.message} (${e.code || ""})`);
  } finally {
    await admin.end();
    await closeDatabase(conn.client);
  }
  return out;
}

const results = [];
for (const entry of seedSummary.filter((x) => x.samples && x.samples.length)) {
  const r = await verify(entry);
  results.push(r);
  console.log(`DONE ${r.profile}: rlsEnforced=${r.rlsEnforced} errors=${JSON.stringify(r.errors)}`);
}
fs.writeFileSync(path.join(docsDir, "prompt-29-context-verification.json"), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
console.log("WROTE prompt-29-context-verification.json");

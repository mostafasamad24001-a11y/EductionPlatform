import postgres from "postgres";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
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
const REPEATS = 5;

function flatten(node, out = []) { out.push(node); for (const c of node.Plans || []) flatten(c, out); return out; }
function summarizePlan(root, planningMs, executionMs) {
  const nodes = flatten(root);
  const nodeTypes = {};
  let sharedHit = 0, sharedRead = 0, sharedDirtied = 0, tempRead = 0, tempWritten = 0;
  for (const n of nodes) {
    nodeTypes[n["Node Type"]] = (nodeTypes[n["Node Type"]] || 0) + 1;
    sharedHit += n["Shared Hit Blocks"] || 0;
    sharedRead += n["Shared Read Blocks"] || 0;
    sharedDirtied += n["Shared Dirtied Blocks"] || 0;
    tempRead += n["Temp Read Blocks"] || 0;
    tempWritten += n["Temp Written Blocks"] || 0;
  }
  const rootNode = nodes[0];
  const sorts = nodes.filter((n) => n["Node Type"] === "Sort").map((n) => ({
    sortKey: n["Sort Key"], sortMethod: n["Sort Method"], sortSpaceUsed: n["Sort Space Used"],
    actualRows: n["Actual Rows"], planRows: n["Plan Rows"],
  }));
  return {
    planningMs, executionMs, nodeTypes,
    sharedHit, sharedRead, sharedDirtied, tempRead, tempWritten,
    rootActualRows: rootNode["Actual Rows"], rootPlanRows: rootNode["Plan Rows"],
    rootActualLoops: rootNode["Actual Loops"],
    rootStartupCost: rootNode["Startup Cost"], rootTotalCost: rootNode["Total Cost"],
    sorts,
    estimateDiscrepancy: rootNode["Plan Rows"] > 0 ? Number((rootNode["Actual Rows"] / rootNode["Plan Rows"]).toFixed(3)) : null,
  };
}
function extractExplain(rows) {
  const raw = rows[0]?.["QUERY PLAN"];
  const e = Array.isArray(raw) ? raw[0] : raw;
  return summarizePlan(e.Plan, e["Planning Time"], e["Execution Time"]);
}
function stats(values) {
  const v = values.filter((x) => typeof x === "number");
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return { n: s.length, min: s[0], max: s[s.length - 1], median: s[Math.floor(s.length / 2)], mean: Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(4)) };
}
function literalize(text, s) {
  return text.replace(/\{\{1\}\}/g, `'${s.inst}'`).replace(/\{\{2\}\}/g, `'${s.member}'`).replace(/\{\{3\}\}/g, `'${s.offering}'`).replace(/\{\{4\}\}/g, `'${s.gradeEntry}'`);
}

// Representative, source-backed query templates ({{n}} = literal placeholders).
function queryTemplates() {
  return [
    { id: "RLS-Q1_content_list", sql: `SELECT ci.id, ci.institution_id, ci.subject_offering_id, ci.title, ci.description, ci.content_type, ci.external_url, ci.status, im.id AS membership_id, im.status AS membership_status FROM content_items ci JOIN subject_offerings so ON so.id = ci.subject_offering_id AND so.institution_id = ci.institution_id JOIN institution_memberships im ON im.id = {{2}} AND im.institution_id = {{1}} WHERE ci.institution_id = {{1}} AND ci.subject_offering_id = {{3}} AND ci.status = 'published' ORDER BY ci.updated_at DESC, ci.created_at DESC, ci.id DESC LIMIT 20 OFFSET 0` },
    { id: "RLS-Q2_notifications_inbox", sql: `SELECT n.id, n.event_type, n.title, n.body, n.target_path, n.created_at, nr.read_at FROM notification_recipients nr JOIN notifications n ON n.id = nr.notification_id AND n.institution_id = nr.institution_id WHERE nr.institution_id = {{1}} AND nr.membership_id = {{2}} ORDER BY n.created_at DESC, nr.id DESC LIMIT 20 OFFSET 0` },
    { id: "RLS-Q3_support_cases", sql: `SELECT sc.id, sc.case_number, sc.subject, sc.status, sc.created_at FROM support_cases sc WHERE sc.institution_id = {{1}} ORDER BY sc.created_at DESC, sc.id DESC LIMIT 20 OFFSET 0` },
    { id: "RLS-Q4_gradebook_entries", sql: `SELECT ge.* FROM grade_entries ge WHERE ge.institution_id = {{1}} AND ge.subject_offering_id = {{3}} ORDER BY ge.grade_item_id ASC, ge.id ASC` },
    { id: "RLS-Q5_grade_history", sql: `SELECT id, grade_item_id, offering_enrollment_id, action, change_origin, points_before, points_after, occurred_at FROM grade_entry_history WHERE institution_id = {{1}} AND subject_offering_id = {{3}} AND grade_entry_id = {{4}} ORDER BY occurred_at DESC, id DESC LIMIT 50` },
    { id: "RLS-Q6_attendance_report", sql: `WITH eligible_enrollments AS (SELECT oe.id AS offering_enrollment_id, au.display_name FROM offering_enrollments oe JOIN academic_enrollments ae ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id JOIN institution_memberships im ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id JOIN application_users au ON au.id = im.user_id WHERE oe.institution_id = {{1}} AND oe.subject_offering_id = {{3}} AND oe.status = 'active' AND ae.status = 'active' AND im.status = 'active'), session_window AS (SELECT ss.id AS session_id FROM scheduled_sessions ss WHERE ss.institution_id = {{1}} AND ss.subject_offering_id = {{3}} AND ss.status = 'scheduled' AND ss.date >= '2026-01-01'::date AND ss.date <= '2026-12-31'::date) SELECT ee.offering_enrollment_id AS row_id, ee.display_name AS student_name, COUNT(ar.id) FILTER (WHERE ar.status = 'present')::int AS present_count, COUNT(ar.id) FILTER (WHERE ar.status = 'absent')::int AS absent_count FROM eligible_enrollments ee LEFT JOIN session_window sw ON true LEFT JOIN attendance_records ar ON ar.institution_id = {{1}} AND ar.subject_offering_id = {{3}} AND ar.offering_enrollment_id = ee.offering_enrollment_id AND ar.scheduled_session_id = sw.session_id GROUP BY ee.offering_enrollment_id, ee.display_name ORDER BY ee.display_name ASC NULLS LAST, ee.offering_enrollment_id ASC LIMIT 50 OFFSET 0` },
    { id: "RLS-Q7_enrollment_roster", sql: `SELECT oe.id, im.id AS membership_id, au.display_name, au.email FROM offering_enrollments oe JOIN institution_memberships im ON im.id = oe.institution_membership_id AND im.institution_id = oe.institution_id LEFT JOIN application_users au ON au.id = im.user_id WHERE oe.institution_id = {{1}} AND oe.subject_offering_id = {{3}} ORDER BY au.display_name ASC NULLS LAST, oe.id ASC LIMIT 50` },
    { id: "RLS-Q8_assessment_attempts", sql: `SELECT a.id, a.title, count(at.id)::int AS attempts FROM assessments a LEFT JOIN assessment_attempts at ON at.institution_id = a.institution_id AND at.assessment_id = a.id WHERE a.institution_id = {{1}} AND a.subject_offering_id = {{3}} GROUP BY a.id, a.title ORDER BY a.created_at DESC, a.id DESC LIMIT 20` },
  ];
}

async function prepareSample(sql, s) {
  const authId = randomUUID();
  await sql`insert into auth.users(id) values (${authId}) on conflict do nothing`;
  await sql`update application_users set auth_user_id = ${authId} where id = ${s.userId}`;
  const ge = await sql`select id from grade_entries where institution_id=${s.inst} and subject_offering_id=${s.offering} limit 1`;
  return { ...s, authId, gradeEntry: ge[0]?.id ?? randomUUID() };
}

async function measureProfile(entry) {
  const dbName = `p29_${entry.profile}`;
  const admin = postgres(`${base}/${dbName}`, { max: 1 });
  const sample = await prepareSample(admin, entry.samples[0]);
  const conn = createDatabase(parseDatabaseConfig({ DATABASE_URL: `${base}/${dbName}` }));
  const db = conn.db;
  const result = { profile: entry.profile, dbName, sample: { inst: sample.inst, member: sample.member, offering: sample.offering }, queries: [], worker: null, errors: [] };

  try {
    for (const q of queryTemplates()) {
      const lit = literalize(q.sql, sample);
      const baseline = [];
      for (let i = 0; i < REPEATS; i++) {
        const rows = await admin.unsafe(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${lit}`);
        baseline.push(extractExplain(rows));
      }
      const restricted = [];
      let authInfo = null, rowCounts = null;
      for (let i = 0; i < REPEATS; i++) {
        const out = await withRestrictedRequestContext(db, {
          claims: { role: "authenticated", sub: sample.authId },
          tenant: { institutionId: sample.inst, membershipId: sample.member },
        }, async (tx) => {
          const roleRows = await tx.execute(dsql`select current_user as role, session_user as session`);
          authInfo = { currentUser: roleRows[0]?.role, sessionUser: roleRows[0]?.session };
          const explainRows = await tx.execute(dsql.raw(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${lit}`));
          return extractExplain(explainRows);
        });
        restricted.push(out);
      }
      rowCounts = await withRestrictedRequestContext(db, {
        claims: { role: "authenticated", sub: sample.authId },
        tenant: { institutionId: sample.inst, membershipId: sample.member },
      }, async (tx) => {
        const r = await tx.execute(dsql.raw(`SELECT count(*)::int AS c FROM (${lit}) t`));
        return r[0]?.c ?? null;
      });
      result.queries.push({
        id: q.id,
        baseline: { executionMs: stats(baseline.map((x) => x.executionMs)), planningMs: stats(baseline.map((x) => x.planningMs)), buffers: stats(baseline.map((x) => x.sharedHit + x.sharedRead)), nodeTypes: baseline[0].nodeTypes, sorts: baseline[0].sorts, estimateDiscrepancy: stats(baseline.map((x) => x.estimateDiscrepancy)) },
        restricted: { executionMs: stats(restricted.map((x) => x.executionMs)), planningMs: stats(restricted.map((x) => x.planningMs)), buffers: stats(restricted.map((x) => x.sharedHit + x.sharedRead)), nodeTypes: restricted[0].nodeTypes, sorts: restricted[0].sorts, estimateDiscrepancy: stats(restricted.map((x) => x.estimateDiscrepancy)) },
        authInfo, rowCounts,
        rlsExecutionOverheadMs: stats(restricted.map((x, i) => x.executionMs - baseline[i].executionMs)),
      });
    }

    // Worker claims/leases/retries/idempotency under restricted worker role (rollback only)
    result.worker = await conn.client.transaction(async (tx) => {
      const exec = async (text, params) => (await tx.unsafe(text, params))[0];
      await exec(`SET LOCAL ROLE education_platform_restricted`);
      const nowIso = new Date().toISOString();
      const leaseIso = new Date(Date.now() + 30000).toISOString();
      const staleIso = new Date(Date.now() - 120000).toISOString();
      const token = randomUUID();
      const claimRetries = await exec(`select coalesce(array_length(ids,1),0) as n from app_security.due_work_claim_retries($1::timestamptz,$2::timestamptz,$3::uuid,$4::integer) as ids`, [nowIso, leaseIso, token, 10]);
      const claimReminders = await exec(`select coalesce(array_length(ids,1),0) as n from app_security.due_work_claim_reminders($1::timestamptz,$2::timestamptz,$3::uuid,$4::integer) as ids`, [nowIso, leaseIso, token, 10]);
      const claimStale = await exec(`select coalesce(array_length(ids,1),0) as n from app_security.due_work_claim_stale_intents($1::timestamptz,$2::timestamptz,$3::uuid,$4::timestamptz,$5::integer) as ids`, [nowIso, leaseIso, token, staleIso, 10]);
      const notifId = sample.notif;
      const ensure1 = await exec(`select id from app_security.due_work_ensure_intent($1::uuid,$2::text,$3::uuid) as id`, [notifId, 'email', randomUUID()]);
      const ensure2 = await exec(`select id from app_security.due_work_ensure_intent($1::uuid,$2::text,$3::uuid) as id`, [notifId, 'email', randomUUID()]);
      const claimPlanRows = await exec(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) select * from app_security.due_work_claim_retries($1::timestamptz,$2::timestamptz,$3::uuid,$4::integer)`, [nowIso, leaseIso, token, 10]);
      return { claimRetries: claimRetries?.n, claimReminders: claimReminders?.n, claimStale: claimStale?.n, idempotentSameId: ensure1?.id === ensure2?.id, claimPlan: claimPlanRows };
    }).catch((e) => ({ error: `${e.message} (${e.code || ""})` }));
  } catch (e) {
    result.errors.push(`${e.message} (${e.code || ""})`);
  } finally {
    await admin.end();
    await closeDatabase(conn.client);
  }
  return result;
}

const results = [];
for (const entry of seedSummary.filter((x) => x.samples && x.samples.length)) {
  const r = await measureProfile(entry);
  results.push(r);
  console.log(`DONE ${r.profile}: queries=${r.queries.length} errors=${JSON.stringify(r.errors)} worker=${JSON.stringify(r.worker)}`.slice(0, 600));
}
fs.writeFileSync(path.join(docsDir, "prompt-29-rls-measurements.json"), JSON.stringify({ generatedAt: new Date().toISOString(), repeats: REPEATS, results }, null, 2));
console.log("WROTE prompt-29-rls-measurements.json");

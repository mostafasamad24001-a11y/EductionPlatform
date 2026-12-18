import postgres from "postgres";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";

const base = "postgresql://p10_cluster_admin@127.0.0.1:55449";
const docsDir = path.resolve(process.cwd(), "../../docs/database-completion/stage-07");
const seedSummary = JSON.parse(fs.readFileSync(path.join(docsDir, "prompt-29-profile-seed-summary.json"), "utf8"));
const EXPLAIN = "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ";
const ROLLBACK = Object.assign(new Error("P29_ROLLBACK"), { p29Rollback: true });

function summarize(rowsOrPlan) {
  // Accept either a full EXPLAIN result set (RowList) or the parsed plan array.
  const maybe = (Array.isArray(rowsOrPlan) && rowsOrPlan[0] && "QUERY PLAN" in rowsOrPlan[0])
    ? rowsOrPlan[0]["QUERY PLAN"] : rowsOrPlan;
  const e = (Array.isArray(maybe) ? maybe[0] : maybe);
  const plan = e.Plan;
  const nodes = [];
  const walk = (n) => { nodes.push(n); (n.Plans || []).forEach(walk); };
  walk(plan);
  return {
    planningMs: e["Planning Time"], executionMs: e["Execution Time"],
    nodeTypes: nodes.reduce((a, n) => { a[n["Node Type"]] = (a[n["Node Type"]] || 0) + 1; return a; }, {}),
    buffers: nodes.reduce((a, n) => a + (n["Shared Hit Blocks"] || 0) + (n["Shared Read Blocks"] || 0), 0),
    rootActualRows: plan["Actual Rows"], rootPlanRows: plan["Plan Rows"],
  };
}
function stats(v) {
  v = v.filter((x) => typeof x === "number");
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return { n: s.length, min: s[0], max: s[s.length - 1], median: s[Math.floor(s.length / 2)], mean: Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(4)) };
}

async function measure(dbName, sample) {
  const sql = postgres(`${base}/${dbName}`, { max: 1 });
  const out = { dbName, worker: null, writes: [], errors: [] };
  try {
    // ---- Worker claims/leases/retries/idempotency (explicit ROLLBACK) ----
    let workerOut;
    await sql.begin(async (tx) => {
      await tx`SET LOCAL SESSION AUTHORIZATION education_platform_runtime`;
      await tx`SET LOCAL ROLE education_platform_restricted`;
      const ident = await tx`select session_user, current_user, current_setting('role', true) as role_setting`;
      const nowIso = new Date().toISOString();
      const leaseIso = new Date(Date.now() + 30000).toISOString();
      const staleIso = new Date(Date.now() - 120000).toISOString();
      const token = randomUUID();
      const repeat = [];
      for (let i = 0; i < 5; i++) {
        const p = await tx.unsafe(EXPLAIN + `select * from app_security.due_work_claim_retries($1::timestamptz,$2::timestamptz,$3::uuid,$4::integer)`, [nowIso, leaseIso, randomUUID(), 10]);
        repeat.push(summarize(p));
      }
      const cr = await tx.unsafe(`select count(*)::int as n from app_security.due_work_claim_retries($1::timestamptz,$2::timestamptz,$3::uuid,$4::integer)`, [nowIso, leaseIso, token, 10]);
      const cm = await tx.unsafe(`select count(*)::int as n from app_security.due_work_claim_reminders($1::timestamptz,$2::timestamptz,$3::uuid,$4::integer)`, [nowIso, leaseIso, token, 10]);
      const cs = await tx.unsafe(`select count(*)::int as n from app_security.due_work_claim_stale_intents($1::timestamptz,$2::timestamptz,$3::uuid,$4::timestamptz,$5::integer)`, [nowIso, leaseIso, token, staleIso, 10]);
      const e1 = await tx.unsafe(`select id from app_security.due_work_ensure_intent($1::uuid,$2::text,$3::uuid) as id`, [sample.notif, 'email', randomUUID()]);
      const e2 = await tx.unsafe(`select id from app_security.due_work_ensure_intent($1::uuid,$2::text,$3::uuid) as id`, [sample.notif, 'email', randomUUID()]);
      workerOut = {
        identity: ident[0],
        claimRetries: cr[0]?.n, claimReminders: cm[0]?.n, claimStale: cs[0]?.n,
        idempotentSameIntentId: e1[0]?.id === e2[0]?.id,
        claimRetriesExec: stats(repeat.map((x) => x.executionMs)),
        claimRetriesPlan: stats(repeat.map((x) => x.planningMs)),
        claimRetriesBuffers: stats(repeat.map((x) => x.buffers)),
        claimRetriesNodeTypes: repeat[0]?.nodeTypes,
        claimRetriesPlanSamples: repeat,
      };
      throw ROLLBACK;
    }).catch((e) => { if (!e.p29Rollback) throw e; });
    out.worker = workerOut;
  } catch (e) { out.errors.push(`worker: ${e.message} (${e.code || ""})`); }

  // ---- Write-query measurements with explicit ROLLBACK ----
  const writeSpecs = [
    { id: "W1_grade_history_append", text: (s) => `insert into grade_entry_history(id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,action,change_origin,points_before,points_after,actor_membership_id) values ('${randomUUID()}'::uuid,'${s.inst}'::uuid,'${s.offering}'::uuid,'${s.gradeItem}'::uuid,(select offering_enrollment_id from grade_entries where id='${s.gradeEntry}'::uuid),'${s.gradeEntry}'::uuid,'updated','manual',80,90,'${s.member}'::uuid)` },
    { id: "W2_attendance_record_insert", text: (s) => `insert into attendance_records(id,institution_id,subject_offering_id,scheduled_session_id,offering_enrollment_id,status,recorded_by_membership_id) values ('${randomUUID()}'::uuid,'${s.inst}'::uuid,'${s.offering}'::uuid,(select id from scheduled_sessions where institution_id='${s.inst}'::uuid and subject_offering_id='${s.offering}'::uuid order by date desc limit 1),(select id from offering_enrollments where institution_id='${s.inst}'::uuid and subject_offering_id='${s.offering}'::uuid order by id desc limit 1),'present','${s.member}'::uuid) on conflict (institution_id, scheduled_session_id, offering_enrollment_id) do nothing` },
    { id: "W3_delivery_intent_lease_update", text: () => `update notification_delivery_intents set lease_token='${randomUUID()}'::uuid, lease_until=now()+interval '30 seconds', status='failed_retryable' where id=(select id from notification_delivery_intents where status='ready' limit 1) returning id` },
  ];
  for (const spec of writeSpecs) {
    try {
      const samples = [];
      for (let i = 0; i < 5; i++) {
        let parsed;
        await sql.begin(async (tx) => {
          const p = await tx.unsafe(EXPLAIN + spec.text(sample));
          parsed = summarize(p);
          throw ROLLBACK;
        }).catch((e) => { if (!e.p29Rollback) throw e; });
        samples.push(parsed);
      }
      out.writes.push({ id: spec.id, executionMs: stats(samples.map((x) => x.executionMs)), planningMs: stats(samples.map((x) => x.planningMs)), buffers: stats(samples.map((x) => x.buffers)), nodeTypes: samples[0]?.nodeTypes, samples });
    } catch (e) { out.errors.push(`${spec.id}: ${e.message} (${e.code || ""})`); }
  }
  await sql.end();
  return out;
}

const results = [];
for (const entry of seedSummary.filter((x) => x.samples && x.samples.length)) {
  const dbName = `p29_${entry.profile}`;
  const s = entry.samples[0];
  const admin = postgres(`${base}/${dbName}`, { max: 1 });
  const ge = await admin`select id, grade_item_id from grade_entries where institution_id=${s.inst} and subject_offering_id=${s.offering} limit 1`;
  await admin.end();
  const sample = { ...s, gradeEntry: ge[0]?.id, gradeItem: ge[0]?.grade_item_id, notif: s.notif };
  const r = await measure(dbName, sample);
  results.push(r);
  console.log(`DONE ${r.profile}: worker=${JSON.stringify({ id: r.worker?.identity, retries: r.worker?.claimRetries, reminders: r.worker?.claimReminders, stale: r.worker?.claimStale, idem: r.worker?.idempotentSameIntentId, execMed: r.worker?.claimRetriesExec?.median })} writes=${r.writes.length} errors=${JSON.stringify(r.errors)}`.slice(0, 800));
}
fs.writeFileSync(path.join(docsDir, "prompt-29-worker-measurements.json"), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
console.log("WROTE prompt-29-worker-measurements.json");

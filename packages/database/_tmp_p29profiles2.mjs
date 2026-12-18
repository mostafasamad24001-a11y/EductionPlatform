import postgres from "postgres";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { spawnSync } from "child_process";

const base = "postgresql://p10_cluster_admin@127.0.0.1:55449";
const docsDir = path.resolve(process.cwd(), "../../docs/database-completion/stage-07");
fs.mkdirSync(docsDir, { recursive: true });

async function recreate(dbName) {
  const admin = postgres(`${base}/postgres`, { max: 1 });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.unsafe(`CREATE DATABASE ${dbName}`);
  } finally { await admin.end(); }
  // Migration 0002 references auth.users(id); create the stub BEFORE migrating.
  const fresh = postgres(`${base}/${dbName}`, { max: 1 });
  try {
    await fresh.unsafe(`CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());`);
  } finally { await fresh.end(); }
}

function run(cmd, args, extraEnv) {
  const env = {
    ...process.env,
    DATABASE_URL: extraEnv.DB_URL,
    DATABASE_MIGRATION_URL: extraEnv.DB_URL,
    TEST_DATABASE_URL: `${base}/education_platform_test_unused`,
    DB_TEST_CONFIRMATION: "development",
    NODE_ENV: "test",
  };
  const r = spawnSync(cmd, args, { cwd: process.cwd(), env, encoding: "utf8", shell: cmd === "pnpm.cmd" });
  return { status: r.status, out: ((r.stdout || "") + (r.stderr || "") + (r.error ? String(r.error) : "")).slice(-3000) };
}

function migrate(dbName) {
  // cwd is packages/database -> migrate.mjs lives here
  return run(process.execPath, ["migrate.mjs"], { DB_URL: `${base}/${dbName}` });
}

function prepareRls(dbName) {
  return run("pnpm.cmd", ["--filter", "@education-template/database", "run", "local:db:prepare-rls-role", "--", "--database=DATABASE_URL"], { DB_URL: `${base}/${dbName}` });
}

async function seed(dbName, p) {
  const sql = postgres(`${base}/${dbName}`, { max: 1 });
  const out = { insts: [], samples: [], errors: [] };
  const step = async (label, fn) => { try { await fn(); } catch (e) { out.errors.push(`${label}: ${e.message} (${e.code || ""})`); throw e; } };
  try {
    await sql.unsafe(`CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());`);
    for (let i = 0; i < p.institutions; i++) {
      const inst = randomUUID(); out.insts.push(inst);
      await step("institution", () => sql`insert into institutions(id,name,slug,timezone,status,created_at,updated_at) values (${inst}, ${`Inst ${p.name} ${i}`}, ${`p29-${p.name}-${i}-${inst.slice(0,6)}`}, 'Asia/Baghdad','active', now(), now())`);
      const memberships = [];
      for (let u = 0; u < p.membersPerInst; u++) {
        const uid = randomUUID(); const mid = randomUUID(); memberships.push({ uid, mid });
        await step("user", () => sql`insert into application_users(id,email,status,display_name,created_at,updated_at) values (${uid}, ${`p29-${p.name}-${i}-${u}-${uid.slice(0,6)}@example.test`}, 'active', ${'User '+u}, now(), now())`);
        await step("membership", () => sql`insert into institution_memberships(id,institution_id,user_id,status,created_at,updated_at) values (${mid}, ${inst}, ${uid}, 'active', now(), now())`);
      }
      const ay = randomUUID(), term = randomUUID(), cohort = randomUUID(), subj = randomUUID(), offer = randomUUID();
      const owner = memberships[0].mid;
      await step("academic_year", () => sql`insert into academic_years(id,institution_id,name,start_date,end_date,created_at,updated_at) values (${ay},${inst},${'AY-'+i},'2026-01-01','2026-12-31',now(),now())`);
      await step("academic_term", () => sql`insert into academic_terms(id,institution_id,academic_year_id,name,sequence,start_date,end_date,created_at,updated_at) values (${term},${inst},${ay},${'T1'},1,'2026-01-01','2026-06-30',now(),now())`);
      await step("academic_cohort", () => sql`insert into academic_cohorts(id,institution_id,academic_year_id,name,created_at,updated_at) values (${cohort},${inst},${ay},${'C1-'+i},now(),now())`);
      await step("subject", () => sql`insert into subjects(id,institution_id,name,created_at,updated_at) values (${subj},${inst},${'Subject-'+i},now(),now())`);
      await step("subject_offering", () => sql`insert into subject_offerings(id,institution_id,subject_id,academic_term_id,academic_cohort_id,created_at,updated_at) values (${offer},${inst},${subj},${term},${cohort},now(),now())`);

      const oes = [];
      for (let e = 0; e < Math.min(memberships.length, p.enrollmentsPerInst); e++) {
        const ae = randomUUID(), oe = randomUUID(), m = memberships[e];
        await step("academic_enrollment", () => sql`insert into academic_enrollments(id,institution_id,institution_membership_id,academic_cohort_id,status,created_at,updated_at) values (${ae},${inst},${m.mid},${cohort},'active',now(),now())`);
        await step("offering_enrollment", () => sql`insert into offering_enrollments(id,institution_id,academic_enrollment_id,institution_membership_id,subject_offering_id,status,created_at,updated_at) values (${oe},${inst},${ae},${m.mid},${offer},'active',now(),now())`);
        oes.push({ oe, mid: m.mid, uid: m.uid });
      }

      for (let c = 0; c < p.contentPerInst; c++) {
        const ci = randomUUID(); const key = `inst/${inst}/content/${offer}/${ci}/file.pdf`;
        await step("content_item", () => sql`insert into content_items(id,institution_id,subject_offering_id,title,content_type,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at) values (${ci},${inst},${offer},${'Lesson '+c},'file','published',${owner},${owner},now() - (${c}::text || ' hours')::interval,now())`);
        await step("content_attachment", () => sql`insert into content_attachments(id,institution_id,subject_offering_id,content_item_id,object_key,original_filename,mime_type,byte_size,content_sha256,storage_state,created_at,updated_at) values (${randomUUID()},${inst},${offer},${ci},${key},${'file'+c+'.pdf'},'application/pdf',12345,${'b'.repeat(64)},'ready',now(),now())`);
      }

      const notifIds = [];
      for (let n = 0; n < p.notifPerInst; n++) {
        const nid = randomUUID(); notifIds.push(nid);
        await step("notification", () => sql`insert into notifications(id,institution_id,event_type,title,body,target_path,source_entity_type,source_entity_id,created_at) values (${nid},${inst},'content.published',${'N'+n},'Body','/x','content_item',${randomUUID()},now() - (${n}::text || ' minutes')::interval)`);
        for (let r = 0; r < Math.min(10, memberships.length); r++) {
          await step("notification_recipient", () => sql`insert into notification_recipients(id,notification_id,institution_id,membership_id,created_at) values (${randomUUID()},${nid},${inst},${memberships[r].mid},now())`);
        }
      }

      for (let s = 0; s < p.casesPerInst; s++) {
        const caseId = randomUUID(), creator = memberships[s % memberships.length];
        await step("support_case", () => sql`insert into support_cases(id,institution_id,requester_membership_id,case_number,subject,status,created_at,updated_at,last_activity_at) values (${caseId},${inst},${creator.mid},${(p.caseBase||1000)+s+i*1000},${'Case '+s},'open',now() - (${s}::text || ' days')::interval,now(),now())`);
        for (let m = 0; m < 3; m++) {
          await step("support_case_message", () => sql`insert into support_case_messages(id,institution_id,case_id,author_membership_id,visibility,body,created_at) values (${randomUUID()},${inst},${caseId},${creator.mid},'public',${'msg '+m},now() - (${m}::text || ' hours')::interval)`);
        }
      }

      const stId = randomUUID(), roomId = randomUUID();
      await step("session_type", () => sql`insert into session_types(id,institution_id,name,created_at,updated_at) values (${stId},${inst},'Lecture',now(),now())`);
      await step("room", () => sql`insert into rooms(id,institution_id,name,created_at,updated_at) values (${roomId},${inst},${'Room-'+i},now(),now())`);
      for (let d = 0; d < p.sessionsPerInst; d++) {
        const ss = randomUUID();
        const sessionDate = new Date(Date.UTC(2026, 2, 1 + d)).toISOString().slice(0, 10);
        await step("scheduled_session", () => sql`insert into scheduled_sessions(id,institution_id,subject_offering_id,session_type_id,room_id,date,start_time,end_time,status,created_at,updated_at) values (${ss},${inst},${offer},${stId},${roomId},${sessionDate},'09:00','10:00','scheduled',now(),now())`);
        for (const oe of oes.slice(0, Math.min(oes.length, p.attendanceStudentsPerSession))) {
          await step("attendance_record", () => sql`insert into attendance_records(id,institution_id,subject_offering_id,scheduled_session_id,offering_enrollment_id,status,recorded_by_membership_id,created_at,updated_at) values (${randomUUID()},${inst},${offer},${ss},${oe.oe},${d%5===0?'absent':'present'},${owner},now(),now())`);
        }
      }

      const assId = randomUUID();
      await step("assignment", () => sql`insert into assignments(id,institution_id,subject_offering_id,title,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at) values (${assId},${inst},${offer},'HW1','published',${owner},${owner},now(),now())`);
      for (const oe of oes.slice(0, Math.min(oes.length, 10))) {
        await step("assignment_submission", () => sql`insert into assignment_submissions(id,institution_id,subject_offering_id,assignment_id,offering_enrollment_id,text_content,submitted_at,created_at,updated_at) values (${randomUUID()},${inst},${offer},${assId},${oe.oe},'answer',now(),now(),now())`);
      }

      const assessmentId = randomUUID();
      await step("assessment", () => sql`insert into assessments(id,institution_id,subject_offering_id,title,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at) values (${assessmentId},${inst},${offer},'Midterm','published',${owner},${owner},now(),now())`);
      for (const oe of oes.slice(0, Math.min(oes.length, 10))) {
        await step("assessment_attempt", () => sql`insert into assessment_attempts(id,institution_id,subject_offering_id,assessment_id,offering_enrollment_id,attempt_number,status,started_at,submitted_at,question_order,score,max_score,created_at,updated_at) values (${randomUUID()},${inst},${offer},${assessmentId},${oe.oe},1,'submitted',now(),now(),'[]'::jsonb,80,100,now(),now())`);
      }

      const gradeItemId = randomUUID();
      await step("grade_item", () => sql`insert into grade_items(id,institution_id,subject_offering_id,name,source_type,max_points,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at) values (${gradeItemId},${inst},${offer},'Midterm Grade','manual',100,'released',${owner},${owner},now(),now())`);
      for (const oe of oes.slice(0, Math.min(oes.length, 10))) {
        const ge = randomUUID(); const pts = 75 + (oes.indexOf(oe) % 20);
        await step("grade_entry", () => sql`insert into grade_entries(id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,points,created_by_membership_id,updated_by_membership_id,created_at,updated_at) values (${ge},${inst},${offer},${gradeItemId},${oe.oe},${pts},${owner},${owner},now(),now())`);
        await step("grade_entry_history", () => sql`insert into grade_entry_history(id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,action,change_origin,points_before,points_after,actor_membership_id,occurred_at) values (${randomUUID()},${inst},${offer},${gradeItemId},${oe.oe},${ge},'created','manual',null,${pts},${owner},now())`);
      }

      // worker: delivery intents + attempts (durable_jobs does not exist in this schema)
      for (let j = 0; j < p.jobsPerInst; j++) {
        const intentId = randomUUID(); const notifId = notifIds[j % notifIds.length];
        const failedRetry = j % 4 === 0;
        await step("delivery_intent", () => sql`insert into notification_delivery_intents(id,notification_id,channel,status,next_attempt_at,created_at,updated_at) values (${intentId},${notifId},'email',${failedRetry?'failed_retryable':'ready'},${failedRetry?new Date(Date.now()-60000).toISOString():null},now(),now())`);
        await step("delivery_attempt", () => sql`insert into notification_delivery_attempts(id,intent_id,attempt_number,provider,status,started_at,retryable) values (${randomUUID()},${intentId},1,'email',${failedRetry?'failed':'succeeded'},now(),${failedRetry})`);
      }
      // reminder schedules (for lease/idempotency claim measurements)
      for (let r = 0; r < p.jobsPerInst; r++) {
        const due = r % 3 === 0;
        await step("reminder_schedule", () => sql`insert into notification_reminder_schedules(id,institution_id,reminder_type,source_kind,source_id,source_fingerprint,scheduled_for,state,dedupe_key,created_at,updated_at) values (${randomUUID()},${inst},'assignment_due','assignment',${randomUUID()},${`p29-${p.name}-${i}-${r}`},${new Date(Date.now()+(due?-60000:600000)).toISOString()},'scheduled',${`p29-rem-${p.name}-${i}-${r}`},now(),now())`);
      }

      if (i === 0) out.samples.push({ inst, member: owner, userId: memberships[0].uid, offering: offer, cohort, gradeItem: gradeItemId, assessment: assessmentId, assignment: assId, notif: notifIds[0] });
    }
    await sql`ANALYZE`;
    const counts = await sql.unsafe(`select 'institutions' t,count(*)::int c from institutions union all select 'memberships',count(*)::int from institution_memberships union all select 'content_items',count(*)::int from content_items union all select 'notification_recipients',count(*)::int from notification_recipients union all select 'support_cases',count(*)::int from support_cases union all select 'attendance_records',count(*)::int from attendance_records union all select 'assignment_submissions',count(*)::int from assignment_submissions union all select 'assessment_attempts',count(*)::int from assessment_attempts union all select 'grade_entries',count(*)::int from grade_entries union all select 'grade_entry_history',count(*)::int from grade_entry_history union all select 'delivery_intents',count(*)::int from notification_delivery_intents union all select 'reminder_schedules',count(*)::int from notification_reminder_schedules`);
    out.counts = Object.fromEntries(counts.map((r) => [r.t, r.c]));
    return out;
  } finally { await sql.end(); }
}

const profiles = [
  { name: "medium", institutions: 3, membersPerInst: 30, contentPerInst: 60, notifPerInst: 60, casesPerInst: 30, enrollmentsPerInst: 20, sessionsPerInst: 20, attendanceStudentsPerSession: 15, jobsPerInst: 30, caseBase: 2000 },
  { name: "large", institutions: 5, membersPerInst: 50, contentPerInst: 120, notifPerInst: 100, casesPerInst: 60, enrollmentsPerInst: 30, sessionsPerInst: 30, attendanceStudentsPerSession: 20, jobsPerInst: 60, caseBase: 5000 },
];
const summary = [];
for (const p of profiles) {
  const dbName = `p29_${p.name}`;
  await recreate(dbName);
  const mig = migrate(dbName);
  if (mig.status !== 0) { summary.push({ profile: p.name, stage: "migrate", ...mig }); continue; }
  let seeded;
  try { seeded = await seed(dbName, p); } catch (e) { summary.push({ profile: p.name, stage: "seed", error: e.message }); continue; }
  const rls = prepareRls(dbName);
  summary.push({ profile: p.name, migrateExit: mig.status, seedErrors: seeded.errors, rlsExit: rls.status, rlsOut: rls.out.slice(-300), counts: seeded.counts, samples: seeded.samples, insts: seeded.insts });
}
fs.writeFileSync(path.join(docsDir, "prompt-29-profile-seed-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary.map((s) => ({ profile: s.profile, stage: s.stage, migrateExit: s.migrateExit, rlsExit: s.rlsExit, counts: s.counts, errors: s.error || s.seedErrors })), null, 2));

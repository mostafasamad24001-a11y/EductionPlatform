import postgres from 'postgres';
import { randomUUID } from 'crypto';
const sql = postgres('postgresql://p10_cluster_admin@127.0.0.1:55449/p29_workload', { max: 1 });
async function count(table, inst){ const r=await sql.unsafe(`select count(*)::int as c from ${table} where institution_id=$1`,[inst]); return r[0].c; }
try {
  const insts = await sql`select id from institutions order by created_at`;
  const inst = insts[0].id; const inst2=insts[1].id;
  // medium additions: more members/enrollments/grades/assignments/attendance/sessions
  const members = await sql`select id, user_id from institution_memberships where institution_id=${inst} order by created_at limit 10`;
  const offer = (await sql`select id from subject_offerings where institution_id=${inst} limit 1`)[0].id;
  // create academic enrollments and offering enrollments
  const cohort = (await sql`select id from academic_cohorts where institution_id=${inst} limit 1`)[0].id;
  const ay = (await sql`select academic_year_id as id from academic_cohorts where id=${cohort}`)[0].id;
  const now = new Date();
  for (let i=0;i<members.length;i++){
    const ae = randomUUID(); const oe=randomUUID();
    await sql`insert into academic_enrollments(id,institution_id,academic_year_id,membership_id,created_at,updated_at) values (${ae},${inst},${ay},${members[i].id},now(),now()) on conflict do nothing`;
    await sql`insert into offering_enrollments(id,institution_id,offering_id,academic_enrollment_id,created_at,updated_at) values (${oe},${inst},${offer},${ae},now(),now()) on conflict do nothing`;
  }
  // sessions
  const sessionType = (await sql`select id from session_types where institution_id=${inst} limit 1`)[0]?.id;
  let st = sessionType;
  if(!st){ st=randomUUID(); await sql`insert into session_types(id,institution_id,name,created_at,updated_at) values (${st},${inst},'Lecture',now(),now())`; }
  for(let d=0; d<20; d++){
    const ss=randomUUID();
    await sql`insert into scheduled_sessions(id,institution_id,subject_offering_id,session_type_id,session_date,start_time,end_time,created_at,updated_at)
      values (${ss},${inst},${offer},${st}, ${`2026-03-${String((d%28)+1).padStart(2,'0')}`}, '09:00','10:00',now(),now())`;
    const oes = await sql`select id from offering_enrollments where institution_id=${inst} and offering_id=${offer} limit 10`;
    for(const oe of oes){ await sql`insert into attendance_records(id,institution_id,scheduled_session_id,offering_enrollment_id,status,created_at,updated_at) values (${randomUUID()},${inst},${ss},${oe.id},'present',now(),now()) on conflict do nothing`; }
  }
  // assessment + attempts
  const asId=randomUUID();
  await sql`insert into assessments(id,institution_id,subject_offering_id,title,max_score,status,created_at,updated_at) values (${asId},${inst},${offer},'Midterm',100,'published',now(),now())`;
  const oes = await sql`select id from offering_enrollments where institution_id=${inst} and offering_id=${offer} limit 10`;
  for(const oe of oes){ await sql`insert into assessment_attempts(id,institution_id,assessment_id,offering_enrollment_id,score,status,created_at,updated_at) values (${randomUUID()},${inst},${asId},${oe.id},80,'submitted',now(),now()) on conflict do nothing`; }
  // assignment + submissions
  const assId=randomUUID();
  await sql`insert into assignments(id,institution_id,subject_offering_id,title,status,created_at,updated_at) values (${assId},${inst},${offer},'HW1','published',now(),now())`;
  for(const oe of oes){ await sql`insert into assignment_submissions(id,institution_id,assignment_id,offering_enrollment_id,status,created_at,updated_at) values (${randomUUID()},${inst},${assId},${oe.id},'submitted',now(),now()) on conflict do nothing`; }
  console.log('medium seed attempted');
} catch(e) { console.error('err', e.message, e.code); process.exit(2); }
finally { await sql.end(); }

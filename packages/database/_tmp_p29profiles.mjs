import postgres from 'postgres';
import fs from 'fs';
import { randomUUID } from 'crypto';

const base='postgresql://p10_cluster_admin@127.0.0.1:55449';
async function recreate(dbName){
  const admin=postgres(base+'/postgres',{max:1});
  await admin.unsafe(`DROP DATABASE IF EXISTS ${dbName}`);
  await admin.unsafe(`CREATE DATABASE ${dbName}`);
  await admin.end();
}
async function migrate(dbName){
  const {spawnSync}=await import('child_process');
  const env={...process.env, DATABASE_MIGRATION_URL:`${base}/${dbName}`, DATABASE_URL:`${base}/education_platform_dev_unused`, TEST_DATABASE_URL:`${base}/education_platform_test_unused`, DB_TEST_CONFIRMATION:'development', NODE_ENV:'test'};
  const r=spawnSync(process.execPath,['packages/database/migrate.mjs'],{cwd:process.cwd(),env,encoding:'utf8'});
  return {status:r.status, out:(r.stdout||'')+(r.stderr||'')};
}
async function prepareRls(dbName){
  const {spawnSync}=await import('child_process');
  const env={...process.env, DATABASE_URL:`${base}/${dbName}`, DATABASE_MIGRATION_URL:`${base}/${dbName}`, TEST_DATABASE_URL:`${base}/education_platform_test_unused`, DB_TEST_CONFIRMATION:'development', NODE_ENV:'test'};
  const r=spawnSync('pnpm.cmd',['--filter','@education-template/database','run','local:db:prepare-rls-role','--','--database=DATABASE_URL'],{cwd:process.cwd(),env,encoding:'utf8',shell:false});
  return {status:r.status, out:(r.stdout||'')+(r.stderr||'')};
}
function pick(arr,i){return arr[i%arr.length];}
async function seed(dbName, profile){
  const sql=postgres(`${base}/${dbName}`,{max:1});
  const instCount=profile.institutions; const membersPerInst=profile.membersPerInst; const contentPerInst=profile.contentPerInst; const notifPerInst=profile.notifPerInst; const casesPerInst=profile.casesPerInst;
  const out={insts:[],samples:[]};
  try {
    await sql`CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());`;
    for(let i=0;i<instCount;i++){
      const inst=randomUUID(); out.insts.push(inst);
      await sql`insert into institutions(id,name,slug,timezone,status,created_at,updated_at) values (${inst}, ${`Inst ${profile.name} ${i}`}, ${`p29-${profile.name}-${i}-${inst.slice(0,6)}`}, 'Asia/Baghdad','active', now(), now())`;
      const memberships=[];
      for(let u=0;u<membersPerInst;u++){
        const uid=randomUUID(); const mid=randomUUID(); memberships.push({uid,mid});
        await sql`insert into application_users(id,email,status,display_name,created_at,updated_at) values (${uid}, ${`p29-${profile.name}-${i}-${u}-${uid.slice(0,6)}@example.test`}, 'active', ${'User '+u}, now(), now())`;
        await sql`insert into institution_memberships(id,institution_id,user_id,status,created_at,updated_at) values (${mid}, ${inst}, ${uid}, 'active', now(), now())`;
      }
      const ay=randomUUID(); const term=randomUUID(); const cohort=randomUUID(); const subj=randomUUID(); const offer=randomUUID();
      const owner=memberships[0].mid;
      await sql`insert into academic_years(id,institution_id,name,start_date,end_date,created_at,updated_at) values (${ay},${inst},${'AY-'+i},'2026-01-01','2026-12-31',now(),now())`;
      await sql`insert into academic_terms(id,institution_id,academic_year_id,name,sequence,start_date,end_date,created_at,updated_at) values (${term},${inst},${ay},${'T1'},1,'2026-01-01','2026-06-30',now(),now())`;
      await sql`insert into academic_cohorts(id,institution_id,academic_year_id,name,created_at,updated_at) values (${cohort},${inst},${ay},${'C1'},now(),now())`;
      await sql`insert into subjects(id,institution_id,name,created_at,updated_at) values (${subj},${inst},${'Subj-'+i},now(),now())`;
      await sql`insert into subject_offerings(id,institution_id,subject_id,academic_term_id,academic_cohort_id,created_at,updated_at) values (${offer},${inst},${subj},${term},${cohort},now(),now())`;
      // enrollments
      const oes=[];
      for(let e=0;e<Math.min(memberships.length, profile.enrollmentsPerInst);e++){
        const ae=randomUUID(); const oe=randomUUID(); const m=memberships[e];
        await sql`insert into academic_enrollments(id,institution_id,institution_membership_id,academic_cohort_id,status,created_at,updated_at) values (${ae},${inst},${m.mid},${cohort},'active',now(),now())`;
        await sql`insert into offering_enrollments(id,institution_id,academic_enrollment_id,institution_membership_id,subject_offering_id,status,created_at,updated_at) values (${oe},${inst},${ae},${m.mid},${offer},'active',now(),now())`;
        oes.push({oe,mid:m.mid,uid:m.uid});
      }
      // content
      for(let c=0;c<contentPerInst;c++){
        const ci=randomUUID(); const key=`inst/${inst}/content/${offer}/${ci}/file.pdf`;
        await sql`insert into content_items(id,institution_id,subject_offering_id,title,content_type,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at) values (${ci},${inst},${offer},${'Lesson '+c}, 'file','published', ${owner}, ${owner}, now() - (${c}::text || ' hours')::interval, now())`;
        await sql`insert into content_attachments(id,institution_id,subject_offering_id,content_item_id,object_key,original_filename,mime_type,byte_size,content_sha256,storage_state,upload_expires_at,created_at,updated_at)
          values (${randomUUID()},${inst},${offer},${ci},${key},${'file'+c+'.pdf'},'application/pdf',12345,${'b'.repeat(64)},'ready',null,now(),now())`;
      }
      // notifications
      for(let n=0;n<notifPerInst;n++){
        const nid=randomUUID();
        await sql`insert into notifications(id,institution_id,event_type,title,body,target_path,source_entity_type,source_entity_id,created_at) values (${nid},${inst},'content.published',${'N'+n},${'Body'},${'/x'},'content_item',${randomUUID()}, now() - (${n}::text || ' minutes')::interval)`;
        for(let r=0;r<Math.min(10,memberships.length);r++){
          const m=memberships[r];
          await sql`insert into notification_recipients(id,notification_id,institution_id,membership_id,created_at) values (${randomUUID()},${nid},${inst},${m.mid}, now())`;
        }
      }
      // support
      for(let s=0;s<casesPerInst;s++){
        const caseId=randomUUID(); const creator=memberships[s%memberships.length];
        await sql`insert into support_cases(id,institution_id,requester_membership_id,case_number,subject,status,created_at,updated_at,last_activity_at)
          values (${caseId},${inst},${creator.mid},${(profile.caseBase||1000)+s+i*1000},${'Case '+s},'open', now() - (${s}::text || ' days')::interval, now(), now())`;
        await sql`insert into support_case_messages(id,institution_id,case_id,author_membership_id,visibility,body,created_at) values (${randomUUID()},${inst},${caseId},${creator.mid},'public',${'msg'}, now())`;
      }
      // attendance
      const stId=randomUUID(); await sql`insert into session_types(id,institution_id,name,created_at,updated_at) values (${stId},${inst},'Lecture',now(),now())`;
      const roomId=randomUUID(); await sql`insert into rooms(id,institution_id,name,created_at,updated_at) values (${roomId},${inst},${'Room-'+i},now(),now())`;
      const teacher=memberships[0];
      for(let d=0; d<profile.sessionsPerInst; d++){
        const ss=randomUUID();
        await sql`insert into scheduled_sessions(id,institution_id,subject_offering_id,session_type_id,room_id,date,start_time,end_time,status,created_at,updated_at)
          values (${ss},${inst},${offer},${stId},${roomId}, ${'2026-03-' + String((d%28)+1).padStart(2,'0')}, '09:00','10:00','scheduled',now(),now())`;
        for(const oe of oes.slice(0,Math.min(oes.length,profile.attendanceStudentsPerSession))){
          await sql`insert into attendance_records(id,institution_id,subject_offering_id,scheduled_session_id,offering_enrollment_id,status,recorded_by_membership_id,created_at,updated_at)
            values (${randomUUID()},${inst},${offer},${ss},${oe.oe},${d%5===0?'absent':'present'},${teacher.mid},now(),now())`;
        }
      }
      // assignment + assessment + grades
      const assId=randomUUID();
      await sql`insert into assignments(id,institution_id,subject_offering_id,title,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at)
        values (${assId},${inst},${offer},${'HW1'},'published',${owner},${owner},now(),now())`;
      for(const oe of oes.slice(0,Math.min(oes.length,10))){
        await sql`insert into assignment_submissions(id,institution_id,subject_offering_id,assignment_id,offering_enrollment_id,text_content,submitted_at,created_at,updated_at)
          values (${randomUUID()},${inst},${offer},${assId},${oe.oe},${'answer'},now(),now(),now())`;
      }
      const assessmentId=randomUUID();
      await sql`insert into assessments(id,institution_id,subject_offering_id,title,max_score,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at)
        values (${assessmentId},${inst},${offer},${'Midterm'},100,'published',${owner},${owner},now(),now())`;
      for(const oe of oes.slice(0,Math.min(oes.length,10))){
        await sql`insert into assessment_attempts(id,institution_id,subject_offering_id,assessment_id,offering_enrollment_id,attempt_number,status,started_at,submitted_at,question_order,score,max_score,created_at,updated_at)
          values (${randomUUID()},${inst},${offer},${assessmentId},${oe.oe},1,'submitted',now(),now(),'[]'::jsonb,80,100,now(),now())`;
      }
      const gradeItemId=randomUUID();
      await sql`insert into grade_items(id,institution_id,subject_offering_id,name,source_type,max_points,status,created_by_membership_id,updated_by_membership_id,created_at,updated_at)
        values (${gradeItemId},${inst},${offer},${'Midterm Grade'},'manual',100,'published',${owner},${owner},now(),now())`;
      for(const oe of oes.slice(0,Math.min(oes.length,10))){
        const ge=randomUUID();
        await sql`insert into grade_entries(id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,points,created_by_membership_id,updated_by_membership_id,created_at,updated_at)
          values (${ge},${inst},${offer},${gradeItemId},${oe.oe},${75 + (oes.indexOf(oe)%20)},${owner},${owner},now(),now())`;
        await sql`insert into grade_entry_history(id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,action,change_origin,points_before,points_after,actor_membership_id,occurred_at)
          values (${randomUUID()},${inst},${offer},${gradeItemId},${oe.oe},${ge},'created','manual',null,${75 + (oes.indexOf(oe)%20)},${owner},now())`;
      }
      // durable jobs
      for(let j=0;j<profile.jobsPerInst;j++){
        await sql`insert into durable_jobs(id,institution_id,job_type,dedupe_key,payload,status,attempt_count,max_attempts,next_run_at,created_at,updated_at)
          values (${randomUUID()},${inst},'notification.delivery',${`p29-${profile.name}-${i}-${j}`},'{}'::jsonb,'pending',0,5,now(),now(),now())`;
      }
      if(i===0) out.samples.push({inst,member:teacher.mid,userId:teacher.uid,offering:offer,subjectOffering:offer});
    }
    const counts = await sql.unsafe(`select 'institutions' t,count(*)::int c from institutions union all select 'memberships',count(*)::int from institution_memberships union all select 'content_items',count(*)::int from content_items union all select 'notification_recipients',count(*)::int from notification_recipients union all select 'support_cases',count(*)::int from support_cases union all select 'attendance_records',count(*)::int from attendance_records union all select 'assignment_submissions',count(*)::int from assignment_submissions union all select 'assessment_attempts',count(*)::int from assessment_attempts union all select 'grade_entries',count(*)::int from grade_entries union all select 'durable_jobs',count(*)::int from durable_jobs`);
    out.counts=counts;
    return out;
  } finally { await sql.end(); }
}

const profiles=[
 {name:'medium', institutions:2, membersPerInst:30, contentPerInst:60, notifPerInst:60, casesPerInst:30, enrollmentsPerInst:20, sessionsPerInst:20, attendanceStudentsPerSession:15, jobsPerInst:30, caseBase:2000},
 {name:'large', institutions:4, membersPerInst:50, contentPerInst:120, notifPerInst:100, casesPerInst:60, enrollmentsPerInst:30, sessionsPerInst:30, attendanceStudentsPerSession:20, jobsPerInst:60, caseBase:5000},
];
const summary=[];
for(const p of profiles){
  const dbName=`p29_${p.name}`;
  await recreate(dbName);
  const mig=await migrate(dbName); if(mig.status!==0){ summary.push({profile:p.name, stage:'migrate', ...mig}); continue; }
  const seeded=await seed(dbName,p);
  const rls=await prepareRls(dbName);
  summary.push({profile:p.name, migrateExit:mig.status, rlsExit:rls.status, seeded});
}
fs.writeFileSync('docs/database-completion/stage-07/prompt-29-profile-seed-summary.json', JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary.map(s=>({profile:s.profile,migrateExit:s.migrateExit,rlsExit:s.rlsExit,counts:s.seeded?.counts}))));

import postgres from 'postgres';
import fs from 'fs';
const sql = postgres('postgresql://p10_cluster_admin@127.0.0.1:55449/p29_workload', { max: 1 });
const sample = (await sql`select i.id as inst,
 (select im.id from institution_memberships im where im.institution_id=i.id order by im.created_at limit 1) as member,
 (select im.user_id from institution_memberships im where im.institution_id=i.id order by im.created_at limit 1) as user_id,
 (select so.id from subject_offerings so where so.institution_id=i.id limit 1) as offering,
 (select ci.id from content_items ci where ci.institution_id=i.id limit 1) as content
 from institutions i order by i.created_at limit 1`)[0];
const caseRow = (await sql`select id from support_cases where institution_id=${sample.inst} limit 1`)[0];
const queries = [
 {id:'Q9_auth_membership_context', params:[sample.inst,sample.member], text:`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT im.id, im.institution_id, im.user_id, im.status, au.email
FROM institution_memberships im
JOIN application_users au ON au.id = im.user_id
WHERE im.institution_id = $1 AND im.id = $2
LIMIT 1`},
 {id:'Q10_report_attendance_style_aggregate', params:[sample.inst,sample.offering,'2026-01-01','2026-12-31'], text:`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT ss.date::text AS session_date,
       count(ar.id)::int as total_records
FROM scheduled_sessions ss
LEFT JOIN attendance_records ar
  ON ar.institution_id = ss.institution_id
 AND ar.scheduled_session_id = ss.id
WHERE ss.institution_id = $1
  AND ss.subject_offering_id = $2
  AND ss.date >= $3::date AND ss.date <= $4::date
GROUP BY ss.date
ORDER BY ss.date DESC
LIMIT 50`},
 {id:'Q11_assignment_submission_lookup', params:[sample.inst,sample.offering], text:`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT a.id, a.title, a.status, count(s.id)::int as submissions
FROM assignments a
LEFT JOIN assignment_submissions s
  ON s.institution_id=a.institution_id AND s.assignment_id=a.id
WHERE a.institution_id=$1 AND a.subject_offering_id=$2
GROUP BY a.id, a.title, a.status
ORDER BY a.created_at DESC, a.id DESC
LIMIT 20`},
 {id:'Q12_assessment_attempt_lookup', params:[sample.inst,sample.offering], text:`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT a.id, a.title, count(at.id)::int as attempts
FROM assessments a
LEFT JOIN assessment_attempts at
  ON at.institution_id=a.institution_id AND at.assessment_id=a.id
WHERE a.institution_id=$1 AND a.subject_offering_id=$2
GROUP BY a.id, a.title
ORDER BY a.created_at DESC, a.id DESC
LIMIT 20`},
 {id:'Q13_support_case_list', params:[sample.inst], text:`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT sc.id, sc.case_number, sc.subject, sc.status, sc.created_at
FROM support_cases sc
WHERE sc.institution_id = $1
ORDER BY sc.created_at DESC, sc.id DESC
LIMIT 20 OFFSET 0`},
 {id:'Q14_support_case_messages', params:[sample.inst, caseRow.id], text:`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT id, case_id, author_membership_id, visibility, body, created_at
FROM support_case_messages
WHERE institution_id = $1 AND case_id = $2
ORDER BY created_at ASC, id ASC
LIMIT 50`},
];
const results=[];
for(const q of queries){
  try {
    const rows = await sql.unsafe(q.text,q.params);
    const plan = rows[0]['QUERY PLAN'];
    results.push({id:q.id, planning_ms:plan[0]['Planning Time'], execution_ms:plan[0]['Execution Time'], root: plan[0].Plan['Node Type'], plan});
  } catch(e) {
    results.push({id:q.id, error: e.message, code:e.code});
  }
}
fs.mkdirSync('docs/database-completion/stage-07',{recursive:true});
fs.writeFileSync('docs/database-completion/stage-07/prompt-29-explain-results-2026-12-18-b.json', JSON.stringify({generated_at:new Date().toISOString(), db:'p29_workload', sample, case_id:caseRow.id, results}, null, 2));
console.log(JSON.stringify(results.map(r=>({id:r.id, planning_ms:r.planning_ms, execution_ms:r.execution_ms, error:r.error, code:r.code}))));
await sql.end();

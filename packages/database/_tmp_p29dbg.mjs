import postgres from "postgres";
const sql = postgres("postgresql://p10_cluster_admin@127.0.0.1:55449/p29_medium", {max:1});
try {
  const s = (await sql`select i.id as inst, o.id as offering, m.id as member from institutions i join subject_offerings o on o.institution_id=i.id join institution_memberships m on m.institution_id=i.id limit 1`)[0];
  const r = await sql.unsafe(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) insert into grade_entry_history(id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,action,change_origin,points_before,points_after,actor_membership_id) values (gen_random_uuid(),'${s.inst}','${s.offering}',(select id from grade_items where institution_id='${s.inst}' limit 1),(select offering_enrollment_id from grade_entries where institution_id='${s.inst}' limit 1),(select id from grade_entries where institution_id='${s.inst}' limit 1),'updated','manual',80,90,'${s.member}')`);
  console.log("rows", r.length, "keys", Object.keys(r[0]||{}), "valtype", Array.isArray(r[0]?.["QUERY PLAN"]));
  console.log(JSON.stringify(r[0]).slice(0,200));
} catch(e){ console.log("ERR", e.message, e.code); }
finally { await sql.end(); }

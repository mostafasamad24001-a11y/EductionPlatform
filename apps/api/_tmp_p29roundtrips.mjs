import fs from "fs";
import path from "path";
import { performance } from "perf_hooks";
import { createDatabase, closeDatabase, parseDatabaseConfig } from "@education-template/database";
import { listNotifications, getUnreadCount } from "./src/modules/notification/notification.repository.js";
import { loadGradebookData, listRosterRows, listManagerOfferings } from "./src/modules/grades/grade-roster.repository.js";
import { listAttendanceReport, findAttendanceOfferingMeta } from "./src/modules/reports/attendance-report.repository.js";
import { syncForEnrollmentIds } from "./src/modules/attendance/attendance-alert.service.js";

const base = "postgresql://p10_cluster_admin@127.0.0.1:55449";
const docsDir = path.resolve(process.cwd(), "../../docs/database-completion/stage-07");
const seedSummary = JSON.parse(fs.readFileSync(path.join(docsDir, "prompt-29-profile-seed-summary.json"), "utf8"));
const ROLLBACK = Object.assign(new Error("P29_ROLLBACK"), { p29Rollback: true });

function countingDb(target) {
  const counters = { execute: 0, select: 0, insert: 0, update: 0, delete: 0, transaction: 0 };
  const proxy = new Proxy(target, {
    get(obj, prop) {
      if (typeof prop === "string" && prop in counters) {
        return (...args) => { counters[prop]++; return obj[prop](...args); };
      }
      const v = obj[prop];
      return typeof v === "function" ? v.bind(obj) : v;
    },
  });
  return { db: proxy, counters };
}

async function measureProfile(entry) {
  const dbName = `p29_${entry.profile}`;
  const s = entry.samples[0];
  const conn = createDatabase(parseDatabaseConfig({ DATABASE_URL: `${base}/${dbName}` }));
  const { db, client } = conn;
  const out = { profile: entry.profile, dbName, workflows: [], n1: null, errors: [] };
  try {
    // Single-statement representative reads
    const reads = [
      { id: "API-notifications-inbox", run: (d) => listNotifications(d, s.inst, s.member, 20, 0, false) },
      { id: "API-notifications-unread-count", run: (d) => getUnreadCount(d, s.inst, s.member) },
      { id: "API-gradebook-data", run: (d) => loadGradebookData(d, s.inst, s.offering) },
      { id: "API-grade-roster", run: (d) => listRosterRows(d, s.inst, s.offering, 21, 0) },
      { id: "API-manager-offerings", run: (d) => listManagerOfferings(d, s.inst, s.member, true, 20, 0) },
      { id: "API-attendance-report", run: (d) => listAttendanceReport(d, s.inst, s.offering, 50, 0, "2026-01-01", "2026-12-31") },
      { id: "API-attendance-offering-meta", run: (d) => findAttendanceOfferingMeta(d, s.inst, s.offering, "2026-01-01", "2026-12-31") },
    ];
    for (const r of reads) {
      const c = countingDb(db);
      const t0 = performance.now();
      let rows;
      try { rows = await r.run(c.db); } catch (e) { out.errors.push(`${r.id}: ${e.message}`); continue; }
      const t1 = performance.now();
      out.workflows.push({ id: r.id, statements: { ...c.counters }, total: Object.values(c.counters).reduce((a, b) => a + b, 0), roundTrips: c.counters.execute, wallMs: Number((t1 - t0).toFixed(3)), returnedRows: Array.isArray(rows) ? rows.length : (rows ? 1 : 0) });
    }

    // N+1 quantification: attendance alert sync scales with student count
    const oeRows = await db.execute(`SELECT id FROM offering_enrollments WHERE institution_id='${s.inst}' AND subject_offering_id='${s.offering}' ORDER BY id LIMIT 20`);
    const ids = oeRows.map((r) => r.id);
    const n1Runs = [];
    for (const n of [1, 5, 10, 20]) {
      const subset = ids.slice(0, n);
      if (subset.length < n) continue;
      let result;
      await db.transaction(async (tx) => {
        const c = countingDb(tx);
        const t0 = performance.now();
        await syncForEnrollmentIds(c.db, s.inst, subset, s.member, new Date());
        const t1 = performance.now();
        result = { n, statements: { ...c.counters }, total: Object.values(c.counters).reduce((a, b) => a + b, 0), roundTrips: c.counters.execute, wallMs: Number((t1 - t0).toFixed(3)) };
        throw ROLLBACK;
      }).catch((e) => { if (!e.p29Rollback) throw e; });
      n1Runs.push(result);
    }
    const perStudent = n1Runs.length > 1 ? Number(((n1Runs[n1Runs.length - 1].total - n1Runs[0].total) / (n1Runs[n1Runs.length - 1].n - n1Runs[0].n)).toFixed(3)) : null;
    out.n1 = { workflow: "attendance-alert.syncForEnrollmentIds", source: "apps/api/src/modules/attendance/attendance-alert.service.ts:317-341", runs: n1Runs, statementsPerAdditionalStudent: perStudent, confirmed: perStudent !== null && perStudent > 0 };
  } catch (e) {
    out.errors.push(`${e.message} (${e.code || ""})`);
  } finally {
    await closeDatabase(client);
  }
  return out;
}

const results = [];
for (const entry of seedSummary.filter((x) => x.samples && x.samples.length)) {
  const r = await measureProfile(entry);
  results.push(r);
  console.log(`DONE ${r.profile}: workflows=${r.workflows.length} n1=${r.n1?.confirmed} perStudent=${r.n1?.statementsPerAdditionalStudent} errors=${JSON.stringify(r.errors)}`.slice(0, 500));
}
fs.writeFileSync(path.join(docsDir, "prompt-29-roundtrip-measurements.json"), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
console.log("WROTE prompt-29-roundtrip-measurements.json");

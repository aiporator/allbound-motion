// A walk through the loop on the example data, in a temp copy:
// use -> observe -> update -> evaluate -> new state.
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { Project, audit, rankAccounts, renderReport } from "../dist/index.js";

const dir = mkdtempSync(join(tmpdir(), "allbound-"));
cpSync(new URL("./b2b-saas/", import.meta.url), dir, { recursive: true });
const p = new Project(join(dir, "allbound.config.json"));
const h = (t) => console.log(`\n\x1b[1m${t}\x1b[0m`);

h(`v${p.ontology.version} · ${p.ontology.note}`);
for (const e of p.ontology.entities) console.log(`  ${e.name.padEnd(8)} ${Object.keys(e.fields).join(", ")}`);

h(`Audit · what v0 can decide: ${audit(p.ontology, p.store, { now: "2026-06-30" }).score}/100`);

h("1. Use · agents ask");
const q2 = [{ field: "date", gte: "2026-04-01" }, { field: "date", lt: "2026-07-01" }];
const asks = [
  { question: "Why did cost rise in Q2 by channel?", measure: "Cost.amount", by: ["channel"], where: q2 },
  { question: "Cost per channel last month", measure: "Cost.amount", by: ["channel"], where: [{ field: "date", gte: "2026-06-01" }] },
  { question: "Meetings by industry", measure: "Meeting.*", op: "count", by: ["Account.industry"] },
];
for (const q of asks) {
  const s = p.ask(q, "agent:weekly-report");
  console.log(`  ${s.ok ? "answered" : "missing "}  "${q.question}"${s.ok ? "" : `  -> ${s.missing.map((m) => (m.kind === "field" ? `${m.entity}.${m.field}` : JSON.stringify(m))).join(", ")}`}`);
}

h("2. Observe · recurring gaps");
for (const g of p.gaps()) console.log(`  ${g.count}x ${g.missing.entity}.${g.missing.field}`);

h("3 + 4. Update and evaluate");
for (const s of p.evolve({ commit: true })) {
  if (s.needs_data) console.log(`  needs data: ${s.needs_data}`);
  else console.log(`  ${s.evaluation.accept ? `v${s.committed}` : "no"}  ${s.evaluation.why}`);
}

h(`New state · v${p.ontology.version}`);
const s = p.ask(asks[0], "agent:weekly-report");
console.log(`  "${asks[0].question}" touched only: ${s.touched.fields.join(", ")}`);
console.table(s.rows);

h("The motion · one list for outbound, inbound and ads");
for (const a of rankAccounts(p.ontology, p.store, { now: "2026-06-30" }).slice(0, 3)) console.log(`  ${a.name.padEnd(22)} ${a.why}\n    outbound: ${a.next.outbound}\n    ads:      ${a.next.ads}`);
const after = audit(p.ontology, p.store, { now: "2026-06-30" });
h(`Audit · what v${p.ontology.version} can decide: ${after.score}/100`);
for (const i of after.insights) console.log(`  · ${i.headline}`);
const report = join(dir, "report.html");
writeFileSync(report, renderReport(after));
console.log(`\nReport: ${report}\nState written to ${join(dir, ".allbound")}`);

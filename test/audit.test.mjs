import { test } from "node:test";
import assert from "node:assert/strict";
import { Project, audit, renderReport } from "../dist/index.js";
import { exampleProject, Q2_COST } from "./helpers.mjs";

test("audit: names exactly what blocks each decision on v0", () => {
  const p = new Project(exampleProject());
  const a = audit(p.ontology, p.store, { now: "2026-06-30" });
  const by = Object.fromEntries(a.decisions.map((d) => [d.id, d]));
  assert.equal(by.budget_by_channel.status, "partial");
  assert.deepEqual(by.budget_by_channel.missing, [{ kind: "field", entity: "Cost", field: "channel" }]);
  assert.equal(by.accounts_this_week.status, "ready");
  assert.equal(by.revenue_by_channel.status, "blocked");
  assert.deepEqual(by.revenue_by_channel.missing, [{ kind: "relation", from: "Revenue", to: "Meeting" }]);
  assert.equal(by.seo_geo.status, "blocked");
  assert.equal(a.next[0].label, "Cost.channel", "the gap that unblocks most comes first");
  assert.ok(a.score > 0 && a.score < 100);
});

test("audit: the score rises when the ontology learns, and the story follows", () => {
  const p = new Project(exampleProject());
  const before = audit(p.ontology, p.store, { now: "2026-06-30" });
  p.ask(Q2_COST); p.ask(Q2_COST);
  p.evolve({ commit: true });
  const after = audit(p.ontology, p.store, { now: "2026-06-30" });
  assert.ok(after.score > before.score);
  assert.equal(after.decisions.find((d) => d.id === "budget_by_channel").status, "ready");
  const ids = after.insights.map((i) => i.id);
  assert.ok(ids.includes("cost_per_meeting") && ids.includes("cost_rise"));
  assert.ok(!before.insights.some((i) => i.id === "cost_per_meeting"), "no story without the data behind it");
  for (const i of after.insights) for (const r of i.chart ?? []) assert.equal(typeof r.value, "number");
});

test("report: one self-contained HTML file with every part", () => {
  const p = new Project(exampleProject());
  const html = renderReport(audit(p.ontology, p.store, { now: "2026-06-30" }));
  for (const s of ["Coverage by process", "The story in the data", "Decision map", "Dashboard blueprint", "Add next"]) assert.ok(html.includes(s), s);
  assert.ok(!/<script/i.test(html), "no scripts");
  assert.ok(!/https?:\/\//.test(html), "no external requests");
});

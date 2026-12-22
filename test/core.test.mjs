import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, Store, ground, query, apply, evaluate, gaps, violations, Project, rankAccounts, audience } from "../dist/index.js";
import { exampleProject, Q2_COST } from "./helpers.mjs";

test("csv: quotes, escaped quotes, CRLF and blank lines", () => {
  const rows = parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n\r\n1,2\n');
  assert.deepEqual(rows, [{ a: "x, y", b: 'he said "hi"' }, { a: "1", b: "2" }]);
});

test("ground: maps synonyms and entity-named keys, leaves the rest out", () => {
  const store = Store.fromRows({
    acc: { entity: "Account", rows: [{ account_id: "a1", company_name: "Acme", headcount: "40" }] },
    cost: { entity: "Cost", rows: [{ id: "c1", date: "2026-04-02", amount_eur: "100", channel: "x" }] },
  });
  const o = ground(store.sources, (s) => store.columns(s.name));
  const acc = o.entities.find((e) => e.name === "Account");
  assert.deepEqual(Object.keys(acc.fields).sort(), ["employees", "id", "name"]);
  const cost = o.entities.find((e) => e.name === "Cost");
  assert.equal(cost.fields.channel, undefined, "channel is not in the starter Cost");
  assert.equal(o.mappings.find((m) => m.entity === "Cost").columns.amount, "amount_eur");
});

test("query: reports exactly what is missing instead of guessing", () => {
  const p = new Project(exampleProject());
  const s = query(p.ontology, p.store, Q2_COST);
  assert.equal(s.ok, false);
  assert.deepEqual(s.missing, [{ kind: "field", entity: "Cost", field: "channel" }]);
});

test("query: joins one relation away and touches only what it needs", () => {
  const p = new Project(exampleProject());
  const s = query(p.ontology, p.store, { measure: "Meeting.*", op: "count", by: ["Account.industry"] });
  assert.equal(s.ok, true);
  assert.deepEqual(s.touched.entities, ["Meeting", "Account"]);
  assert.equal(s.rows.reduce((n, r) => n + r.count, 0), p.store.rows(p.ontology, "Meeting").length);
});

test("loop: a recurring miss becomes one evaluated change and a new version", () => {
  const p = new Project(exampleProject());
  p.ask(Q2_COST, "agent");
  assert.equal(p.gaps().length, 0, "one miss is not a pattern yet");
  p.ask({ ...Q2_COST, question: "Cost per channel in June" }, "agent");
  const g = p.gaps();
  assert.equal(g.length, 1);
  assert.equal(g[0].count, 2);

  const steps = p.evolve({ commit: true });
  const first = steps[0];
  assert.equal(first.change.op, "add_field");
  assert.equal(first.change.column, "channel");
  assert.equal(first.evaluation.parent.resolved, 0);
  assert.equal(first.evaluation.candidate.resolved, 2);
  assert.equal(first.committed, 1);
  assert.ok(p.ontology.version >= 1);
  assert.equal(p.ask(Q2_COST).ok, true);
  assert.equal(p.gaps().length, 0, "closed gaps disappear");
  assert.deepEqual(p.versions().slice(0, 2), [0, 1]);
});

test("evaluate: rejects a change no logged query needs (stays lean)", () => {
  const p = new Project(exampleProject());
  p.ask({ measure: "Meeting.*", op: "count" });
  const change = { op: "add_field", entity: "Cost", field: "channel", type: "string", source: "finance_costs", column: "channel", reason: "test" };
  const e = evaluate(p.ontology, change, p.trajectories(), p.store);
  assert.equal(e.accept, false);
  assert.match(e.why, /lean/);
});

test("evaluate: rejects a constraint the data already breaks", () => {
  const p = new Project(exampleProject());
  p.ask(Q2_COST);
  const change = { op: "add_constraint", constraint: { id: "cost.amount.max", entity: "Cost", field: "amount", rule: { max: 10 } }, reason: "test" };
  const e = evaluate(p.ontology, change, p.trajectories(), p.store);
  assert.equal(e.accept, false);
  assert.match(e.why, /breaks it/);
});

test("constraints: only for fields people query, and they catch drift", () => {
  const p = new Project(exampleProject());
  p.ask(Q2_COST); p.ask(Q2_COST);
  const steps = p.evolve({ commit: true });
  const ids = steps.filter((s) => s.change?.op === "add_constraint").map((s) => s.change.constraint.id);
  assert.deepEqual(ids.sort(), ["cost.amount.min", "cost.channel.oneof"]);
  // drift: a channel nobody decided on
  p.store.raw.get("finance_costs").push({ id: "x", date: "2026-06-30", channel: "tiktok_ads", amount_eur: "10" });
  assert.match(violations(p.ontology, p.store).join(), /cost\.channel\.oneof: 1 row/);
});

test("apply: never mutates the parent", () => {
  const p = new Project(exampleProject());
  const before = JSON.stringify(p.ontology);
  apply(p.ontology, { op: "add_constraint", constraint: { id: "x", entity: "Cost", field: "amount", rule: { min: 0 } }, reason: "" });
  assert.equal(JSON.stringify(p.ontology), before);
});

test("motion: one ranked list with a next step per channel, hashed audience", () => {
  const p = new Project(exampleProject());
  const list = rankAccounts(p.ontology, p.store, { now: "2026-06-30" });
  assert.ok(list.length > 0);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].score >= list[i].score);
  for (const a of list) {
    assert.ok(a.signals >= 2);
    assert.ok(a.next.outbound && a.next.inbound && a.next.ads);
  }
  const aud = audience(p.ontology, p.store, list);
  assert.ok(aud.length > 0);
  for (const r of aud) assert.match(r.email_sha256, /^[0-9a-f]{64}$/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { exampleProject } from "./helpers.mjs";
import { Lessons, Memory, Project, care, doctor, lessonStats, recall } from "../dist/index.js";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = promisify(execFile);
const cli = (args, env = process.env) => run(process.execPath, [CLI, ...args], { env }).then((r) => ({ ...r, code: 0 }), (e) => ({ stdout: e.stdout, stderr: e.stderr, code: e.code }));
const DAY = 86_400_000;
const tick = () => new Promise((r) => setTimeout(r, 3));
const later = (days) => new Date(Date.now() + days * DAY);
const fresh = () => new Lessons(join(mkdtempSync(join(tmpdir(), "care-")), "lessons.jsonl"));
const ok = (l, q, o = {}) => l.add(q, { by: "person", approved: true, ...o });
/* 12 fintech accounts, six per channel; `booked` lists the ones with a meeting */
function exportsWith(cfg, booked) {
  const data = join(dirname(cfg), "data");
  const ids = Array.from({ length: 12 }, (_, i) => `acc_${String(i + 1).padStart(2, "0")}`);
  writeFileSync(join(data, "accounts.csv"), "account_id,company_name,website,industry,headcount,owner\n" + ids.map((id, i) => `${id},Firm ${i},f${i}.example,Fintech,200,lena`).join("\n") + "\n");
  writeFileSync(join(data, "touches.csv"), "id,account_id,channel,date\n" + ids.map((id, i) => `t${i},${id},${i < 6 ? "linkedin_dm" : "email"},2026-05-01`).join("\n") + "\n");
  writeFileSync(join(data, "meetings.csv"), "id,account_id,date,source\n" + booked.map((n, i) => `m${i},${ids[n - 1]},2026-05-10,x`).join("\n") + "\n");
}

test("care: a lesson comes up after 90 days, and keeping it starts the clock again", () => {
  const l = fresh();
  const a = ok(l, "Pricing replies name no number");
  assert.deepEqual(care(l.all()).items, [], "a fresh lesson needs nobody");
  assert.deepEqual(care(l.all(), { now: later(89) }).items, []);
  const [it] = care(l.all(), { now: later(91) }).items;
  assert.deepEqual([it.why, it.lesson.id], ["age", a.id]);
  assert.equal(care(l.all(), { now: later(31), days: 30 }).items.length, 1);
  const k = l.keep(a.id);
  assert.ok(k.confirmed_at && k.status === "approved" && k.decided_at === a.decided_at, "keeping does not rewrite when it was approved");
  assert.equal(care(l.all(), { now: later(91) }).items.length, 1, "ninety days after the keep it is due again");
  assert.throws(() => care(l.all(), { days: 0 }), /--days/);
  assert.throws(() => care(l.all(), { now: new Date("soon") }), /--now/);
  const d = l.add("Retail likes events", { by: "agent (x)" });
  assert.throws(() => l.keep(d.id), /draft/);
  assert.throws(() => l.keep("nope"), /No lesson/);
});

test("care: pairs that clash or repeat come up once, and stay quiet when a person keeps both", async () => {
  const l = fresh();
  const a = ok(l, "Cold email works for fintech founders");
  const b = ok(l, "Cold email does not work for fintech founders");
  const c = ok(l, "Never open an email with a summary of the lead's own business");
  await tick();
  const d = ok(l, "Never open an email with a summary of their own business", { source: "correction" });
  const items = care(l.all(), { now: later(200) }).items;
  assert.deepEqual(items.map((x) => [x.why, x.lesson.id, x.other?.id]), [["conflict", a.id, b.id], ["duplicate", c.id, d.id]], "each lesson once, for its strongest reason");
  l.keep(a.id);
  assert.equal(lessonStats(l.all()).conflicts.length, 1, "one kept is no answer for the pair");
  l.keep(b.id);
  assert.equal(lessonStats(l.all()).conflicts.length, 0);

  assert.equal(lessonStats(l.all()).repeated.length, 1);
  l.decide(c.id, "rejected", { sameAs: d.id });
  assert.deepEqual(care(l.all()).items, []);
  const again = l.add(c.content, { by: "agent (x)" });
  assert.deepEqual([again.id, again.status], [d.id, "approved"], "a merged lesson was not wrong: agents are pointed to the one that stays");
  assert.throws(() => l.decide(d.id, "rejected", { sameAs: d.id }), /same-as/);
  assert.throws(() => l.decide(d.id, "rejected", { sameAs: c.id }), /same-as/, "the one that stays must be approved");
});

test("care: rules for different segments are not called duplicates", () => {
  const l = fresh();
  ok(l, "Cold email works for fintech founders");
  ok(l, "Cold email works for retail founders");
  for (const seg of ["fintech", "retail"]) ok(l, `In ${seg}, accounts booked meetings after linkedin_dm (3 of 6) and none after email (0 of 6).`, { key: `outcome:${seg}:linkedin_dm>email`, kind: "playbook" });
  assert.deepEqual(care(l.all()).items, []);
  assert.equal(recall(l.all(), { kind: "playbook" }).lessons.length, 2, "agents get the outcome of both segments");
});

test("care: striking a lesson strikes its copies, and a person can bring it back", () => {
  const l = fresh();
  const a = ok(l, "Always send a PDF", { source: "correction" });
  const b = ok(l, "always send a pdf", { source: "correction" });
  assert.notEqual(a.id, b.id);
  l.decide(b.id, "rejected");
  assert.equal(recall(l.all()).lessons.length, 0, "no copy keeps being served");
  assert.deepEqual(l.retired().sort(), [a.id, b.id].sort());
  assert.equal(l.add("Always send a PDF", { by: "agent (x)" }).status, "rejected");
  assert.equal(ok(l, "Always send a PDF").status, "approved");
  assert.equal(l.add("Always send a PDF", { by: "agent (x)" }).status, "approved");
});

test("care: a keep on one branch never brings back what a colleague retired", async () => {
  const l = fresh();
  const a = ok(l, "Retail buys in spring");
  const base = readFileSync(l.file, "utf8");
  await tick();
  l.decide(a.id, "rejected");
  const strike = readFileSync(l.file, "utf8").slice(base.length);
  writeFileSync(l.file, base);
  await tick();
  l.keep(a.id);
  const keep = readFileSync(l.file, "utf8").slice(base.length);
  for (const merged of [base + strike + keep, base + keep + strike]) {
    writeFileSync(l.file, merged);
    assert.equal(l.all()[0].status, "rejected");
  }
});

test("care: the exports are asked again, and only a real change comes up", async () => {
  const cfg = exampleProject();
  exportsWith(cfg, [1, 2, 3]);
  await cli(["lessons", "promote", "--write", "--config", cfg]);
  const p = new Project(cfg);
  for (const l of p.lessons.all()) p.lessons.decide(l.id, "approved");
  const check = async (...a) => JSON.parse((await cli(["lessons", "check", "--json", "--config", cfg, ...a])).stdout);
  assert.deepEqual(await check(), { checked: 2, items: [], more: 0 });
  const old = later(200).toISOString().slice(0, 10);
  assert.equal((await check("--now", old)).items.length, 0, "what the exports still show costs nobody time, however old");

  exportsWith(cfg, [1, 2, 3, 4, 5, 7]);
  assert.equal((await check()).items.length, 0, "one stray meeting on the other channel is no reason");
  exportsWith(cfg, [1, 7, 8, 9]);
  const now = await check();
  assert.deepEqual(now.items.map((x) => x.why), ["data", "data"]);
  assert.match(now.items[0].detail, /linkedin_dm 1 of 6, email 3 of 6/);
  assert.ok(doctor(cfg).checks.some((x) => x.status === "warn" && /2 to look at again/.test(x.label)));

  const shown = await cli(["lessons", "check", "--limit", "1", "--config", cfg]);
  assert.match(shown.stdout, /The exports no longer show it/);
  assert.match(shown.stdout, /1 more/);
  const id = now.items[0].lesson.id;
  assert.match(shown.stdout, new RegExp(`lessons keep ${id}`));
  assert.equal((await cli(["lessons", "keep", id, "--config", cfg])).code, 0);
  assert.equal((await check()).items.length, 1, "kept on purpose: quiet for now");
  assert.equal((await check("--now", old)).items.length, 2, "and back when it is old");
  assert.equal((await cli(["lessons", "check", "--days", "x", "--config", cfg])).code, 2);
  assert.equal((await cli(["lessons", "check", "--limit", "0", "--config", cfg])).code, 2);
  assert.equal((await cli(["lessons", "keep", "--config", cfg])).code, 2);
});

test("care: a retired lesson leaves long-term memory on the next sync", async () => {
  const calls = [];
  const srv = createServer((req, res) => {
    req.on("data", () => {});
    req.on("end", () => {
      calls.push(`${req.method} ${req.url}`);
      res.setHeader("content-type", "application/json");
      if (req.method === "DELETE" && req.url.endsWith("gone")) { res.statusCode = 404; return res.end("{}"); }
      if (req.method === "DELETE" && req.url.endsWith("broken")) { res.statusCode = 500; return res.end("{}"); }
      res.end(JSON.stringify({ success: true }));
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}`;
    const cfg = exampleProject();
    const c = JSON.parse(readFileSync(cfg, "utf8"));
    writeFileSync(cfg, JSON.stringify({ ...c, memory: { url, bank: "b" } }));
    const p = new Project(cfg);
    const a = ok(p.lessons, "Retail buys in spring");
    ok(p.lessons, "Fintech books after a call");
    const draft = p.lessons.add("Never sent anywhere", { by: "agent (x)" });
    p.lessons.decide(draft.id, "rejected");
    const env = { ...process.env };
    for (const k of ["HINDSIGHT_URL", "HINDSIGHT_BANK", "HINDSIGHT_API_KEY"]) delete env[k];
    const rej = await cli(["lessons", "reject", a.id, "--config", cfg], env);
    assert.match(rej.stdout, /memory sync` takes it out/);
    const s = await cli(["memory", "sync", "--json", "--config", cfg], env);
    assert.equal(JSON.parse(s.stdout).removed, 1);
    assert.deepEqual(calls.filter((x) => x.startsWith("DELETE")), [`DELETE /v1/default/banks/b/documents/lesson-${a.id}`], "only what was once approved; a rejected draft was never there");
    const mem = new Memory({ url, bank: "b" });
    assert.deepEqual(await mem.forget(["gone", "there"]), { removed: 1 });
    await assert.rejects(mem.forget(["broken"]), /500/);
  } finally { srv.close(); }
});

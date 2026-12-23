import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, Factory, FACTORY_TEMPLATE, handleMcp, initFactory, numbers, readFactory } from "../dist/index.js";
import { handleWithoutProject } from "../dist/mcp.js";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const rules = (t, r) => check(t, r).map((f) => f.rule);
const keys = (t) => numbers(t).map((n) => n.key);

function shop(change = (c) => c) {
  const dir = mkdtempSync(join(tmpdir(), "allbound-factory-"));
  const c = structuredClone(FACTORY_TEMPLATE);
  c.brand.facts = [{ fact: "The day cream costs €29 for 50 ml.", source: "price list" }];
  c.channels = { ad: c.channels.ad, email: c.channels.email };
  writeFileSync(join(dir, "factory.json"), JSON.stringify(change(c) ?? c));
  return new Factory(dir);
}
const GOOD = "Day cream for €29. Take a look.";
/* one agent does what is open until nothing is */
function work(f, write = () => GOOD) {
  const seen = [];
  for (let j; (j = f.next()); ) { seen.push(j); f.submit(j.job, write(j)); }
  return seen;
}

test("numbers: one amount in many spellings, and euros are not percent", () => {
  assert.deepEqual(keys("€29, 29 €, 29 EUR, EUR 29 and 29 euros"), Array(5).fill("€29"));
  assert.deepEqual(keys("€1,299.50 or 1.299,50 €"), ["€1299.5", "€1299.5"]);
  assert.deepEqual(keys("1.000 and 1,000 and 1'000"), ["1000", "1000", "1000"]);
  assert.deepEqual(keys("€3M, 5k, 20%, 20 percent, 20–30%"), ["€3000000", "5000", "%20", "%20", "%20", "%30"]);
  assert.deepEqual(keys("50 ml, 50ml, 5 minutes, 50."), ["50", "50", "5", "50"]);
  assert.deepEqual(keys("1. First\n2. Second, B2B, CO2, https://a.com/2026/12"), []);
});

test("checks: each rule names the exact words", () => {
  const facts = ["The day cream costs €29 for 50 ml."];
  assert.deepEqual(check(GOOD, { facts }), []);
  assert.equal(check("Only €19 today, €19!", { facts })[0].found, "€19");
  assert.equal(check("Only €19 today, €19!", { facts }).length, 1);
  assert.deepEqual(rules("29% off", { facts }), ["number"]);
  assert.deepEqual(rules("Cheaper than ever", { never: ["cheap"] }), []);
  assert.equal(check("Cheaper than ever", { never: ["cheap*"] })[0].found, "Cheaper");
  assert.deepEqual(rules("best   in\nclass", { never: ["best in class"] }), ["never"]);
  assert.deepEqual(rules("See https://shop.example.com/x and https://notexample.com", { links: ["example.com"] }), ["link"]);
  assert.deepEqual(rules("https://example.com.evil.io", { links: ["example.com"] }), ["link"]);
  assert.deepEqual(rules("Write to a@b.com", {}), ["email"]);
  assert.deepEqual(rules("One two three four. Five six.", { max_sentence_words: 3 }), ["sentence"]);
  assert.deepEqual(rules("Hello", { must: ["Impressum"], min_chars: 9 }), ["must", "too_short"]);
  assert.deepEqual(rules("  ", {}), ["empty"]);
});

test("orchestrator: the plan first, then every channel, each station with only its context", () => {
  const f = shop();
  f.add("Day cream", "For people with dry skin. Costs €29.");
  const plan = f.next();
  assert.equal(plan.station, "plan");
  assert.equal(plan.channel, undefined);
  assert.equal(f.next(), undefined, "nothing else is open before the plan stands");
  f.submit(plan.job, "One message.");
  const [a, b] = [f.next("one"), f.next("two")];
  assert.notEqual(a.channel, b.channel);
  assert.equal(a.plan, "One message.");
  assert.equal(a.rules.max_chars, 180);
  assert.equal(f.next(), undefined, "both are claimed");
  f.submit(a.job, GOOD);
  assert.equal(f.next().station, "edit", "what is closest to done goes first");
  assert.throws(() => f.submit(a.job, GOOD), /not open/, "a job is answered once");
});

test("healing: a wrong draft comes back with the reason and gets fixed", () => {
  const f = shop();
  f.add("Day cream", "For dry skin.", { channels: ["ad"] });
  f.submit(f.next().job, "One message.");
  const r = f.submit(f.next().job, "Miracle cream for €19.");
  assert.equal(r.pass, false);
  assert.deepEqual(r.findings.map((x) => x.found), ["Miracle", "€19"]);
  const again = f.next();
  assert.equal(again.station, "write");
  assert.equal(again.text, "Miracle cream for €19.");
  assert.equal(again.fix.length, 2);
  assert.match(f.submit(again.job, GOOD).next, /edit/);
  f.submit(f.next().job, GOOD);
  assert.equal(f.status().waiting, 1);
  assert.deepEqual(f.stats().stations.find((s) => s.station === "write"), { station: "write", drafts: 1, first_pass: 0 });
  assert.equal(f.stats().sent_back_for.length, 2);
});

test("healing stops: after three tries a person looks, and can send it on", () => {
  const f = shop();
  f.add("Day cream", "For dry skin.", { channels: ["ad"] });
  f.submit(f.next().job, "One message.");
  let r;
  for (let i = 0; i < 3; i++) r = f.submit(f.next().job, "Miracle.");
  assert.match(r.next, /person/);
  assert.equal(f.next(), undefined);
  const id = f.units().find((u) => u.status === "stuck").id;
  assert.throws(() => f.approve(id), /stuck/);
  f.back(id, "Say what it does for dry skin.");
  const j = f.next();
  assert.equal(j.station, "write");
  assert.deepEqual(j.fix, [{ rule: "person", says: "Say what it does for dry skin." }]);
});

test("a person approves: the file is written, only once it follows today's rules", () => {
  const f = shop();
  f.add("Tagescreme für dich ../..", "For dry skin.", { channels: ["ad"] });
  work(f);
  const id = f.units().find((u) => u.channel).id;
  assert.match(id, /^[a-z0-9-]+\/ad$/);
  f.config.brand.facts = [{ fact: "It costs €39.", source: "new list" }];
  assert.throws(() => f.approve(id), /€29/);
  f.config.brand.facts = [{ fact: "It costs €29.", source: "list" }];
  const file = f.approve(id);
  assert.ok(file.startsWith(join(f.dir, "content")));
  assert.equal(readFileSync(file, "utf8"), GOOD + "\n");
  assert.throws(() => f.approve(id), /approved/);
  assert.throws(() => f.drop(id), /approved/);
});

test("change it once: a new price finds every wrong piece and sends it back", () => {
  const f = shop();
  f.add("Day cream", "For dry skin.");
  work(f);
  for (const u of f.units().filter((x) => x.channel)) f.approve(u.id);
  assert.deepEqual(f.recheck(), []);
  f.config.brand.facts = [{ fact: "The day cream costs €32 for 50 ml.", source: "price list, March" }];
  assert.equal(f.recheck().length, 2);
  assert.equal(f.status().approved, 2, "looking changes nothing");
  f.recheck({ reopen: true });
  const jobs = work(f, () => GOOD.replace("29", "32"));
  assert.deepEqual(jobs.map((j) => j.station), ["edit", "edit"]);
  assert.equal(jobs[0].fix[0].found, "€29");
  assert.equal(f.status().waiting, 2);
  assert.deepEqual(f.recheck(), []);
});

test("--learn: a person's correction reaches every later piece", () => {
  const f = shop();
  f.add("Day cream", "For dry skin.", { channels: ["ad"] });
  work(f);
  f.back(f.units().find((u) => u.channel).id, "Start with the skin, not with the price.", { learn: true });
  f.add("Night cream", "For dry skin.", { channels: ["email"] });
  f.submit(f.next().job, GOOD); // the piece that came back is further along
  assert.ok(f.next().lessons.some((l) => l.includes("Start with the skin")));
});

test("a claim runs out, two branches merge, and a brief with an unknown number warns", () => {
  const f = shop();
  assert.match(f.add("Day cream", "For dry skin, now €19.", { channels: ["ad"] }).warning, /€19/);
  const j = f.next();
  assert.equal(f.next(), undefined);
  const lines = readFileSync(f.file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const claim = lines.find((l) => l.type === "claim");
  claim.at = new Date(Date.now() - 31 * 60_000).toISOString();
  lines[0].at = new Date(Date.now() - 32 * 60_000).toISOString();
  writeFileSync(f.file, lines.reverse().map((l) => JSON.stringify(l)).join("\n") + "\n");
  assert.equal(f.next().job, j.job, "order in the file does not matter, an old claim is free again");
  assert.throws(() => f.add("x", "y", { channels: ["constructor"] }), /Unknown channel/);
});

test("factory.json: a mistake is named", () => {
  assert.throws(() => shop((c) => { c.brand.facts = [{ fact: "€29" }]; }), /source/);
  assert.throws(() => shop((c) => { c.channels = { "../x": { format: "" } }; }), /channel/);
  assert.throws(() => shop((c) => { c.stations = c.stations.slice(0, 1); }), /per piece/);
  const dir = mkdtempSync(join(tmpdir(), "allbound-factory-"));
  assert.equal(initFactory(dir), true);
  assert.equal(initFactory(dir), false);
  assert.ok(readFactory(join(dir, "factory.json")));
});

test("MCP: agents get jobs and submit without a project config; there is no approve tool", async () => {
  const f = shop();
  const config = join(f.dir, "allbound.config.json");
  const call = async (name, args = {}) => { const r = (await handleWithoutProject({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, config)).result; return r.isError ? r : JSON.parse(r.content[0].text); };
  const names = handleWithoutProject({ jsonrpc: "2.0", id: 1, method: "tools/list" }, config).result.tools.map((t) => t.name);
  assert.deepEqual(names.filter((n) => n.startsWith("factory_")), ["factory_next", "factory_submit", "factory_status"]);
  assert.ok(!handleMcp(undefined, { jsonrpc: "2.0", id: 1, method: "tools/list" }).result.tools.some((t) => t.name.startsWith("factory_")));
  f.add("Day cream", "For dry skin.", { channels: ["ad"] });
  const j = await call("factory_next", { agent: "planner" });
  assert.equal((await call("factory_submit", { job: j.job, text: "One message." })).pass, true);
  assert.equal((await call("factory_status")).open, 1);
  assert.equal((await call("factory_submit", { job: j.job, text: "again" })).isError, true);
  assert.equal((await call("audit")).isError, true);
});

test("CLI: from an empty folder to an approved file", () => {
  const dir = mkdtempSync(join(tmpdir(), "allbound-factory-"));
  const run = (...a) => execFileSync(process.execPath, [CLI, "factory", ...a], { cwd: dir, encoding: "utf8" });
  assert.match(spawnSync(process.execPath, [CLI, "factory", "status"], { cwd: dir, encoding: "utf8" }).stderr, /factory init/);
  run("init");
  writeFileSync(join(dir, "brief.md"), "A day cream for dry skin.");
  writeFileSync(join(dir, "bad.md"), "A miracle for €5.");
  writeFileSync(join(dir, "good.md"), "Day cream, €29. Take a look.");
  run("add", "--q", "Day cream", "--brief", "brief.md", "--channel", "ad");
  const bad = spawnSync(process.execPath, [CLI, "factory", "submit", JSON.parse(run("next")).job, "--file", "bad.md"], { cwd: dir, encoding: "utf8" });
  assert.equal(bad.status, 1);
  for (let j; (j = JSON.parse(run("next")).job); ) run("submit", j, "--file", "good.md");
  const id = JSON.parse(run("status", "--json")).pieces[0].id;
  assert.match(run("status"), /waiting/);
  run("approve", id);
  assert.ok(existsSync(join(dir, "content", `${id}.md`)));
  assert.match(run("recheck"), /still follows/);
  assert.match(run("check", "--file", "good.md", "--channel", "ad"), /Follows/);
});

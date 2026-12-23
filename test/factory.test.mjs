import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, factId, Factory, FACTORY_TEMPLATE, handleMcp, initFactory, numbers, readFactory } from "../dist/index.js";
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
/* a reviewer who finds the first fact behind every number and no other claim */
const review = (j) => j.sentences.map((s, i) => `${i + 1} ${/\d/.test(s.replace(/^\d+ /, "")) ? `fact ${j.facts[0].split(" ")[0]}` : "no claim"}`).join("\n");
/* one agent does what is open until nothing is */
function work(f, write = () => GOOD) {
  const seen = [];
  for (let j; (j = f.next()); ) { seen.push(j); f.submit(j.job, j.sentences ? review(j) : write(j)); }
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
  work(f);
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
  f.config.brand.facts = [{ fact: "The day cream costs €29 for 50 ml.", source: "list" }];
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
  assert.deepEqual(jobs.map((j) => j.station), ["edit", "review", "edit", "review"], "back to who writes, then reviewed again");
  assert.equal(jobs[0].fix[0].found, "€29");
  assert.equal(jobs[0].fix.length, 1, "the wrong number is named once, not again as a claim");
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

/* a piece that has reached the reviewer */
function atReview(text, change) {
  const f = shop(change);
  f.add("Day cream", "For dry skin.", { channels: ["ad"] });
  f.submit(f.next().job, "One message.");
  f.submit(f.next().job, text);
  f.submit(f.next().job, text);
  return { f, j: f.next(), id: f.units().find((u) => u.channel).id };
}

test("reviewer: gets the sentences and the facts, not the brief, and has to answer every one", () => {
  const { f, j } = atReview("The best cream for dry skin.\n1. It costs €29.\nTake a look.");
  assert.equal(j.station, "review");
  assert.deepEqual(j.sentences, ["1 The best cream for dry skin.", "2 It costs €29.", "3 Take a look."]);
  assert.equal(j.brief ?? j.plan ?? j.rules, undefined, "a brief is not proof");
  const id = factId(f.config.brand.facts[0]);
  assert.equal(j.facts[0], `${id} The day cream costs €29 for 50 ml. (source: price list)`);
  const no = (answer, why) => assert.throws(() => f.submit(j.job, answer), why);
  no("Looks good to me.", /sentence number/);
  no("1 no claim\n2 no claim\n3 no claim", /2: €29 is a claim/);
  no(`1 no claim\n2 fact ${id}`, /No answer for 3/);
  no(`1 fact abcdef\n2 fact ${id}\n3 no claim`, /no fact abcdef/);
  no(`1 fine\n2 fact ${id}\n3 no claim`, /1: answer/);
  no(`1 open: no\n2 fact ${id}\n3 no claim`, /without a reason/);
  no(`1 no claim\n1 no claim\n2 fact ${id}\n3 no claim`, /twice/);
  no(`1 no claim\n2 fact ${id}\n3 no claim\n4 no claim`, /1 to 3/);
  assert.equal(f.units().find((u) => u.channel).seq, 2, "a refused review leaves no trace");
  const r = f.submit(j.job, `1 open: no fact compares it with other creams\n2: fact ${id}\n3 no claim`);
  assert.equal(r.pass, false);
  assert.match(r.next, /1 open claim. Back to edit, then a new review, 2 of 3/);
  const again = f.next();
  assert.equal(again.station, "edit");
  assert.deepEqual(again.fix.map((x) => [x.rule, x.found]), [["claim", "The best cream for dry skin."]]);
  f.submit(again.job, GOOD);
  assert.equal(f.next().station, "review", "a corrected text is reviewed again");
  assert.deepEqual(f.stats().sent_back_for, [{ what: "claim", times: 1 }]);
  assert.deepEqual(f.stats().stations.at(-1), { station: "review", drafts: 1, first_pass: 0 });
});

test("reviewer: a number has to be in the fact that is named, not just in some fact", () => {
  const { f, j } = atReview("Night cream for €29.", (c) => { c.brand.facts.push({ fact: "The night cream costs €35.", source: "price list" }); });
  const [day, night] = f.config.brand.facts.map(factId);
  assert.throws(() => f.submit(j.job, `1 fact ${night}`), /€29 is not in the fact you named/);
  assert.equal(f.submit(j.job, `1 fact ${night}, ${day}`).pass, true, "which product it belongs to is the reviewer's judgement");
});

test("reviewer stops after three rounds; a person adds the fact or answers for the claim", () => {
  const stuck = () => {
    const x = atReview("Gentle on dry skin.");
    let r = x.f.submit(x.j.job, "1 open: no test or source says gentle");
    for (let i = 0; i < 2; i++) {
      x.f.submit(x.f.next().job, "Gentle on dry skin.");
      r = x.f.submit(x.f.next().job, "1 open: no test or source says gentle");
    }
    assert.match(r.next, /after 3 reviews/);
    assert.equal(x.f.next(), undefined);
    return x;
  };
  const a = stuck();
  assert.throws(() => a.f.approve(a.id), /open claims[^]*--anyway/);
  a.f.config.brand.facts.push({ fact: "Tested gentle on dry skin.", source: "test report, May" });
  a.f.back(a.id, "The test report is in the facts now.", { station: "review" });
  const j = a.f.next();
  assert.equal(j.station, "review");
  assert.equal(a.f.submit(j.job, `1 fact ${factId(a.f.config.brand.facts[1])}`).pass, true);
  assert.ok(existsSync(a.f.approve(a.id)));

  const b = stuck();
  b.f.config.brand.never = ["gentle"];
  assert.throws(() => b.f.approve(b.id, "person", { anyway: true }), /never list/, "a person overrules the reviewer, not the rules");
  b.f.config.brand.never = [];
  assert.ok(existsSync(b.f.approve(b.id, "person", { anyway: true })));
  const w = atReview("Miracle.", (c) => { c.brand.never = []; });
  assert.throws(() => w.f.approve(w.id, "person", { anyway: true }), /not waiting/, "nobody skips the review itself");
});

test("a fact without a number changes: the claim that stood on it is found", () => {
  const { f, j, id } = atReview("Made in Berlin.", (c) => { c.brand.facts.push({ fact: "We make it in Berlin.", source: "founder" }); });
  f.submit(j.job, `1 fact ${factId(f.config.brand.facts[1])}`);
  assert.deepEqual(f.recheck(), []);
  f.config.brand.facts[1] = { fact: "We make it in Hamburg.", source: "founder" };
  assert.throws(() => f.approve(id), /no longer in the facts/);
  assert.equal(f.recheck({ reopen: true })[0].findings[0].rule, "claim");
  const e = f.next();
  assert.equal(e.station, "review", "the text may still be right: reviewed first");
  assert.match(e.fix[0].says, /We make it in Berlin/);
  assert.match(f.submit(e.job, "1 open: the fact says Hamburg now").next, /Back to edit/);
});

test("a line without a reviewer works as before, and a reviewer needs a writer before it", () => {
  const f = shop((c) => { c.stations = c.stations.filter((s) => !s.review); });
  f.add("Day cream", "For dry skin.", { channels: ["ad"] });
  assert.deepEqual(work(f).map((j) => j.station), ["plan", "write", "edit"]);
  assert.equal(f.status().waiting, 1);
  assert.throws(() => shop((c) => { c.stations = [c.stations[0], c.stations[3], c.stations[1]]; }), /has to come before/);
  assert.throws(() => f.back(f.units()[1].id, "x", { station: "review" }), /Station is one of/);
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
  for (let j; (j = JSON.parse(run("next"))).job; ) {
    if (j.sentences) writeFileSync(join(dir, "review.md"), review(j));
    run("submit", j.job, "--file", j.sentences ? "review.md" : "good.md");
  }
  const id = JSON.parse(run("status", "--json")).pieces[0].id;
  assert.match(run("status"), /waiting/);
  assert.match(run("show", id), /where that comes from:\n  “Day cream, €29.”\n      Example: the day cream costs €29 for 50 ml. \(price list, January\)/);
  run("approve", id);
  assert.ok(existsSync(join(dir, "content", `${id}.md`)));
  assert.match(run("recheck"), /still follows/);
  assert.match(run("check", "--file", "good.md", "--channel", "ad"), /Follows/);
});

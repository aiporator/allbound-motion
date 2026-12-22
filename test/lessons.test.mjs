import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { exampleProject, Q2_COST } from "./helpers.mjs";
import { Project, handleMcp, lessonItems, lessonStats, recall, doctor } from "../dist/index.js";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = promisify(execFile);
const cli = (args) => run(process.execPath, [CLI, ...args]).then((r) => ({ ...r, code: 0 }), (e) => ({ stdout: e.stdout, stderr: e.stderr, code: e.code }));
const tool = (p, name, args = {}) => {
  const r = handleMcp(p, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, "test").result;
  return { error: Boolean(r.isError), text: r.content[0].text, json: () => JSON.parse(r.content[0].text) };
};

test("lessons: agents only draft, a person approves, agents see approved ones", async () => {
  const cfg = exampleProject();
  const p = new Project(cfg);
  const d = tool(p, "propose_lesson", { content: "Mid-size SaaS books after LinkedIn, not after email", context: "Q3 meetings" }).json();
  assert.equal(d.status, "draft");
  const empty = tool(p, "list_lessons").json();
  assert.deepEqual([empty.approved, empty.drafts, empty.held_back], [[], 1, 0]);
  assert.match(empty.precedence, /win over lessons/);
  assert.equal(tool(p, "propose_lesson", { content: "mid-size saas books after linkedin, not after email" }).json().id, d.id, "the same lesson twice is one lesson");
  assert.equal(lessonItems(p.lessons.all()).length, 0, "drafts never reach memory");

  const mail = tool(p, "propose_lesson", { content: "Ask jane@acme.com for the intro" });
  assert.ok(mail.error && /email/.test(mail.text), "no personal data in lessons");

  const ok = await cli(["lessons", "approve", d.id, "--config", cfg]);
  assert.equal(ok.code, 0);
  const seen = tool(new Project(cfg), "list_lessons").json();
  assert.equal(seen.approved[0].content, "Mid-size SaaS books after LinkedIn, not after email");
  assert.equal(seen.drafts, 0);
  assert.equal((await cli(["lessons", "approve", d.id, "--config", cfg])).code, 2, "decided once");

  const r = tool(p, "propose_lesson", { content: "Cold email works for fintech" }).json();
  await cli(["lessons", "reject", r.id, "--config", cfg]);
  assert.equal(tool(new Project(cfg), "propose_lesson", { content: "Cold email works for fintech" }).json().status, "rejected");
  assert.equal(lessonItems(new Project(cfg).lessons.all()).length, 1);
});

test("guard: a sharply smaller export stops data commands until fixed or accepted", async () => {
  const cfg = exampleProject();
  assert.equal((await cli(["audit", "--config", cfg])).code, 0);
  const counts = JSON.parse(readFileSync(join(dirname(cfg), ".allbound", "sources.json"), "utf8")).rows;
  assert.ok(counts.touches > 40, "baseline kept after a clean run");

  const file = join(dirname(cfg), "data", "touches.csv");
  const full = readFileSync(file, "utf8");
  writeFileSync(file, full.split("\n").slice(0, 4).join("\n") + "\n"); // header + 3 rows

  const stopped = await cli(["accounts", "--config", cfg]);
  assert.equal(stopped.code, 1);
  assert.match(stopped.stderr, /data\/touches\.csv has 3 rows; the last run had \d+/);
  assert.match(stopped.stderr, /--accept-drop/);
  assert.equal((await cli(["describe", "--config", cfg])).code, 0, "reading the ontology still works");

  const doc = await cli(["doctor", "--config", cfg, "--json"]);
  assert.equal(doc.code, 1);
  assert.ok(JSON.parse(doc.stdout).checks.some((c) => c.status === "fail" && /shrank from \d+ to 3 rows/.test(c.label)));

  const p = new Project(cfg);
  assert.ok(tool(p, "rank_accounts").error, "agents cannot read a partial export");
  assert.ok(tool(p, "query_slice", Q2_COST).error);
  assert.ok(!tool(p, "describe_ontology").error);

  assert.equal((await cli(["accounts", "--accept-drop", "--config", cfg])).code, 0);
  assert.equal((await cli(["accounts", "--config", cfg])).code, 0, "the accepted size is the new baseline");

  writeFileSync(file, full);
  assert.equal((await cli(["audit", "--config", cfg])).code, 0, "growth never stops anything");
});

const hasGit = await run("git", ["--version"]).then(() => true, () => false);

test("team: two branches approve lessons and log questions, and git merges them without conflicts", { skip: !hasGit }, async () => {
  const { init, GITATTRIBUTES } = await import("../dist/index.js");
  const cfg = exampleProject();
  const dir = dirname(cfg);
  init(dir);
  assert.ok(readFileSync(join(dir, ".gitattributes"), "utf8").includes(".allbound/*.jsonl merge=union"));
  assert.equal(GITATTRIBUTES[1], ".allbound/*.jsonl merge=union");
  assert.ok(readFileSync(join(dir, ".gitignore"), "utf8").includes(".allbound/sources.json"));
  const p = new Project(cfg);
  const a = tool(p, "propose_lesson", { content: "Events book manufacturing" }).json().id;
  const b = tool(p, "propose_lesson", { content: "Cold email books fintech" }).json().id;
  const git = (...args) => run("git", ["-C", dir, "-c", "user.email=t@example.com", "-c", "user.name=t", ...args]);
  await git("init", "-q", "-b", "main");
  await git("add", "-A");
  await git("commit", "-qm", "base");
  for (const [branch, id, verb] of [["anna", a, "approve"], ["ben", b, "reject"]]) {
    await git("checkout", "-q", "-b", branch, "main");
    assert.equal((await cli(["lessons", verb, id, "--config", cfg])).code, 0);
    tool(new Project(cfg), "query_slice", { ...Q2_COST, question: `asked by ${branch}` });
    await git("add", "-A");
    await git("commit", "-qm", branch);
  }
  await git("merge", "-q", "--no-edit", "anna"); // on ben
  const after = new Project(cfg);
  assert.deepEqual(after.lessons.all().map((l) => [l.id, l.status]), [[a, "approved"], [b, "rejected"]]);
  const asked = after.trajectories().map((t) => t.query.question);
  assert.ok(asked.includes("asked by anna") && asked.includes("asked by ben"));
});

test("lessons 0.6: typed, sourced and weighted; weak or self-promoted lessons are refused", () => {
  const cfg = exampleProject();
  const p = new Project(cfg);
  const weak = tool(p, "propose_lesson", { content: "Events might work for retail", confidence: 0.3 });
  assert.ok(weak.error && /evidence/.test(weak.text), "below 0.5 nothing is proposed");
  assert.ok(tool(p, "propose_lesson", { content: "Retail answers email", source: "correction" }).error, "corrections come from people");
  const sure = tool(p, "propose_lesson", { content: "Retail books after events, then a LinkedIn message", kind: "playbook", source: "outcome", confidence: 0.95 }).json();
  const l = p.lessons.all().find((x) => x.id === sure.id);
  assert.deepEqual([l.kind, l.source, l.confidence], ["playbook", "outcome", 0.8], "an agent's own estimate is capped");

  /* lines written before 0.6 read with defaults */
  const file = join(dirname(cfg), ".allbound", "lessons.jsonl");
  writeFileSync(file, readFileSync(file, "utf8") + JSON.stringify({ id: "old00001", at: "2026-12-01T00:00:00.000Z", by: "person", content: "Insurance buys after a referral", status: "approved", decided_at: "2026-12-01T00:00:00.000Z" }) + "\n");
  const old = new Project(cfg).lessons.all().find((x) => x.id === "old00001");
  assert.deepEqual([old.kind, old.source, old.confidence], ["rule", "explicit", 0.9]);
  assert.ok(lessonItems(new Project(cfg).lessons.all())[0].tags.includes("rule"));
});

test("lessons 0.6: recall serves what fits the work first, within a budget", () => {
  const p = new Project(exampleProject());
  for (const [q, conf] of [["Fintech books after a LinkedIn message, not after cold email", 0.9], ["Keep subject lines to three words", 0.7], ["Pricing replies name no number; offer the 20-minute call", 0.6]]) p.lessons.add(q, { by: "person", approved: true, confidence: conf });
  const email = tool(p, "list_lessons", { topic: "cold email to fintech" }).json();
  assert.match(email.approved[0].content, /^Fintech/);
  assert.equal(email.matched, 1);
  const price = tool(p, "list_lessons", { topic: "pricing reply" }).json();
  assert.match(price.approved[0].content, /^Pricing/, "the topic outranks confidence");
  const small = tool(p, "list_lessons", { max_chars: 70 }).json();
  assert.equal(small.approved.length, 1);
  assert.equal(small.held_back, 2, "the budget holds back the rest and says so");
  assert.equal(tool(p, "list_lessons", { min_confidence: 0.8 }).json().approved.length, 1);
});

test("lessons 0.6: corrections, the repeat count, and contradictions", async () => {
  const cfg = exampleProject();
  const p = new Project(cfg);
  const d = tool(p, "propose_lesson", { content: "Open every email with a summary of the company" }).json();
  const fix = "Never open an email with a summary of the lead's own business";
  const fixed = await cli(["lessons", "reject", d.id, "--fix", fix, "--config", cfg]);
  assert.equal(fixed.code, 0, fixed.stderr);
  let all = new Project(cfg).lessons.all();
  assert.equal(all.find((l) => l.id === d.id).status, "rejected");
  const c = all.find((l) => l.source === "correction");
  assert.deepEqual([c.content, c.replaces, c.confidence], [fix, d.id, 0.9]);
  assert.deepEqual([lessonStats(all).corrections, lessonStats(all).repeated.length], [1, 0], "replacing a wrong draft is not a repeat");

  const again = await cli(["lessons", "add", "--q", "Never open an email with a summary of their own business", "--correction", "--config", cfg]);
  assert.match(again.stdout, /repeated correction/);
  all = new Project(cfg).lessons.all();
  const st = lessonStats(all);
  assert.deepEqual([st.corrections, st.repeated.length], [2, 1]);
  assert.equal((await cli(["lessons", "add", "--q", fix, "--correction", "--config", cfg])).code, 0);
  assert.equal(lessonStats(new Project(cfg).lessons.all()).repeated.length, 2, "the same words again count again");
  assert.equal(recall(new Project(cfg).lessons.all()).lessons.filter((l) => l.content === fix).length, 1, "served once");

  const q = new Project(cfg);
  q.lessons.add("Cold email works for fintech founders", { by: "person", approved: true });
  q.lessons.add("Cold email does not work for fintech founders", { by: "person", approved: true });
  assert.equal(lessonStats(q.lessons.all()).conflicts.length, 1);
  const doc = doctor(cfg);
  assert.ok(doc.checks.some((x) => x.status === "warn" && /may contradict/.test(x.label)));
  assert.ok(doc.checks.some((x) => x.status === "ok" && /^Lessons: \d+ approved/.test(x.label) && /given again/.test(x.detail)));
});

test("lessons 0.6: promote proposes only clear outcomes, as drafts, once", async () => {
  const cfg = exampleProject();
  const data = join(dirname(cfg), "data");
  const ids = Array.from({ length: 12 }, (_, i) => `acc_${String(i + 1).padStart(2, "0")}`);
  writeFileSync(join(data, "accounts.csv"), "account_id,company_name,website,industry,headcount,owner\n" + ids.map((id, i) => `${id},Firm ${i},f${i}.example,Fintech,200,lena`).join("\n") + "\n");
  writeFileSync(join(data, "touches.csv"), "id,account_id,channel,date\n" + ids.map((id, i) => `t${i},${id},${i < 6 ? "linkedin_dm" : "email"},2026-05-01`).join("\n") + "\n");
  writeFileSync(join(data, "meetings.csv"), "id,account_id,date,source\n" + ["acc_01", "acc_02", "acc_03"].map((id, i) => `m${i},${id},2026-05-10,linkedin_dm`).join("\n") + "\n");

  const dry = JSON.parse((await cli(["lessons", "promote", "--json", "--config", cfg])).stdout);
  assert.equal(dry.candidates.length, 2, "the segment and all accounts");
  assert.match(dry.candidates.find((x) => x.key === "outcome:fintech:linkedin_dm>email").content, /In Fintech, accounts booked meetings after linkedin_dm \(3 of 6\) and none after email \(0 of 6\)/);
  assert.equal(new Project(cfg).lessons.all().length, 0, "a dry run writes nothing");
  assert.equal(JSON.parse((await cli(["lessons", "promote", "--min", "7", "--json", "--config", cfg])).stdout).candidates.length, 0, "thin evidence proposes nothing");

  assert.equal((await cli(["lessons", "promote", "--write", "--config", cfg])).code, 0);
  const drafts = new Project(cfg).lessons.all();
  assert.deepEqual(drafts.map((l) => [l.status, l.kind, l.source, l.confidence]), [["draft", "playbook", "outcome", 0.6], ["draft", "playbook", "outcome", 0.6]]);
  await cli(["lessons", "reject", drafts[0].id, "--config", cfg]);
  const again = JSON.parse((await cli(["lessons", "promote", "--json", "--config", cfg])).stdout);
  assert.deepEqual([again.candidates.length, again.already_seen], [0, 2], "a rejected outcome is never proposed again");
});

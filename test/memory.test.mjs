import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { exampleProject, Q2_COST } from "./helpers.mjs";
import { Project, outcomeItems, missItems, learningsMarkdown } from "../dist/index.js";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = promisify(execFile);

/* a stand-in for the Hindsight HTTP API: records what it is sent */
function fakeHindsight() {
  const calls = [];
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const json = body ? JSON.parse(body) : undefined;
      calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: json });
      res.setHeader("content-type", "application/json");
      if (req.url === "/health") return res.end(JSON.stringify({ status: "healthy" }));
      if (req.url.endsWith("/memories/recall")) return res.end(JSON.stringify({ results: [{ id: "f1", text: "Acme booked after LinkedIn", type: "world" }] }));
      if (req.url.endsWith("/reflect")) return res.end(JSON.stringify({ text: `Answer to: ${json.query}`, abstained: false }));
      if (req.url.endsWith("/memories")) return res.end(JSON.stringify({ success: true, items_count: json.items.length }));
      res.statusCode = 404;
      res.end("{}");
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${srv.address().port}`, calls, close: () => srv.close() })));
}

function withMemory(url) {
  const cfg = exampleProject();
  const c = JSON.parse(readFileSync(cfg, "utf8"));
  c.memory = { url, bank: "test-bank" };
  writeFileSync(cfg, JSON.stringify(c));
  return cfg;
}

test("memory: outcome facts carry accounts and channels, never contact people", () => {
  const p = new Project(exampleProject());
  const items = outcomeItems(p.ontology, p.store);
  assert.ok(items.length > 0);
  assert.ok(items.every((x) => x.document_id.startsWith("account-") && x.content.startsWith("Account ")));
  const contacts = p.store.rows(p.ontology, "Contact");
  const all = items.map((x) => x.content).join("\n");
  for (const c of contacts) {
    if (c.email) assert.ok(!all.includes(String(c.email)), "no emails");
    if (c.name) assert.ok(!all.includes(String(c.name)), "no contact names");
  }
  assert.deepEqual(outcomeItems(p.ontology, p.store).map((x) => x.document_id), items.map((x) => x.document_id), "stable ids, so a re-sync upserts");
  p.ask(Q2_COST, "test");
  const m = missItems(p.trajectories());
  assert.equal(m.length, 1);
  assert.match(m[0].content, /could not answer: missing/);
  assert.match(learningsMarkdown("b", [{ question: "Q?", answer: "", abstained: true }]), /Not enough evidence yet/);
});

test("memory: cli sync, recall, reflect, learnings against a Hindsight server", async () => {
  const h = await fakeHindsight();
  try {
    const cfg = withMemory(h.url);
    const env = { ...process.env, HINDSIGHT_API_KEY: "k-test" };
    delete env.HINDSIGHT_URL;
    delete env.HINDSIGHT_BANK;
    const st = await run(process.execPath, [CLI, "memory", "status", "--config", cfg], { env });
    assert.match(st.stdout, /bank test-bank · API key set/);
    await run(process.execPath, [CLI, "lessons", "add", "--q", "Fintech books after a call, not after email", "--config", cfg], { env });
    const sync = await run(process.execPath, [CLI, "memory", "sync", "--config", cfg, "--json"], { env });
    const n = JSON.parse(sync.stdout);
    assert.equal(n.lessons, 1);
    const retained = h.calls.filter((c) => c.url === "/v1/default/banks/test-bank/memories");
    assert.equal(retained.reduce((s, c) => s + c.body.items.length, 0), n.outcomes + n.misses + n.lessons);
    assert.ok(retained.flatMap((c) => c.body.items).some((x) => x.document_id?.startsWith("lesson-") && x.tags.includes("approved")));
    assert.ok(retained.every((c) => c.body.async === true && c.auth === "Bearer k-test"));
    const rc = await run(process.execPath, [CLI, "memory", "recall", "--q", "LinkedIn", "--config", cfg], { env });
    assert.match(rc.stdout, /Acme booked after LinkedIn/);
    const out = cfg.replace("allbound.config.json", "LEARNINGS.md");
    await run(process.execPath, [CLI, "memory", "learnings", "--out", out, "--config", cfg], { env });
    const md = readFileSync(out, "utf8");
    assert.equal((md.match(/^## /gm) ?? []).length, 4);
    assert.match(md, /Answer to: Which channels/);
  } finally {
    h.close();
  }
});

test("memory: mcp lists the memory tools only when configured, retains misses, never draft lessons", async () => {
  const h = await fakeHindsight();
  const child = spawn(process.execPath, [CLI, "mcp", "--config", withMemory(h.url)], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, HINDSIGHT_URL: "" } });
  let buf = "";
  const waiting = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) { const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(msg.id)?.(msg); }
  });
  let id = 0;
  const call = (method, params) => new Promise((ok) => { const n = ++id; waiting.set(n, ok); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
  try {
    const tools = (await call("tools/list")).result.tools.map((t) => t.name);
    assert.deepEqual(tools.slice(-2), ["recall_memory", "reflect_memory"]);
    await call("tools/call", { name: "query_slice", arguments: Q2_COST });
    const r = await call("tools/call", { name: "reflect_memory", arguments: { query: "What works for SaaS?" } });
    assert.equal(JSON.parse(r.result.content[0].text).text, "Answer to: What works for SaaS?");
    const k = await call("tools/call", { name: "propose_lesson", arguments: { content: "Mid-size SaaS replies to LinkedIn first" } });
    assert.equal(JSON.parse(k.result.content[0].text).status, "draft");
    const sent = h.calls.filter((c) => c.url.endsWith("/memories")).flatMap((c) => c.body.items.map((x) => x.tags?.[1]));
    assert.ok(sent.includes("miss"));
    assert.ok(!sent.includes("lesson"), "a draft never reaches memory");
  } finally {
    child.kill();
    h.close();
  }
});

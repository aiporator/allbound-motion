import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { exampleProject, Q2_COST } from "./helpers.mjs";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

function session(config, { cli = CLI, ...opts } = {}) {
  const child = spawn(process.execPath, [cli, "mcp", "--config", config], { stdio: ["pipe", "pipe", "inherit"], ...opts });
  let buf = "";
  const waiting = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiting.get(msg.id)?.(msg);
    }
  });
  let id = 0;
  return {
    call: (method, params) => new Promise((res) => { const n = ++id; waiting.set(n, res); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); }),
    notify: (method) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method }) + "\n"),
    close: () => child.kill(),
  };
}

test("mcp: handshake, tools, a logged miss, and read-only evolution", async () => {
  const s = session(exampleProject());
  try {
    const init = await s.call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } });
    assert.equal(init.result.serverInfo.name, "allbound-motion");
    s.notify("notifications/initialized");
    const tools = await s.call("tools/list");
    assert.deepEqual(tools.result.tools.map((t) => t.name), ["describe_ontology", "query_slice", "list_gaps", "propose_updates", "audit", "rank_accounts", "list_lessons", "propose_lesson"]);

    for (let i = 0; i < 2; i++) {
      const r = await s.call("tools/call", { name: "query_slice", arguments: Q2_COST });
      assert.equal(JSON.parse(r.result.content[0].text).ok, false);
    }
    const g = JSON.parse((await s.call("tools/call", { name: "list_gaps", arguments: {} })).result.content[0].text);
    assert.equal(g[0].count, 2);

    const plan = JSON.parse((await s.call("tools/call", { name: "propose_updates", arguments: {} })).result.content[0].text);
    assert.ok(plan.some((x) => x.evaluation?.accept));
    assert.ok(plan.every((x) => x.committed === undefined), "agents cannot commit");
    const d = JSON.parse((await s.call("tools/call", { name: "describe_ontology", arguments: {} })).result.content[0].text);
    assert.equal(d.version, 0);

    const bad = await s.call("nope");
    assert.equal(bad.error.code, -32601);
  } finally {
    s.close();
  }
});

test("mcp: starts without a project, says how to set one up, then opens it", async () => {
  const from = exampleProject();
  const dir = mkdtempSync(join(tmpdir(), "allbound-none-"));
  const s = session("./allbound.config.json", { cwd: tmpdir(), env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  const ask = () => s.call("tools/call", { name: "describe_ontology", arguments: {} });
  try {
    assert.equal((await s.call("initialize", {})).result.serverInfo.name, "allbound-motion");
    assert.equal((await s.call("tools/list")).result.tools.length, 8);
    const none = await ask();
    assert.equal(none.result.isError, true);
    assert.match(none.result.content[0].text, /not set up here yet[^]* init/);
    writeFileSync(join(dir, "allbound.config.json"), "{ not json");
    assert.match((await ask()).result.content[0].text, /could not open/);
    cpSync(dirname(from), dir, { recursive: true });
    assert.equal(JSON.parse((await ask()).result.content[0].text).version, 0);
  } finally { s.close(); }
});

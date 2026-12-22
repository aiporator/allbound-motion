import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VERSION } from "../dist/index.js";

const plugin = new URL("../plugin/", import.meta.url);
const read = (f) => readFileSync(new URL(f, plugin), "utf8");

test("plugin: same engine and version as the package, nothing fetched to run it", () => {
  assert.equal(JSON.parse(read(".claude-plugin/plugin.json")).version, VERSION);
  for (const f of readdirSync(new URL("dist/", plugin)))
    assert.equal(read(`dist/${f}`), readFileSync(new URL(`../dist/${f}`, import.meta.url), "utf8"), `${f}: run npm run build-plugin`);
  assert.equal(JSON.parse(read(".mcp.json")).mcpServers.allbound.command, "node");
  for (const s of readdirSync(new URL("skills/", plugin))) {
    const text = read(`skills/${s}/SKILL.md`);
    assert.ok(text.includes('node "${CLAUDE_PLUGIN_ROOT}/dist/cli.js"'), `${s} runs the bundled engine`);
    assert.doesNotMatch(text, /npx -y|\.tgz|npm install|--starter/, `${s} downloads nothing`);
  }
});

test("plugin: an installed copy sets up a folder and prints commands that work", () => {
  const home = join(mkdtempSync(join(tmpdir(), "allbound plugin ")), "allbound-motion");
  cpSync(plugin, home, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "allbound-team-"));
  const run = (...a) => execFileSync(process.execPath, [join(home, "dist/cli.js"), ...a], { cwd: dir, encoding: "utf8" });
  const said = run("init", "--site", "example.com");
  assert.ok(said.includes(`node "${join(home, "dist/cli.js")}" doctor`), said);
  cpSync(new URL("../examples/b2b-saas/data/", import.meta.url), join(dir, "exports"), { recursive: true });
  assert.match(run("doctor"), /The plugin has done this already/);
  assert.ok(JSON.parse(run("accounts", "--days", "30", "--json", "--now", "2026-07-01")).length >= 0);
});

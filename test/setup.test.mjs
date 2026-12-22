import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { doctor, init, STARTER_SOURCES } from "../dist/index.js";

const fresh = () => mkdtempSync(join(tmpdir(), "allbound-setup-"));

test("init lays out config, templates, exports and git rules", () => {
  const dir = fresh();
  const r = init(dir);
  assert.ok(r.created.includes("allbound.config.json"));
  for (const s of STARTER_SOURCES) {
    assert.equal(readFileSync(join(dir, "exports/templates", s.file), "utf8"), s.columns.join(",") + "\n");
    assert.ok(existsSync(join(dir, "exports", s.file)));
  }
  assert.match(readFileSync(join(dir, ".gitignore"), "utf8"), /exports\/\*\.csv/);
  const cfg = JSON.parse(readFileSync(join(dir, "allbound.config.json"), "utf8"));
  assert.equal(cfg.sources.length, STARTER_SOURCES.length);
});

test("init never overwrites what is there", () => {
  const dir = fresh();
  writeFileSync(join(dir, "allbound.config.json"), '{"sources":[]}\n');
  const r = init(dir);
  assert.ok(r.skipped.includes("allbound.config.json"));
  assert.equal(readFileSync(join(dir, "allbound.config.json"), "utf8"), '{"sources":[]}\n');
  const again = init(dir);
  assert.equal(again.created.filter((f) => f.startsWith("exports/")).length, 0);
});

test("doctor without a config fails with the fix", () => {
  const r = doctor(join(fresh(), "allbound.config.json"));
  assert.equal(r.ok, false);
  const c = r.checks.find((x) => x.status === "fail");
  assert.match(c.fix, /allbound-motion-[0-9.]+\.tgz init`/);
});

test("doctor on a fresh init: nothing ready, every file says where it comes from", () => {
  const dir = fresh();
  init(dir);
  const r = doctor(join(dir, "allbound.config.json"));
  assert.equal(r.ok, false);
  assert.equal(r.ready, 0);
  assert.equal(r.checks.filter((c) => /only a header row/.test(c.label)).length, STARTER_SOURCES.length);
  assert.ok(r.checks.every((c) => c.status !== "fail" || c.label.startsWith("Node")));
});

test("doctor with real exports: ready, audited in memory, nothing written", () => {
  const dir = fresh();
  init(dir);
  cpSync(new URL("../examples/b2b-saas/data/", import.meta.url), join(dir, "exports"), { recursive: true });
  const r = doctor(join(dir, "allbound.config.json"));
  assert.equal(r.ok, true);
  assert.equal(r.ready, STARTER_SOURCES.length);
  assert.equal(r.score, 56);
  assert.ok(r.next.some((n) => n.startsWith("Cost.channel")));
  assert.equal(existsSync(join(dir, ".allbound")), false, "doctor must not write state");
  assert.match(r.mcp, /claude mcp add allbound/);
});

test("doctor names a missing file and where to get it", () => {
  const dir = fresh();
  init(dir);
  cpSync(new URL("../examples/b2b-saas/data/accounts.csv", import.meta.url), join(dir, "exports/accounts.csv"));
  const cfg = JSON.parse(readFileSync(join(dir, "allbound.config.json"), "utf8"));
  cfg.sources.push({ name: "extra", path: "exports/nowhere.csv", entity: "Meeting" });
  writeFileSync(join(dir, "allbound.config.json"), JSON.stringify(cfg));
  const r = doctor(join(dir, "allbound.config.json"));
  const miss = r.checks.find((c) => c.label === "exports/nowhere.csv is missing");
  assert.ok(miss);
  assert.match(miss.fix, /CRM meetings/);
  assert.equal(r.ok, false);
});

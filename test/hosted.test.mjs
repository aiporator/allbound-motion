import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { handleHosted, HOSTED_TOOLS, MAX_ROWS } from "../dist/hosted.js";
import { VERSION } from "../dist/index.js";

const rpc = (method, params, id = 1) => handleHosted({ jsonrpc: "2.0", id, method, params }, VERSION);
const call = (name, args) => rpc("tools/call", { name, arguments: args }).result;
const sig = (account, type, date) => ({ account, type, date });

test("hosted: handshake, tools and annotations", () => {
  const init = rpc("initialize", { protocolVersion: "2025-03-26" }).result;
  assert.equal(init.protocolVersion, "2025-03-26");
  assert.equal(rpc("initialize", { protocolVersion: "1999-01-01" }).result.protocolVersion, "2025-06-18");
  assert.equal(handleHosted({ jsonrpc: "2.0", method: "notifications/initialized" }, VERSION), null);
  for (const t of rpc("tools/list").result.tools) {
    assert.ok(t.title && t.annotations.title && t.description);
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.inputSchema.additionalProperties, false);
  }
  assert.equal(rpc("nope").error.code, -32601);
  assert.equal(rpc("tools/call", { name: "toString" }).error.code, -32602);
  assert.equal(handleHosted([], VERSION).error.code, -32600);
});

test("hosted: ranks, merges spellings, lists touches and meetings", () => {
  const r = call("rank_accounts", {
    today: "2026-07-01",
    signals: [sig("Acme", "hiring", "2026-06-20"), sig("ACME", "pricing_page", "2026-06-28"), sig("Beta", "hiring", "2026-06-20"), sig("Beta", "funding", "2026-06-21"), sig("Old", "hiring", "2026-01-01"), sig("Old", "funding", "2026-01-02")],
    touches: [{ account: "acme", channel: "email", date: "2026-06-22" }], meetings: [{ account: "Beta", date: "2026-06-25" }], owners: [{ account: "Acme", owner: "Team A" }],
  });
  assert.equal(r.isError, false);
  const [a, b, ...rest] = r.structuredContent.accounts;
  assert.deepEqual([a.name, a.signals, a.owner, a.touched], ["Acme", 2, "Team A", ["email"]]);
  assert.match(a.next.outbound, /Already in a sequence/);
  assert.equal(b.name, "Beta");
  assert.match(b.next.outbound, /In conversation/);
  assert.equal(rest.length, 0);
});

test("hosted: cost per meeting, dry channels last, period respected", () => {
  const c = (channel, amount, date = "2026-06-01") => ({ channel, amount, date });
  const m = (channel) => ({ channel, date: "2026-06-10" });
  const r = call("compare_channels", { today: "2026-07-01", costs: [c("ads", 300), c("Ads", 100), c("events", 900), c("ads", 9999, "2020-01-01"), c("email", 50)], meetings: [m("ads"), m("ads"), m("email"), m("referral")] }).structuredContent.channels;
  assert.deepEqual(r.map((x) => [x.channel, x.spend, x.meetings, x.cost_per_meeting]), [["email", 50, 1, 50], ["ads", 400, 2, 200], ["referral", 0, 1, null], ["events", 900, 0, null]]);
});

test("hosted: segments compare with the rest and admit thin evidence", () => {
  const deal = (industry, wins, losses) => Array.from({ length: wins + losses }, (_, i) => ({ won: i < wins, amount: 100, traits: { Industry: industry } }));
  const r = call("compare_segments", { deals: [...deal("Logistics", 9, 6), ...deal("logistics", 1, 0), ...deal("Retail", 3, 17), ...deal("Law", 2, 0)] }).structuredContent;
  const by = Object.fromEntries(r.segments.map((s) => [s.value, s]));
  assert.deepEqual([r.deals, r.won], [38, 15]);
  assert.deepEqual([by.Logistics.deals, by.Logistics.won, by.Logistics.win_rate, by.Logistics.win_rate_others, by.Logistics.average_won, by.Logistics.evidence], [16, 10, 63, 23, 100, "clearly better"]);
  assert.equal(by.Retail.evidence, "clearly worse");
  assert.equal(by.Law.evidence, "too few deals");
  assert.match(call("compare_segments", { deals: deal("Law", 2, 0) }).content[0].text, /nothing to compare/);
  for (const traits of [{ contact: "eva@acme.example" }, {}, "x"]) assert.equal(call("compare_segments", { deals: [{ won: true, traits }] }).isError, true);
});

test("hosted: check_exports finds columns that are there and names what is missing", () => {
  const r = call("check_exports", { exports: [
    { kind: "accounts", columns: ["account_id", "company_name", "industry", "owner"] },
    { kind: "signals", columns: ["id", "account_id", "signal_type", "date"] },
    { kind: "costs", columns: ["id", "date", "channel", "amount_eur"] },
    { kind: "meetings", columns: ["id", "account_id", "date", "source"] },
    { kind: "revenue", columns: ["id", "account_id", "arr"] }] }).structuredContent;
  const by = Object.fromEntries(r.decisions.map((d) => [d.decision, d]));
  assert.equal(by["Which channel gets next month's budget?"].status, "ready");
  assert.equal(by["Which accounts should sales work this week?"].status, "ready");
  assert.deepEqual(by["Which channel created the revenue we closed?"].missing, ["a column in revenue with the id of the meeting"]);
  assert.ok(r.add_next.some((n) => n.add === "an export of touches"));
});

test("hosted: refuses people, bad dates, unknown and oversized input with a helpful message", () => {
  const bad = (name, args, re) => { const r = call(name, args); assert.equal(r.isError, true); assert.match(r.content[0].text, re); };
  bad("rank_accounts", { signals: [sig("eva@acme.example", "x", "2026-06-01")] }, /email address/);
  bad("rank_accounts", { signals: [sig("Acme", "x", "2026-02-31")] }, /signals\[0\]\.date/);
  bad("rank_accounts", {}, /signals is required/);
  bad("rank_accounts", { signals: [], contacts: [] }, /Unknown input: contacts/);
  bad("rank_accounts", { signals: Array(MAX_ROWS + 1).fill(sig("A", "x", "2026-06-01")) }, /at most 5000/);
  bad("compare_channels", { costs: [{ channel: "a", date: "2026-06-01", amount: -1 }], meetings: [] }, /amount/);
  bad("check_exports", { exports: [{ kind: "constructor", columns: ["a"] }] }, /kind must be one of/);
});

test("hosted: the example runs, and a full request stays fast", () => {
  assert.match(call("show_example").content[0].text, /made-up[^]*Nordlicht[^]*outbound: 1,200 spent, 6 meetings, 200 per meeting/);
  const t = Date.now();
  call("rank_accounts", { today: "2026-07-01", signals: Array.from({ length: MAX_ROWS }, () => sig("Acme", "x", "2026-06-20")) });
  assert.ok(Date.now() - t < 2000);
});

/* the directory takes plugins from organizations that are not verified only
   when they hold no program: text, JSON and images, and a remote server */
test("directory plugin: no program in it, points at the hosted server", () => {
  const dir = new URL("../directory/", import.meta.url);
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => statSync(new URL(f, dir)).isFile());
  for (const f of files) assert.match(f, /^(LICENSE|README\.md|\.mcp\.json|\.claude-plugin\/(plugin\.json|icon\.png)|skills\/[a-z-]+\/SKILL\.md)$/);
  const read = (f) => readFileSync(new URL(f, dir), "utf8");
  assert.match(JSON.parse(read(".claude-plugin/plugin.json")).version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(JSON.parse(read(".mcp.json")), { mcpServers: { allbound: { type: "http", url: "https://www.aiporate.com/api/allbound" } } });
  const text = files.filter((f) => f.endsWith(".md")).map(read).join("\n");
  assert.doesNotMatch(text, /```|\$[A-Z{]|\bnpx\b|\bnode\b|^#!/m);
  for (const t of HOSTED_TOOLS) assert.ok(text.includes(t.name), t.name);
});

test("skills: descriptions are quoted, so a colon does not break them", () => {
  for (const base of ["../skills/", "../plugin/skills/", "../directory/skills/"]) {
    const dir = new URL(base, import.meta.url);
    if (existsSync(dir)) for (const s of readdirSync(dir)) assert.match(readFileSync(new URL(`${s}/SKILL.md`, dir), "utf8"), /^description: ".*"$/m, s);
  }
});

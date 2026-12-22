import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkExports, checkSite, DIST_URL, doctor, ga4Places, init, invocation, scanHtml, siteChecks, tracking, VERSION } from "../dist/index.js";

const fresh = () => mkdtempSync(join(tmpdir(), "allbound-tracking-"));

const PAGE = `<!doctype html><html><head>
<script>gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});</script>
<script src="https://sst.example.com/gtm.js?id=GTM-AB12CD3"></script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC1234XYZ"></script>
<script>fbq('init', '123456789012345');</script><script src="https://connect.facebook.net/en_US/fbevents.js"></script>
<script>_linkedin_partner_id = "1234567";</script><script src="https://snap.licdn.com/li.lms-analytics/insight.min.js"></script>
<script id="Cookiebot" src="https://consent.cookiebot.com/uc.js"></script>
<script src="https://cdn.leadinfo.net/ping.js"></script>
</head><body>Hallo</body></html>`;

test("scanHtml finds tag manager, analytics, ad pixels, consent and visitor identification", () => {
  const s = scanHtml(PAGE);
  const ids = Object.fromEntries(s.tags.map((t) => [t.id, t.ids]));
  assert.deepEqual(ids.gtm, ["GTM-AB12CD3"]);
  assert.deepEqual(ids.ga4, ["G-ABC1234XYZ"]);
  assert.deepEqual(ids.meta, ["123456789012345"]);
  assert.deepEqual(ids.linkedin, ["1234567"]);
  assert.ok(ids.leadinfo);
  assert.deepEqual(s.consent, ["Cookiebot"]);
  assert.equal(s.consentMode, "v2");
  assert.equal(s.firstPartyGtm, "sst.example.com");
  assert.ok(siteChecks(s).every((c) => c.status === "ok"), JSON.stringify(siteChecks(s).filter((c) => c.status !== "ok")));
});

test("a G- id in plain text is not GA4; an empty page fails with the fix", () => {
  const s = scanHtml(`<p>Order "G-ABCDEF12" shipped</p>`);
  assert.equal(s.tags.length, 0);
  const c = siteChecks(s);
  const fail = c.find((x) => x.status === "fail");
  assert.match(fail.label, /No analytics and no tag manager/);
  assert.match(fail.fix, /analytics-tracking-automation/);
  assert.ok(!c.some((x) => /Consent banner/.test(x.label)), "no consent nagging when nothing tracks");
});

test("GTM without visible GA4 is a hint, not a failure; tracking without a banner is flagged", () => {
  const c = siteChecks(scanHtml(`<script src="https://www.googletagmanager.com/gtm.js?id=GTM-ZZ99ZZ9"></script>`));
  assert.ok(!c.some((x) => x.status === "fail"));
  assert.ok(c.some((x) => x.status === "warn" && /inside the GTM container/.test(x.detail ?? "")));
  assert.ok(c.some((x) => x.status === "warn" && /No consent banner/.test(x.label)));
  assert.ok(c.some((x) => /Consent Mode not visible/.test(x.label)));
});

test("checkSite uses the page it fetches and reports errors as failures", async () => {
  const ok = await checkSite("example.com", { fetchImpl: async (url) => new Response(PAGE, { status: 200 }) });
  assert.equal(ok.url, "https://example.com");
  assert.ok(ok.tags.length >= 5);
  const down = await checkSite("https://down.example", { fetchImpl: async () => { throw new Error("getaddrinfo ENOTFOUND"); } });
  assert.equal(down.checks[0].status, "fail");
  assert.match(down.checks[0].detail, /ENOTFOUND/);
  const notFound = await checkSite("x.example", { fetchImpl: async () => new Response("nope", { status: 404 }) });
  assert.match(notFound.checks[0].label, /HTTP 404/);
});

test("ga4Places knows the default mediums", () => {
  for (const m of ["cpc", "paid_social", "email", "social", "organic", "referral", "display", "(none)"]) assert.ok(ga4Places(m), m);
  for (const m of ["newsletter", "linkedin", "post"]) assert.ok(!ga4Places(m), m);
});

test("the example exports are clean", () => {
  const cfg = JSON.parse(readFileSync(new URL("../examples/b2b-saas/allbound.config.json", import.meta.url), "utf8"));
  const r = checkExports(cfg, new URL("../examples/b2b-saas/", import.meta.url).pathname);
  assert.ok(r.checks.length >= 4);
  assert.ok(r.checks.every((c) => c.status === "ok"), JSON.stringify(r.checks.filter((c) => c.status !== "ok")));
});

test("messy exports: spellings, spend without meetings, missing sources, unplaceable mediums", () => {
  const dir = fresh();
  init(dir);
  writeFileSync(join(dir, "exports/costs.csv"), "id,date,channel,amount\nc1,2026-11-02,LinkedIn Ads,1200\nc2,2026-11-03,Meta,800\nc3,2026-11-04,google_ads,500\n");
  writeFileSync(join(dir, "exports/meetings.csv"), "id,account_id,date,source\nm1,a1,2026-11-05,linkedin_ads\nm2,a2,2026-11-06,\nm3,a3,2026-11-07,google_ads\nm4,a4,2026-11-08,\n");
  writeFileSync(join(dir, "exports/touches.csv"), "id,account_id,channel,date,utm_medium\nt1,a1,linkedin_ads,2026-11-01,paid_social\nt2,a2,email,2026-11-01,newsletter\nt3,a3,email,2026-11-01,newsletter\n");
  const cfg = JSON.parse(readFileSync(join(dir, "allbound.config.json"), "utf8"));
  const r = checkExports(cfg, dir);
  const labels = r.checks.map((c) => `${c.status} ${c.label}`).join("\n");
  assert.match(labels, /warn One channel, 2 spellings/);
  assert.match(labels, /warn Spend without a meeting source: Meta \(800\)/);
  assert.match(labels, /warn exports\/meetings\.csv: 50% of rows have no source/);
  assert.match(labels, /warn utm_medium values GA4 cannot place: newsletter \(2\)/);
  const d = doctor(join(dir, "allbound.config.json"));
  const line = d.checks.find((c) => /^Tracking: \d+ findings in your exports/.test(c.label));
  assert.ok(line, "doctor sums the findings up");
  assert.match(line.fix, /tracking/);
});

test("tracking() runs both checks from the config's site", async () => {
  const dir = fresh();
  init(dir, { site: "example.com" });
  const cfg = JSON.parse(readFileSync(join(dir, "allbound.config.json"), "utf8"));
  assert.equal(cfg.site, "example.com");
  const r = await tracking(join(dir, "allbound.config.json"), { fetchImpl: async () => new Response(PAGE, { status: 200 }) });
  assert.equal(r.site.url, "https://example.com");
  assert.equal(r.ok, true);
  assert.equal(r.exports.checks.length, 0, "header-only exports have nothing to judge yet");
});

test("init --starter lays out the whole starter, pinned to this version, without overwriting", () => {
  const dir = join(fresh(), "Mein GTM");
  mkdirSync(dir);
  writeFileSync(join(dir, "README.md"), "mine\n");
  const r = init(dir, { starter: true, site: "kunde.de" });
  for (const f of ["AGENTS.md", "CLAUDE.md", ".mcp.json", ".gitignore", "package.json", ".claude/skills/allbound-setup/SKILL.md", ".github/workflows/weekly.yml", ".devcontainer/devcontainer.json", "exports/templates/accounts.csv", "exports/accounts.csv"]) {
    assert.ok(existsSync(join(dir, f)), f);
  }
  assert.ok(r.skipped.includes("README.md"));
  assert.equal(readFileSync(join(dir, "README.md"), "utf8"), "mine\n");
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  assert.equal(pkg.dependencies["allbound-motion"], DIST_URL);
  assert.equal(pkg.name, "mein-gtm");
  assert.equal(pkg.scripts.tracking, "allbound tracking");
  assert.match(readFileSync(join(dir, ".gitignore"), "utf8"), /exports\/\*\.csv/);
  assert.equal(JSON.parse(readFileSync(join(dir, "allbound.config.json"), "utf8")).site, "kunde.de");
  assert.deepEqual(r.created.filter((f) => f.startsWith("allbound.config.json")), ["allbound.config.json (site: kunde.de)"], "listed once");
  assert.ok(!r.skipped.includes("allbound.config.json"));
});

test("printed commands never use a bare npx allbound outside a project", () => {
  const run = invocation(fresh());
  assert.equal(run.local, false);
  assert.equal(run.cli, `npx -y ${DIST_URL}`);
  assert.match(run.mcp("/x/allbound.config.json"), new RegExp(`npx -y ${DIST_URL.replace(/[.]/g, "\\.")} mcp`));
  assert.equal(DIST_URL, `https://www.aiporate.com/allbound/allbound-motion-${VERSION}.tgz`);
  for (const s of ["allbound-setup", "allbound-weekly", "allbound-accounts"]) {
    assert.ok(readFileSync(new URL(`../skills/${s}/SKILL.md`, import.meta.url), "utf8").includes(DIST_URL), `${s} names this version`);
  }
  const starter = JSON.parse(readFileSync(new URL("../starter/package.json", import.meta.url), "utf8"));
  assert.equal(starter.dependencies["allbound-motion"], DIST_URL, "bundled starter names this version");
});

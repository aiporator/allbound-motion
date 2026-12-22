import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { matchColumn, norm } from "./ontology.ts";
import { parseCsv } from "./store.ts";
import type { Config, Source } from "./types.ts";
import type { Check } from "./setup.ts";

/* Tracking, the part every channel decision stands on. Two checks:
   - the website: which tags the HTML a server sends carries (analytics, tag
     manager, ad platforms, consent banner, visitor identification);
   - the exports: whether channels are spelled the same in touches, costs and
     meetings, so cost per meeting by channel can join them at all.
   It reads only. Tags a tag manager injects later are invisible to a plain
   fetch, and every finding below says so where it matters. */

export type TagKind = "tag-manager" | "analytics" | "ads" | "crm" | "signals" | "consent";
export interface FoundTag { id: string; label: string; kind: TagKind; ids: string[] }

interface TagRule { id: string; label: string; kind: TagKind; test: RegExp; ids?: RegExp }

const TAGS: TagRule[] = [
  { id: "gtm", label: "Google Tag Manager", kind: "tag-manager", test: /\/gtm\.js\?id=|\bGTM-[A-Z0-9]{4,10}\b/, ids: /\b(GTM-[A-Z0-9]{4,10})\b/g },
  { id: "ga4", label: "Google Analytics 4", kind: "analytics", test: /gtag\/js\?id=G-|["'`]G-[A-Z0-9]{6,12}["'`]/, ids: /\b(G-[A-Z0-9]{6,12})\b/g },
  { id: "ua", label: "Universal Analytics", kind: "analytics", test: /\bUA-\d{4,10}-\d{1,4}\b|google-analytics\.com\/analytics\.js/, ids: /\b(UA-\d{4,10}-\d{1,4})\b/g },
  { id: "matomo", label: "Matomo", kind: "analytics", test: /matomo\.js|piwik\.js|_paq\.push/ },
  { id: "plausible", label: "Plausible", kind: "analytics", test: /plausible\.io\/js\/|data-domain=["'][^"']+["'][^>]*plausible/ },
  { id: "posthog", label: "PostHog", kind: "analytics", test: /posthog\.init\(|\.posthog\.com\/static\/array\.js/ },
  { id: "segment", label: "Segment", kind: "analytics", test: /cdn\.segment\.com\/analytics\.js/ },
  { id: "gads", label: "Google Ads", kind: "ads", test: /\bAW-\d{6,12}\b/, ids: /\b(AW-\d{6,12})\b/g },
  { id: "meta", label: "Meta Pixel", kind: "ads", test: /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*["']init["']/, ids: /fbq\(\s*["']init["']\s*,\s*["'](\d{8,20})["']/g },
  { id: "linkedin", label: "LinkedIn Insight Tag", kind: "ads", test: /snap\.licdn\.com\/li\.lms-analytics|_linkedin_partner_id/, ids: /_linkedin_partner_id\s*=\s*["']?(\d{4,12})/g },
  { id: "bing", label: "Microsoft Ads (UET)", kind: "ads", test: /bat\.bing\.com\/bat\.js/ },
  { id: "tiktok", label: "TikTok Pixel", kind: "ads", test: /analytics\.tiktok\.com\/i18n\/pixel/ },
  { id: "hubspot", label: "HubSpot tracking code", kind: "crm", test: /js(?:-eu1)?\.hs-scripts\.com\/|js(?:-eu1)?\.hs-analytics\.net\//, ids: /hs-scripts\.com\/(\d{4,12})\.js/g },
  { id: "pipedrive", label: "Pipedrive LeadBooster", kind: "crm", test: /leadbooster-chat\.pipedrive\.com/ },
  { id: "snitcher", label: "Snitcher", kind: "signals", test: /snitcher\.com|snid\.snitcher/ },
  { id: "leadinfo", label: "Leadinfo", kind: "signals", test: /cdn\.leadinfo\.net/ },
  { id: "dealfront", label: "Dealfront / Leadfeeder", kind: "signals", test: /sc\.lfeeder\.com|lftracker/ },
  { id: "albacross", label: "Albacross", kind: "signals", test: /serve\.albacross\.com/ },
  { id: "rb2b", label: "RB2B", kind: "signals", test: /rb2b\.com|reb2b\.js/ },
];

const CMPS: [string, RegExp][] = [
  ["Cookiebot", /consent\.cookiebot\.(com|eu)/],
  ["Usercentrics", /usercentrics\.eu|usercentrics\.com/],
  ["OneTrust", /cdn\.cookielaw\.org|optanon/i],
  ["Borlabs Cookie", /borlabs-cookie/i],
  ["Real Cookie Banner", /real-cookie-banner/i],
  ["Complianz", /complianz|cmplz/i],
  ["CookieYes", /cdn-cookieyes\.com/],
  ["consentmanager", /consentmanager\.net/],
  ["CCM19", /ccm19/i],
  ["Didomi", /sdk\.privacy-center\.org|didomi/i],
  ["Klaro", /klaro(\.min)?\.js|klaroConfig/],
  ["iubenda", /cdn\.iubenda\.com\/cs/],
  ["Termly", /app\.termly\.io/],
  ["Osano", /cmp\.osano\.com/],
  ["Sourcepoint", /sourcepoint|sp-prod\.net/i],
];

export interface SiteScan {
  tags: FoundTag[];
  consent: string[];
  /** v2 when ad_user_data / ad_personalization appear, v1 for a consent default without them */
  consentMode: "v2" | "v1" | "none";
  /** host serving gtm.js when it is not googletagmanager.com: server-side or first-party tagging */
  firstPartyGtm?: string;
}

/** what the HTML a server sends gives away; pure, no network */
export function scanHtml(html: string): SiteScan {
  const tags: FoundTag[] = [];
  for (const t of TAGS) {
    if (!t.test.test(html)) continue;
    const ids = new Set<string>();
    if (t.ids) for (const m of html.matchAll(t.ids)) if (m[1]) ids.add(m[1]);
    tags.push({ id: t.id, label: t.label, kind: t.kind, ids: [...ids].slice(0, 4) });
  }
  /* a GA4-looking id on a page without any Google loader is most likely text, not a tag */
  const google = /googletagmanager\.com|gtag\(|\/gtm\.js\?id=/.test(html);
  const kept = tags.filter((t) => !(t.id === "ga4" && !google));
  const consent = CMPS.filter(([, re]) => re.test(html)).map(([n]) => n);
  const consentMode = /ad_user_data|ad_personalization/.test(html) ? "v2" : /gtag\(\s*["']consent["']\s*,\s*["']default["']/.test(html) ? "v1" : "none";
  let firstPartyGtm: string | undefined;
  for (const m of html.matchAll(/(?:https?:)?\/\/([a-z0-9.-]+\.[a-z]{2,})\/gtm\.js\?id=/gi)) {
    const host = m[1]!.toLowerCase();
    if (host !== "www.googletagmanager.com" && host !== "googletagmanager.com") { firstPartyGtm = host; break; }
  }
  return { tags: kept, consent, consentMode, firstPartyGtm };
}

const has = (s: SiteScan, ...ids: string[]) => s.tags.filter((t) => ids.includes(t.id));
const named = (ts: FoundTag[]) => ts.map((t) => `${t.label}${t.ids.length ? ` (${t.ids.join(", ")})` : ""}`).join(" · ");

/** the scan as checks: what is there, what is missing, what to do */
export function siteChecks(s: SiteScan): Check[] {
  const c: Check[] = [];
  const gtm = has(s, "gtm");
  const analytics = has(s, "ga4", "matomo", "plausible", "posthog", "segment");
  const ads = s.tags.filter((t) => t.kind === "ads");
  const google = has(s, "gtm", "ga4", "gads");

  if (gtm.length) c.push({ status: "ok", label: `Tag manager: ${named(gtm)}`, detail: s.firstPartyGtm ? `Loaded from ${s.firstPartyGtm}: server-side or first-party tagging.` : undefined });
  if (analytics.length) c.push({ status: "ok", label: `Analytics: ${named(analytics)}` });
  else if (gtm.length) c.push({ status: "warn", label: "No analytics tag in the page source", detail: "GA4 is often configured inside the GTM container, which a plain fetch cannot see.", fix: "Open GTM preview (or Tag Assistant) and check that a GA4 tag fires on every page." });
  else c.push({ status: "fail", label: "No analytics and no tag manager found", detail: "Without them no visit, form or conversion can be tied to a channel.", fix: "Add Google Tag Manager and a GA4 tag. The open-source skill analytics-tracking-automation plans the events and sets both up with your agent." });
  if (has(s, "ua").length) c.push({ status: "warn", label: "Universal Analytics snippet still on the page", detail: "Google switched Universal Analytics off; it collects nothing any more.", fix: "Remove the UA- snippet; keep GA4." });

  if (ads.length) c.push({ status: "ok", label: `Ad platforms: ${named(ads)}` });
  else c.push({ status: "warn", label: "No ad platform tag in the page source", detail: gtm.length ? "They may sit inside GTM." : undefined, fix: "If you run LinkedIn, Meta or Google Ads: their tag (via GTM) is what reports conversions and builds retargeting audiences." });

  const crm = s.tags.filter((t) => t.kind === "crm");
  if (crm.length) c.push({ status: "ok", label: `CRM: ${named(crm)}` });
  const visitors = s.tags.filter((t) => t.kind === "signals");
  if (visitors.length) c.push({ status: "ok", label: `Visitor identification: ${named(visitors)}`, detail: "Export the companies it identifies into exports/signals.csv every week." });
  else c.push({ status: "warn", label: "No website visitor identification", detail: "signals.csv feeds the weekly account list; company visits are the cheapest signal there is.", fix: "Tools like Snitcher, Leadinfo or Dealfront name the companies that visit. Any of them can export to CSV." });

  const tracking = analytics.length + ads.length + gtm.length > 0;
  if (s.consent.length) c.push({ status: "ok", label: `Consent banner: ${s.consent.join(", ")}` });
  else if (tracking) c.push({ status: "warn", label: "No consent banner recognised", detail: "In the EU, analytics and ad tags usually need consent before they fire.", fix: "Check with whoever owns data protection. Usercentrics, Cookiebot or a WordPress banner such as Borlabs are common in DACH." });
  if (google.length) {
    if (s.consentMode === "v2") c.push({ status: "ok", label: "Google Consent Mode v2 signals in the page" });
    else c.push({ status: "warn", label: s.consentMode === "v1" ? "Consent Mode without the v2 parameters" : "Google Consent Mode not visible in the page source", detail: "Many banners set it at runtime, so this can be a false alarm.", fix: "Google Ads needs ad_user_data and ad_personalization for audiences and conversions in the EU. Check in Tag Assistant." });
  }
  return c;
}

export interface SiteReport extends Partial<SiteScan> { url: string; finalUrl?: string; status?: number; error?: string; checks: Check[] }

export const siteUrl = (site: string) => (/^https?:\/\//i.test(site) ? site : `https://${site.replace(/^\/+/, "")}`);

/** fetch the home page and scan it */
export async function checkSite(site: string, opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<SiteReport> {
  const url = siteUrl(site.trim());
  const f = opts.fetchImpl ?? fetch;
  try {
    const res = await f(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; allbound-motion tracking check; +https://www.aiporate.com/setup)", accept: "text/html" }, signal: AbortSignal.timeout(opts.timeoutMs ?? 15000) });
    const html = (await res.text()).slice(0, 3_000_000);
    if (!res.ok) return { url, finalUrl: res.url, status: res.status, error: `HTTP ${res.status}`, checks: [{ status: "fail", label: `${url} answered HTTP ${res.status}`, fix: "Check the address, or run the check from a network that can open the site." }] };
    const scan = scanHtml(html);
    return { url, finalUrl: res.url || url, status: res.status, ...scan, checks: siteChecks(scan) };
  } catch (e) {
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    const msg = (e as Error).name === "TimeoutError" ? "timed out" : [(e as Error).message, cause?.code ?? cause?.message].filter(Boolean).join(": ");
    return { url, error: msg, checks: [{ status: "fail", label: `${url} could not be loaded`, detail: msg, fix: "Check the address. Behind a firewall or a bot shield, run the check where the site opens in a browser." }] };
  }
}

/* ── exports ─────────────────────────────────────────────────────────── */

/** GA4's default channel grouping places a session by its medium first; these
    are the medium patterns it knows. Others usually land in "Unassigned". */
const GA4_MEDIUM = /^(\(none\)|\(not set\)|organic|referral|affiliate|audio|sms|display|banner|expandable|interstitial|cpm|cpc|ppc|retargeting|paid.*|.*cp.*|e[-_ ]?mail.*|.*email.*|social|social[-_ ]?network|social[-_ ]?media|sm|.*video.*|.*push.*|.*mobile.*|.*notification.*)$/i;

export const ga4Places = (medium: string) => GA4_MEDIUM.test(medium.trim());

export interface ChannelColumn { file: string; entity: string; column?: string; rows: number; empty: number; values: Record<string, number>; amounts?: Record<string, number> }
export interface ExportsReport { columns: ChannelColumn[]; checks: Check[] }

const readRows = (dir: string, s: Source): Record<string, unknown>[] | undefined => {
  const path = resolve(dir, s.path);
  if (!existsSync(path)) return undefined;
  try {
    const text = readFileSync(path, "utf8");
    const fmt = s.format ?? (s.path.endsWith(".jsonl") ? "jsonl" : "csv");
    return fmt === "jsonl" ? text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : parseCsv(text);
  } catch { return undefined; }
};
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const top = (o: Record<string, number>, n = 4) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} (${v})`).join(" · ");

/** channel hygiene across touches, costs and meetings; reads only */
export function checkExports(config: Config, dir: string): ExportsReport {
  const columns: ChannelColumn[] = [];
  const checks: Check[] = [];
  const mediums: Record<string, number> = {};
  for (const s of config.sources) {
    if (!["Touch", "Cost", "Meeting"].includes(s.entity)) continue;
    const rows = readRows(dir, s);
    if (!rows?.length) continue;
    const header = Object.keys(rows[0]!);
    const column = s.entity === "Meeting" ? (matchColumn("source", header) ?? matchColumn("channel", header)) : matchColumn("channel", header);
    const amountCol = s.entity === "Cost" ? matchColumn("amount", header) : undefined;
    const mediumCol = header.find((h) => ["utmmedium", "medium"].includes(norm(h)));
    const values: Record<string, number> = {};
    const amounts: Record<string, number> = {};
    let empty = 0;
    for (const r of rows) {
      if (mediumCol) { const m = str(r[mediumCol]); if (m) mediums[m] = (mediums[m] ?? 0) + 1; }
      if (!column) continue;
      const v = str(r[column]);
      if (!v) { empty++; continue; }
      values[v] = (values[v] ?? 0) + 1;
      if (amountCol) { const a = Number(String(r[amountCol]).replace(",", ".")); if (Number.isFinite(a)) amounts[v] = (amounts[v] ?? 0) + a; }
    }
    const col: ChannelColumn = { file: s.path, entity: s.entity, column, rows: rows.length, empty, values, amounts: amountCol ? amounts : undefined };
    columns.push(col);
    const what = s.entity === "Meeting" ? "source" : "channel";
    if (!column) checks.push({ status: "warn", label: `${s.path}: no ${what} column`, detail: s.entity === "Cost" ? "Spend cannot be split by channel, so there is no cost per meeting." : s.entity === "Meeting" ? "Meetings cannot be credited to the channel that booked them." : "Touches cannot be counted by channel.", fix: `Add a column \`${what}\` (utm_source and platform are understood too).` });
    else if (pct(empty, rows.length) > 10) checks.push({ status: "warn", label: `${s.path}: ${pct(empty, rows.length)}% of rows have no ${what}`, detail: `${empty} of ${rows.length} rows cannot be credited to a channel.`, fix: s.entity === "Meeting" ? "Make the booking source a required field in the CRM (a picklist, not free text)." : `Fill ${column} in the export, or set a default in the tool that writes it.` });
    else checks.push({ status: "ok", label: `${s.path}: ${what} on ${pct(rows.length - empty, rows.length)}% of ${rows.length} rows · ${Object.keys(values).length} values`, detail: top(values) });
  }

  /* one channel, several spellings: within a file and across files */
  const spellings = new Map<string, Map<string, Set<string>>>();
  for (const col of columns) for (const v of Object.keys(col.values)) {
    const k = norm(v);
    if (!k) continue;
    const m = spellings.get(k) ?? new Map<string, Set<string>>();
    m.set(v, (m.get(v) ?? new Set()).add(col.file));
    spellings.set(k, m);
  }
  const clashes = [...spellings.values()].filter((m) => m.size > 1);
  if (clashes.length) for (const m of clashes.slice(0, 5)) {
    const forms = [...m.entries()].map(([v, files]) => `"${v}" in ${[...files].join(", ")}`).join(" · ");
    checks.push({ status: "warn", label: `One channel, ${m.size} spellings`, detail: forms, fix: `Pick one spelling (e.g. ${[...m.keys()].sort()[0]!.toLowerCase().replace(/[^a-z0-9]+/g, "_")}) in every tool and export. Until then cost per meeting by channel splits it in ${m.size}.` });
  }
  else if (columns.filter((c) => c.column).length > 1) checks.push({ status: "ok", label: "Channel names are spelled the same in every export" });

  /* spend that no meeting can be credited to */
  const costs = columns.find((c) => c.entity === "Cost" && c.column && c.amounts);
  const meetings = columns.find((c) => c.entity === "Meeting" && c.column);
  if (costs && meetings) {
    const booked = new Set(Object.keys(meetings.values).map(norm));
    const orphan = Object.entries(costs.amounts!).filter(([v, a]) => a > 0 && !booked.has(norm(v))).sort((a, b) => b[1] - a[1]);
    if (orphan.length) checks.push({ status: "warn", label: `Spend without a meeting source: ${orphan.slice(0, 4).map(([v, a]) => `${v} (${Math.round(a).toLocaleString("en")})`).join(" · ")}`, detail: `No meeting in ${meetings.file} names ${orphan.length === 1 ? "this channel" : "these channels"} as its source: either they booked nothing, or the source is recorded under another name.`, fix: "Use the same channel names in the spend report and the CRM's meeting source." });
    else checks.push({ status: "ok", label: "Every channel with spend shows up as a meeting source" });
  }

  /* utm_medium values GA4 cannot place */
  const lost = Object.entries(mediums).filter(([m]) => !ga4Places(m));
  if (lost.length) {
    const rows = lost.reduce((a, [, n]) => a + n, 0);
    checks.push({ status: "warn", label: `utm_medium values GA4 cannot place: ${lost.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m, n]) => `${m} (${n})`).join(" · ")}`, detail: `${rows} rows. GA4's default channel grouping usually reports them as Unassigned.`, fix: "Use the standard mediums: cpc or paid_social for ads, email, social, referral, organic, display." });
  }
  return { columns, checks };
}

/** both checks for a config file; the site comes from --site or the config */
export async function tracking(configPath = "allbound.config.json", opts: { site?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}) {
  const file = resolve(configPath);
  let config: Config | undefined;
  if (existsSync(file)) { try { config = JSON.parse(readFileSync(file, "utf8")) as Config; } catch { config = undefined; } }
  const site = opts.site ?? config?.site;
  const siteReport = site ? await checkSite(site, opts) : undefined;
  const exportsReport = config ? checkExports(config, dirname(file)) : undefined;
  const all = [...(siteReport?.checks ?? []), ...(exportsReport?.checks ?? [])];
  return { site: siteReport, exports: exportsReport, ok: !all.some((c) => c.status === "fail"), findings: all.filter((c) => c.status !== "ok").length };
}

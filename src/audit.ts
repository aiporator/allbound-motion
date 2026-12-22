import { rankAccounts } from "./motion.ts";
import { query, resolve } from "./query.ts";
import type { Store } from "./store.ts";
import type { Missing, Ontology, Query, Row } from "./types.ts";

/* The audit: what a GTM team can decide from its data today, what it
   cannot, and what to add next. Every decision a marketing lead makes is
   written down with the queries it needs; the ontology answers them or
   names the gap. On top of that, a short story computed from the data,
   and the dashboard each decision deserves. */

export type Process = "outbound" | "inbound" | "ads" | "attribution" | "seo_geo" | "leadership";

export const PROCESSES: Record<Process, string> = {
  outbound: "Outbound",
  inbound: "Inbound",
  ads: "Ads",
  attribution: "Attribution",
  seo_geo: "SEO and GEO",
  leadership: "Leadership",
};

export interface Decision {
  id: string;
  process: Process;
  decision: string;
  owner: string;
  cadence: "daily" | "weekly" | "monthly" | "quarterly";
  panel: string;
  chart: "bar" | "table" | "trend" | "list";
  queries: Query[];
}

const Q = (measure: string, by: string[] = [], op?: Query["op"]): Query => ({ measure, by, op });

export const DECISIONS: Decision[] = [
  { id: "budget_by_channel", process: "ads", decision: "Which channel gets next month's budget?", owner: "CMO", cadence: "monthly", panel: "Cost per meeting by channel", chart: "bar",
    queries: [Q("Cost.amount", ["channel"]), Q("Meeting.*", ["source"], "count")] },
  { id: "accounts_this_week", process: "outbound", decision: "Which accounts should sales work this week?", owner: "Head of Sales", cadence: "weekly", panel: "Ranked accounts with stacked signals", chart: "list",
    queries: [Q("Signal.*", ["Account.name"], "count"), Q("Signal.*", ["type"], "count")] },
  { id: "outbound_working", process: "outbound", decision: "Is outbound turning touches into meetings?", owner: "Head of Sales", cadence: "weekly", panel: "Touches and meetings by channel", chart: "bar",
    queries: [Q("Touch.*", ["channel"], "count"), Q("Meeting.*", ["source"], "count")] },
  { id: "inbound_routing", process: "inbound", decision: "Do hot website visits reach their owner the same day?", owner: "RevOps", cadence: "daily", panel: "Visit-to-owner time by account", chart: "table",
    queries: [Q("Signal.*", ["type"], "count"), Q("Signal.*", ["Account.owner"], "count"), Q("Signal.routed_at", [], "count")] },
  { id: "ads_targeting", process: "ads", decision: "Are ads reaching the accounts we actually target?", owner: "Performance lead", cadence: "weekly", panel: "Ad touches on ranked accounts", chart: "bar",
    queries: [Q("Touch.*", ["channel", "Account.name"], "count")] },
  { id: "revenue_by_industry", process: "attribution", decision: "Which industries turn into revenue?", owner: "CMO", cadence: "quarterly", panel: "Revenue by industry", chart: "bar",
    queries: [Q("Revenue.amount", ["Account.industry"])] },
  { id: "revenue_by_channel", process: "attribution", decision: "Which channel created the revenue we closed?", owner: "CFO", cadence: "quarterly", panel: "Revenue by first-meeting channel", chart: "bar",
    queries: [Q("Revenue.amount", ["Meeting.source"])] },
  { id: "seo_geo", process: "seo_geo", decision: "Which pages and AI answers bring buyers in?", owner: "Content lead", cadence: "monthly", panel: "Pages and AI citations by meetings", chart: "table",
    queries: [Q("Page.*", ["url"], "count"), Q("Citation.*", ["engine"], "count")] },
  { id: "weekly_pulse", process: "leadership", decision: "What changed this week, and what do we do about it?", owner: "CEO", cadence: "weekly", panel: "Meetings, cost and signals week over week", chart: "trend",
    queries: [Q("Meeting.*", ["date"], "count"), Q("Cost.amount", ["date"]), Q("Signal.*", ["date"], "count")] },
  { id: "cost_trend", process: "leadership", decision: "Where is spend rising, and is it buying more?", owner: "CFO", cadence: "monthly", panel: "Cost by channel, this quarter against last", chart: "bar",
    queries: [Q("Cost.amount", ["channel", "date"])] },
];

export type Status = "ready" | "partial" | "blocked";

export interface DecisionResult {
  id: string;
  process: Process;
  decision: string;
  owner: string;
  cadence: string;
  panel: string;
  chart: string;
  status: Status;
  answered: number;
  needed: number;
  missing: Missing[];
}

export interface Insight {
  id: string;
  headline: string;
  detail: string;
  chart?: { label: string; value: number; note?: string }[];
  unit?: string;
}

export interface Unlock {
  missing: Missing;
  label: string;
  unlocks: string[];
}

export interface Audit {
  version: number;
  period: { from: string; to: string; previous_from: string };
  score: number;
  processes: { process: Process; label: string; score: number; ready: number; total: number }[];
  decisions: DecisionResult[];
  insights: Insight[];
  next: Unlock[];
}

export const missingLabel = (m: Missing) =>
  m.kind === "relation" ? `${m.from} → ${m.to}` : m.kind === "field" ? `${m.entity}.${m.field}` : `${m.entity} (entity)`;

const sum = (rows: Row[], k = "sum") => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);
const round = (n: number) => Math.round(n);
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : 0);

function latestDate(o: Ontology, store: Store): string {
  let max = "";
  for (const e of o.entities) {
    if (!e.fields.date) continue;
    for (const r of store.rows(o, e.name)) if (r.date && String(r.date) > max) max = String(r.date);
  }
  return max || new Date().toISOString().slice(0, 10);
}
const minusDays = (d: string, n: number) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10);

export function audit(o: Ontology, store: Store, { now }: { now?: string } = {}): Audit {
  const to = now ?? latestDate(o, store);
  const from = minusDays(to, 90);
  const prevFrom = minusDays(to, 180);
  const inWin = (f: string, a: string, b: string) => [{ field: f, gte: a }, { field: f, lt: b }];

  /* 1. the decision map */
  const decisions: DecisionResult[] = DECISIONS.map((d) => {
    const misses = d.queries.map((q) => resolve(o, q).missing);
    const answered = misses.filter((m) => m.length === 0).length;
    const missing: Missing[] = [];
    for (const m of misses.flat()) if (!missing.some((x) => JSON.stringify(x) === JSON.stringify(m))) missing.push(m);
    const status: Status = answered === d.queries.length ? "ready" : answered > 0 ? "partial" : "blocked";
    return { id: d.id, process: d.process, decision: d.decision, owner: d.owner, cadence: d.cadence, panel: d.panel, chart: d.chart, status, answered, needed: d.queries.length, missing };
  });

  const weight = (s: Status, a: number, n: number) => (s === "ready" ? 1 : a / n / 2);
  const processes = (Object.keys(PROCESSES) as Process[]).map((p) => {
    const ds = decisions.filter((d) => d.process === p);
    const score = ds.length ? Math.round((ds.reduce((n, d) => n + weight(d.status, d.answered, d.needed), 0) / ds.length) * 100) : 0;
    return { process: p, label: PROCESSES[p], score, ready: ds.filter((d) => d.status === "ready").length, total: ds.length };
  });
  const score = Math.round(decisions.reduce((n, d) => n + weight(d.status, d.answered, d.needed), 0) / decisions.length * 100);

  /* 2. the story: only from queries the ontology can answer */
  const insights: Insight[] = [];
  const ok = (q: Query) => resolve(o, q).missing.length === 0;

  const costQ: Query = { measure: "Cost.amount", by: ["channel"], where: inWin("date", from, to + "~") };
  const meetQ: Query = { measure: "Meeting.*", op: "count", by: ["source"], where: inWin("date", from, to + "~") };
  if (ok(costQ) && ok(meetQ)) {
    const cost = query(o, store, costQ).rows;
    const meet = query(o, store, meetQ).rows;
    const per = cost.map((c) => {
      const m = Number(meet.find((x) => x.source === c.channel)?.count ?? 0);
      return { label: String(c.channel), value: m ? round(Number(c.sum) / m) : 0, note: m ? `${m} meeting${m === 1 ? "" : "s"}` : "no meetings" };
    }).sort((a, b) => (a.value || 1e12) - (b.value || 1e12));
    const best = per.find((p) => p.value);
    const dry = per.filter((p) => !p.value).map((p) => p.label);
    insights.push({
      id: "cost_per_meeting",
      headline: best ? `${best.label} buys a first meeting for ${best.value.toLocaleString("en")} per meeting, the lowest of any channel.` : "No channel produced a meeting in the period.",
      detail: dry.length ? `${dry.join(", ")} spent money in the last 90 days without a single first meeting.` : "Every paid channel produced at least one meeting in the last 90 days.",
      chart: per,
      unit: "cost per meeting",
    });
  }

  const nowQ: Query = { measure: "Cost.amount", by: ["channel"], where: inWin("date", from, to + "~") };
  const prevQ: Query = { measure: "Cost.amount", by: ["channel"], where: inWin("date", prevFrom, from) };
  if (ok(nowQ)) {
    const cur = query(o, store, nowQ).rows;
    const prev = query(o, store, prevQ).rows;
    const deltas = cur.map((c) => {
      const p = Number(prev.find((x) => x.channel === c.channel)?.sum ?? 0);
      return { label: String(c.channel), value: round(Number(c.sum) - p), note: `${pct(Number(c.sum), p) >= 0 ? "+" : ""}${pct(Number(c.sum), p)}%` };
    }).sort((a, b) => b.value - a.value);
    const total = sum(cur), totalPrev = sum(prev);
    const top = deltas[0];
    if (top) insights.push({
      id: "cost_rise",
      headline: `Spend is ${pct(total, totalPrev) >= 0 ? "up" : "down"} ${Math.abs(pct(total, totalPrev))}% against the previous 90 days; ${top.label} accounts for most of the change (${top.note}).`,
      detail: `${total.toLocaleString("en")} spent in the last 90 days against ${totalPrev.toLocaleString("en")} before.`,
      chart: deltas,
      unit: "change in spend",
    });
  }

  const hot = rankAccounts(o, store, { now: to, days: 30, minSignals: 2 });
  if (hot.length) {
    const fresh = hot.filter((a) => !a.meetings);
    insights.push({
      id: "hot_accounts",
      headline: `${hot.length} accounts show stacked buying signals in the last 30 days; ${fresh.length} of them have no meeting yet.`,
      detail: fresh.slice(0, 3).map((a) => `${a.name} (${a.types.length} signal kinds, owner ${a.owner ?? "unassigned"})`).join("; ") + (fresh.length ? "." : ""),
      chart: hot.slice(0, 6).map((a) => ({ label: a.name, value: a.score, note: a.meetings ? "in conversation" : "no meeting yet" })),
      unit: "signal score",
    });
  }

  const revQ: Query = { measure: "Revenue.amount", by: ["Account.industry"] };
  if (ok(revQ)) {
    const rows = query(o, store, revQ).rows;
    const total = sum(rows);
    const top = rows[0];
    if (top && total) insights.push({
      id: "revenue_industry",
      headline: `${top["Account.industry"]} brings ${Math.round((Number(top.sum) / total) * 100)}% of closed revenue.`,
      detail: `Closed revenue across ${rows.length} industries: ${total.toLocaleString("en")}.`,
      chart: rows.map((r) => ({ label: String(r["Account.industry"]), value: round(Number(r.sum)) })),
      unit: "revenue",
    });
  }

  /* 3. what to add next: each missing piece, ranked by decisions it unblocks */
  const map = new Map<string, Unlock>();
  for (const d of decisions) for (const m of d.missing) {
    const k = JSON.stringify(m);
    const u = map.get(k) ?? { missing: m, label: missingLabel(m), unlocks: [] };
    if (!u.unlocks.includes(d.decision)) u.unlocks.push(d.decision);
    map.set(k, u);
  }
  const next = [...map.values()].sort((a, b) => b.unlocks.length - a.unlocks.length);

  return { version: o.version, period: { from, to, previous_from: prevFrom }, score, processes, decisions, insights, next };
}

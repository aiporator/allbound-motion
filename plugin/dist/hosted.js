import { audit } from "./audit.js";
import { rankAccounts } from "./motion.js";
import { apply, GTM_STARTER, ground, matchColumn } from "./ontology.js";
import { Store } from "./store.js";
/* The hosted calculator behind https://www.aiporate.com/api/allbound, for
   people who install the directory plugin and run nothing on their computer.
   It is the same arithmetic as the local engine, without its files: every
   call brings the rows it needs, the answer is computed in memory, and
   nothing is stored or logged. Five read-only tools, no account, no key.
   It takes no contact people: a value that holds an email address is refused. */
export const HOSTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const MAX_ROWS = 5000;
const MAX_TEXT = 200;
const MAX_TRAITS = 8;
const KINDS = { accounts: "Account", contacts: "Contact", signals: "Signal", touches: "Touch", meetings: "Meeting", costs: "Cost", revenue: "Revenue" };
const kindOf = (entity) => Object.keys(KINDS).find((k) => KINDS[k] === entity) ?? `${entity.toLowerCase()}s`;
const str = (description) => ({ type: "string", maxLength: MAX_TEXT, description });
const DATE = { type: "string", description: "Date as YYYY-MM-DD" };
const list = (description, properties, required) => ({
    type: "array", maxItems: MAX_ROWS, description, items: { type: "object", properties, required, additionalProperties: false },
});
const hints = (title) => ({ title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
const tool = (name, title, description, properties, required = []) => ({
    name, title, description, annotations: hints(title), inputSchema: { type: "object", properties, required, additionalProperties: false },
});
const TODAY = { today: { ...DATE, description: "The day to count back from, as YYYY-MM-DD. Default: today." } };
export const HOSTED_TOOLS = [
    tool("check_exports", "Check which decisions the exports can answer", "Takes only the column names of a team's exports, never rows, and returns which go-to-market decisions they can answer today, which they cannot, and the missing export or column that would unlock the most.", {
        exports: {
            type: "array", minItems: 1, maxItems: 20, description: "One entry per export file",
            items: {
                type: "object", additionalProperties: false, required: ["kind", "columns"],
                properties: {
                    kind: { type: "string", enum: Object.keys(KINDS), description: "What the file holds: accounts (companies), contacts, signals (visits, hires, funding, intent), touches (emails, calls, ads), meetings, costs or revenue" },
                    columns: { type: "array", minItems: 1, maxItems: 200, items: { type: "string", maxLength: MAX_TEXT }, description: "The header row, unchanged" },
                },
            },
        },
    }, ["exports"]),
    tool("rank_accounts", "Rank accounts by stacked buying signals", "Ranks companies by how many different buying signals they show, how recent they are, and whether a meeting took place in the last 60 days. Returns the reason and the next step for outbound, inbound and ads per account. Takes company names or ids, never people.", {
        signals: list("Buying signals, one row each", { account: str("Company name or id"), type: str("Kind of signal, e.g. pricing_page, hiring, funding_round"), date: DATE }, ["account", "type", "date"]),
        touches: list("Optional. Times the team reached the company", { account: str("Company name or id"), channel: str("e.g. email, linkedin_ads, call"), date: DATE }, ["account", "channel", "date"]),
        meetings: list("Optional. Meetings held", { account: str("Company name or id"), date: DATE }, ["account", "date"]),
        owners: list("Optional. Who owns the company: a role, team or initials", { account: str("Company name or id"), owner: str("Role, team or initials") }, ["account", "owner"]),
        days: { type: "integer", minimum: 1, maximum: 365, description: "How many days back signals count. Default 30." },
        min_signals: { type: "integer", minimum: 1, maximum: 20, description: "Fewest signals to be listed. Default 2." },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "How many accounts to return. Default 20." },
        ...TODAY,
    }, ["signals"]),
    tool("compare_channels", "Compare channels by cost per meeting", "Adds up spend and meetings per channel for a period and returns cost per meeting, cheapest first, naming channels that spent money without a meeting. Expects one currency.", {
        costs: list("Spend, one row per booking", { channel: str("e.g. google_ads"), date: DATE, amount: { type: "number", minimum: 0, description: "Amount spent" } }, ["channel", "date", "amount"]),
        meetings: list("Meetings, one row each", { channel: str("The channel that created the meeting, spelled as in costs"), date: DATE }, ["channel", "date"]),
        days: { type: "integer", minimum: 1, maximum: 730, description: "How many days back to count. Default 90." },
        ...TODAY,
    }, ["costs", "meetings"]),
    tool("compare_segments", "Find which kinds of company become customers", "Takes won and lost deals with traits of the company, such as industry or size, and returns the win rate per trait against all other deals, with a note on whether there are enough deals to rely on it. Takes no company names.", {
        deals: list("Closed deals, one row each, won and lost", {
            won: { type: "boolean", description: "true if won, false if lost" },
            traits: { type: "object", minProperties: 1, maxProperties: MAX_TRAITS, additionalProperties: { type: "string", maxLength: MAX_TEXT }, description: "Traits of the company in a few groups each, e.g. {\"industry\": \"Logistics\", \"size\": \"51-200\", \"first_contact\": \"event\"}. Never a company or person." },
            amount: { type: "number", minimum: 0, description: "Optional. Value of the deal" },
        }, ["won", "traits"]),
    }, ["deals"]),
    tool("show_example", "Show an example with made-up companies", "Runs rank_accounts, compare_channels and compare_segments on a small made-up data set, to show what the answers look like before using real exports. Needs no input.", {}),
];
export const HOSTED_INSTRUCTIONS = [
    "Allbound Motion ranks a team's accounts, compares its channels and shows which kinds of company become customers, from the rows sent with each call. Nothing is stored between calls.",
    "Send only the listed fields. Use company names or ids. Never send names of people, email addresses or phone numbers; values with an email address are refused.",
    "Before the first call with real rows, tell the user that company names or ids, signal types, dates, channels, amounts, deal results and company traits go to Aiporate's server for the calculation, and go on only if they agree. Offer to replace company names with codes.",
    "Report the numbers and reasons as returned. No tool sends a message or spends money.",
].join(" ");
/* ---------------------------------------------------------------- input */
class InputError extends Error {
}
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
function text(v, at) {
    const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
    if (!s)
        throw new InputError(`${at} is missing or empty.`);
    if (s.length > MAX_TEXT)
        throw new InputError(`${at} is longer than ${MAX_TEXT} characters.`);
    if (EMAIL.test(s))
        throw new InputError(`${at} holds an email address. Send company names or ids only, never people.`);
    return s;
}
function date(v, at) {
    const d = typeof v === "string" ? v.trim().slice(0, 10) : "";
    const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(d) : NaN;
    if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d)
        throw new InputError(`${at} must be a real date written YYYY-MM-DD.`);
    return d;
}
function whole(v, at, min, max, fallback) {
    if (v === undefined || v === null)
        return fallback;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
        throw new InputError(`${at} must be a whole number from ${min} to ${max}.`);
    return v;
}
function rows(v, name, required, read) {
    if (v === undefined || v === null) {
        if (required)
            throw new InputError(`${name} is required: a list of rows.`);
        return [];
    }
    if (!Array.isArray(v))
        throw new InputError(`${name} must be a list of rows.`);
    if (v.length > MAX_ROWS)
        throw new InputError(`${name} has ${v.length} rows; at most ${MAX_ROWS} fit in one call. Send only the rows of the period you need.`);
    return v.map((r, i) => {
        if (!isObj(r))
            throw new InputError(`${name}[${i}] must be an object.`);
        return read(r, `${name}[${i}]`);
    });
}
const only = (args, allowed) => {
    const extra = Object.keys(args).filter((k) => !allowed.includes(k));
    if (extra.length)
        throw new InputError(`Unknown input: ${extra.slice(0, 5).map((k) => k.slice(0, 40)).join(", ")}. This tool takes: ${allowed.join(", ") || "nothing"}.`);
};
/* ---------------------------------------------------------------- tools */
const start = ground(["Account", "Signal", "Touch", "Meeting"].map((entity) => ({ name: entity, path: "", entity })), (s) => Object.keys(GTM_STARTER.find((e) => e.name === s.entity).fields));
start.entities.find((e) => e.name === "Touch").fields.channel = "string";
const today = () => new Date().toISOString().slice(0, 10);
const num = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
function rank(a) {
    only(a, ["signals", "touches", "meetings", "owners", "days", "min_signals", "limit", "today"]);
    const names = new Map();
    /* "Acme" and "acme" are one company */
    const id = (v, at) => {
        const s = text(v, at);
        const k = s.toLowerCase();
        if (!names.has(k))
            names.set(k, s);
        return k;
    };
    const signals = rows(a.signals, "signals", true, (r, at) => ({ account_id: id(r.account, `${at}.account`), type: text(r.type, `${at}.type`), date: date(r.date, `${at}.date`) }));
    const touches = rows(a.touches, "touches", false, (r, at) => ({ account_id: id(r.account, `${at}.account`), channel: text(r.channel, `${at}.channel`), date: date(r.date, `${at}.date`) }));
    const meetings = rows(a.meetings, "meetings", false, (r, at) => ({ account_id: id(r.account, `${at}.account`), date: date(r.date, `${at}.date`) }));
    const owners = new Map(rows(a.owners, "owners", false, (r, at) => [id(r.account, `${at}.account`), text(r.owner, `${at}.owner`)]));
    const days = whole(a.days, "days", 1, 365, 30);
    const min = whole(a.min_signals, "min_signals", 1, 20, 2);
    const limit = whole(a.limit, "limit", 1, 100, 20);
    const now = a.today === undefined ? today() : date(a.today, "today");
    const store = Store.fromRows({
        Account: { entity: "Account", rows: [...names].map(([key, name]) => ({ id: key, name, owner: owners.get(key) ?? null })) },
        Signal: { entity: "Signal", rows: signals },
        Touch: { entity: "Touch", rows: touches },
        Meeting: { entity: "Meeting", rows: meetings },
    });
    const o = { ...start, mappings: start.mappings.map((m) => (m.entity === "Touch" ? { ...m, columns: { ...m.columns, channel: "channel" } } : m)) };
    const all = rankAccounts(o, store, { days, minSignals: min, now });
    const shown = all.slice(0, limit).map(({ id: _id, ...r }, i) => ({ rank: i + 1, ...r }));
    const head = all.length
        ? `${all.length} of ${names.size} accounts show ${min} or more signals in the ${days} days to ${now}.${all.length > shown.length ? ` The first ${shown.length}:` : ""}`
        : `None of the ${names.size} accounts shows ${min} or more signals in the ${days} days to ${now}. Try more days or min_signals 1.`;
    const body = shown.map((r) => `${r.rank}. ${r.name} (score ${r.score}${r.owner ? `, owner ${r.owner}` : ""}${r.meetings ? ", in conversation" : ""})\n   Why: ${r.why}\n   Outbound: ${r.next.outbound}\n   Inbound: ${r.next.inbound}\n   Ads: ${r.next.ads}`);
    return { text: [head, ...body].join("\n"), data: { period: { to: now, days }, accounts_seen: names.size, accounts_ranked: all.length, accounts: shown } };
}
function channels(a) {
    only(a, ["costs", "meetings", "days", "today"]);
    const days = whole(a.days, "days", 1, 730, 90);
    const to = a.today === undefined ? today() : date(a.today, "today");
    const from = new Date(Date.parse(to) - days * 864e5).toISOString().slice(0, 10);
    const inside = (d) => d >= from && d <= to;
    const by = new Map();
    const of = (channel) => {
        const k = channel.toLowerCase();
        if (!by.has(k))
            by.set(k, { channel, spend: 0, meetings: 0 });
        return by.get(k);
    };
    for (const c of rows(a.costs, "costs", true, (r, at) => {
        if (typeof r.amount !== "number" || !Number.isFinite(r.amount) || r.amount < 0)
            throw new InputError(`${at}.amount must be a number of 0 or more.`);
        return { channel: text(r.channel, `${at}.channel`), date: date(r.date, `${at}.date`), amount: r.amount };
    }))
        if (inside(c.date))
            of(c.channel).spend += c.amount;
    for (const m of rows(a.meetings, "meetings", true, (r, at) => ({ channel: text(r.channel, `${at}.channel`), date: date(r.date, `${at}.date`) })))
        if (inside(m.date))
            of(m.channel).meetings++;
    const cents = (n) => Math.round(n * 100) / 100;
    const out = [...by.values()].map((c) => ({ ...c, spend: cents(c.spend), cost_per_meeting: c.spend && c.meetings ? cents(c.spend / c.meetings) : null }));
    const place = (c) => (c.cost_per_meeting !== null ? 0 : c.meetings ? 1 : 2);
    out.sort((x, y) => place(x) - place(y) || (x.cost_per_meeting ?? 0) - (y.cost_per_meeting ?? 0) || y.meetings - x.meetings || y.spend - x.spend);
    const lines = out.map((c) => `- ${c.channel}: ${num(c.spend)} spent, ${c.meetings} meeting${c.meetings === 1 ? "" : "s"}, ${c.cost_per_meeting !== null ? `${num(c.cost_per_meeting)} per meeting` : c.meetings ? "no spend in the data" : "no meeting"}`);
    const few = out.some((c) => c.meetings > 0 && c.meetings < 5) ? ["Some channels have fewer than 5 meetings. Treat those numbers as a hint, not as proof."] : [];
    return {
        text: [out.length ? `Channels from ${from} to ${to}, lowest cost per meeting first:` : `No rows between ${from} and ${to}. Check the dates or raise days.`, ...lines, ...few].join("\n"),
        data: { period: { from, to }, channels: out },
    };
}
/* win rate per trait against the rest. "clear" needs 10 deals on each side and
   a difference that chance alone would show in about 1 of 20 comparisons */
function segments(a) {
    only(a, ["deals"]);
    const deals = rows(a.deals, "deals", true, (r, at) => {
        if (typeof r.won !== "boolean")
            throw new InputError(`${at}.won must be true or false.`);
        if (!isObj(r.traits))
            throw new InputError(`${at}.traits must be an object, e.g. {"industry": "Logistics"}.`);
        const entries = Object.entries(r.traits);
        if (!entries.length || entries.length > MAX_TRAITS)
            throw new InputError(`${at}.traits must hold 1 to ${MAX_TRAITS} traits.`);
        if (r.amount !== undefined && r.amount !== null && (typeof r.amount !== "number" || !Number.isFinite(r.amount) || r.amount < 0))
            throw new InputError(`${at}.amount must be a number of 0 or more.`);
        return { won: r.won, amount: typeof r.amount === "number" ? r.amount : null, traits: entries.map(([k, v]) => [text(k, `${at}.traits`), text(v, `${at}.traits.${k.slice(0, 40)}`)]) };
    });
    const won = deals.filter((d) => d.won).length;
    const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
    const base = { deals: deals.length, won, win_rate: pct(won, deals.length) };
    if (!won || won === deals.length)
        return {
            text: deals.length ? `All ${deals.length} deals are ${won ? "won" : "lost"}. Without both won and lost deals there is nothing to compare.` : "No deals were sent. Add closed deals, won and lost.",
            data: { ...base, segments: [] },
        };
    const by = new Map();
    const known = new Map();
    for (const d of deals)
        for (const [trait, value] of new Map(d.traits)) {
            const t = trait.toLowerCase();
            const k = JSON.stringify([t, value.toLowerCase()]);
            const s = by.get(k) ?? { trait: t, value, deals: 0, won: 0, amounts: [], known: 0, knownWon: 0 };
            s.deals++;
            if (d.won) {
                s.won++;
                if (d.amount !== null)
                    s.amounts.push(d.amount);
            }
            by.set(k, s);
            const all = known.get(t) ?? { deals: 0, won: 0 };
            all.deals++;
            if (d.won)
                all.won++;
            known.set(t, all);
        }
    const out = [...by.values()].map((s) => {
        const all = known.get(s.trait);
        const n2 = all.deals - s.deals, w2 = all.won - s.won;
        const p = all.won / all.deals;
        const z = n2 ? (s.won / s.deals - w2 / n2) / Math.sqrt(p * (1 - p) * (1 / s.deals + 1 / n2)) : 0;
        const enough = s.deals >= 10 && n2 >= 10;
        return {
            trait: s.trait, value: s.value, deals: s.deals, won: s.won, win_rate: pct(s.won, s.deals), win_rate_others: n2 ? pct(w2, n2) : null,
            average_won: s.amounts.length ? Math.round(s.amounts.reduce((x, y) => x + y, 0) / s.amounts.length) : null,
            evidence: !enough ? "too few deals" : Math.abs(z) >= 1.96 ? (z > 0 ? "clearly better" : "clearly worse") : "no clear difference",
        };
    });
    const order = ["clearly better", "clearly worse", "no clear difference", "too few deals"];
    out.sort((x, y) => order.indexOf(x.evidence) - order.indexOf(y.evidence) || y.win_rate - x.win_rate || y.deals - x.deals);
    const shown = out.slice(0, 60);
    return {
        text: [`${won} of ${deals.length} deals won (${base.win_rate}%). Win rate per trait, compared with all other deals:`,
            ...shown.map((s) => `- ${s.trait} = ${s.value}: ${s.win_rate}% (${s.won} of ${s.deals})${s.win_rate_others === null ? "" : `, others ${s.win_rate_others}%`}. ${s.evidence[0].toUpperCase()}${s.evidence.slice(1)}.${s.average_won === null ? "" : ` Average won deal: ${num(s.average_won)}.`}`),
            ...(out.length > shown.length ? [`${out.length - shown.length} more segments are not listed. Use fewer, larger groups.`] : []),
            "A higher win rate shows a pattern in past deals, not its cause."].join("\n"),
        data: { ...base, segments: shown },
    };
}
const say = (m) => m.kind === "entity" ? `an export of ${kindOf(m.entity)}`
    : m.kind === "field" ? `a "${m.field}" column in ${kindOf(m.entity)}`
        : `a column in ${kindOf(m.from)} with the id of the ${m.to.toLowerCase()}`;
function check(a) {
    only(a, ["exports"]);
    if (!Array.isArray(a.exports) || !a.exports.length)
        throw new InputError("exports is required: one entry per file, with kind and columns.");
    if (a.exports.length > 20)
        throw new InputError("At most 20 exports fit in one call.");
    const columns = new Map();
    const sources = a.exports.map((e, i) => {
        const at = `exports[${i}]`;
        const entity = isObj(e) && typeof e.kind === "string" && Object.hasOwn(KINDS, e.kind) ? KINDS[e.kind] : undefined;
        if (!isObj(e) || !entity)
            throw new InputError(`${at}.kind must be one of: ${Object.keys(KINDS).join(", ")}.`);
        if (!Array.isArray(e.columns) || !e.columns.length || e.columns.length > 200)
            throw new InputError(`${at}.columns must list 1 to 200 column names.`);
        columns.set(String(i), e.columns.map((c, j) => text(c, `${at}.columns[${j}]`)));
        return { name: String(i), path: "", entity };
    });
    let o = ground(sources, (s) => columns.get(s.name));
    const store = Store.fromRows(Object.fromEntries(sources.map((s) => [s.name, { entity: s.entity, rows: [] }])));
    /* a column that is there but not in the starter is used, not reported missing */
    const find = (entity, field) => {
        for (const s of sources)
            if (s.entity === entity) {
                const column = matchColumn(field, columns.get(s.name));
                if (column)
                    return { source: s.name, column };
            }
        return undefined;
    };
    const seen = new Set();
    for (let more = true; more;) {
        more = false;
        for (const m of audit(o, store).decisions.flatMap((d) => d.missing)) {
            const key = JSON.stringify(m);
            if (m.kind === "entity" || seen.has(key))
                continue;
            seen.add(key);
            const hit = m.kind === "field" ? find(m.entity, m.field) : find(m.from, `${m.to.toLowerCase()}_id`);
            if (!hit)
                continue;
            const c = m.kind === "field" ? { op: "add_field", entity: m.entity, field: m.field, type: "string", ...hit, reason: "" } : { op: "add_relation", from: m.from, to: m.to, via: `${m.to.toLowerCase()}_id`, ...hit, reason: "" };
            o = apply(o, c);
            more = true;
        }
    }
    const r = audit(o, store);
    const slim = (d) => ({ decision: d.decision, owner: d.owner, cadence: d.cadence, status: d.status, missing: d.missing.map(say) });
    const decisions = r.decisions.map(slim);
    const next = r.next.map((n) => ({ add: say(n.missing), unlocks: n.unlocks }));
    const part = (status, title) => {
        const ds = decisions.filter((d) => d.status === status);
        return ds.length ? [`${title}:`, ...ds.map((d) => `- ${d.decision}${d.missing.length ? ` Missing: ${d.missing.join("; ")}.` : ""}`)] : [];
    };
    const ready = decisions.filter((d) => d.status === "ready").length;
    return {
        text: [`${ready} of ${decisions.length} decisions can be answered with these exports. This checks the columns, not whether the rows are complete.`,
            ...part("ready", "Ready"), ...part("partial", "Partly"), ...part("blocked", "Not yet"),
            ...(next.length ? ["Add next:", ...next.slice(0, 3).map((n) => `- ${n.add} (helps with ${n.unlocks.length} decision${n.unlocks.length === 1 ? "" : "s"})`)] : [])].join("\n"),
        data: { ready, total: decisions.length, decisions, add_next: next },
    };
}
function example(a) {
    only(a, []);
    const now = "2026-07-01";
    const s = (account, type, date) => ({ account, type, date });
    const accounts = rank({
        today: now,
        signals: [s("Nordlicht Example", "pricing_page", "2026-06-29"), s("Nordlicht Example", "hiring", "2026-06-24"), s("Nordlicht Example", "funding_round", "2026-06-18"),
            s("Brennwerk Example", "pricing_page", "2026-06-27"), s("Brennwerk Example", "hiring", "2026-06-11"), s("Hafenkontor Example", "pricing_page", "2026-06-30")],
        touches: [{ account: "Brennwerk Example", channel: "email", date: "2026-06-20" }],
        owners: [{ account: "Nordlicht Example", owner: "Team North" }],
    });
    const m = (channel, n) => Array.from({ length: n }, () => ({ channel, date: "2026-06-10" }));
    const cost = channels({ today: now, costs: [{ channel: "google_ads", date: "2026-06-01", amount: 3000 }, { channel: "events", date: "2026-05-20", amount: 4000 }, { channel: "outbound", date: "2026-06-01", amount: 1200 }], meetings: [...m("google_ads", 6), ...m("outbound", 6)] });
    const deal = (industry, wins, losses) => Array.from({ length: wins + losses }, (_, i) => ({ won: i < wins, traits: { industry } }));
    const fit = segments({ deals: [...deal("Logistics", 9, 6), ...deal("Retail", 3, 17)] });
    return { text: `Example with made-up companies and numbers.\n\nWho fits\n${fit.text}\n\nWho to contact this week\n${accounts.text}\n\nWhat works\n${cost.text}`, data: { example: true, compare_segments: fit.data, rank_accounts: accounts.data, compare_channels: cost.data } };
}
const RUN = { check_exports: check, rank_accounts: rank, compare_channels: channels, compare_segments: segments, show_example: example };
/* ------------------------------------------------------------- protocol */
/** one JSON-RPC message in, one answer out; null when nothing is to be sent */
export function handleHosted(msg, version) {
    const error = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
    if (!isObj(msg))
        return error(null, -32600, "Invalid request: send one JSON-RPC object.");
    const { id, method } = msg;
    if (typeof method !== "string")
        return "result" in msg || "error" in msg ? null : error(id, -32600, "Invalid request: method is missing.");
    if (id === undefined)
        return null;
    if (typeof id !== "string" && typeof id !== "number")
        return error(null, -32600, "Invalid request: id must be a string or a number.");
    if (msg.jsonrpc !== "2.0")
        return error(id, -32600, 'Invalid request: jsonrpc must be "2.0".');
    const p = isObj(msg.params) ? msg.params : {};
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    if (method === "initialize")
        return ok({
            protocolVersion: HOSTED_PROTOCOLS.includes(String(p.protocolVersion)) ? p.protocolVersion : HOSTED_PROTOCOLS[0],
            capabilities: { tools: {} },
            serverInfo: { name: "allbound-motion", title: "Allbound Motion", version, websiteUrl: "https://www.aiporate.com" },
            instructions: HOSTED_INSTRUCTIONS,
        });
    if (method === "ping")
        return ok({});
    if (method === "tools/list")
        return ok({ tools: HOSTED_TOOLS });
    if (method !== "tools/call")
        return error(id, -32601, `Method not found: ${method.slice(0, 60)}`);
    const run = typeof p.name === "string" && Object.hasOwn(RUN, p.name) ? RUN[p.name] : undefined;
    if (!run)
        return error(id, -32602, `Unknown tool. Available: ${Object.keys(RUN).join(", ")}.`);
    try {
        const r = run(isObj(p.arguments) ? p.arguments : {});
        return ok({ content: [{ type: "text", text: r.text }], structuredContent: r.data, isError: false });
    }
    catch (e) {
        if (e instanceof InputError)
            return ok({ content: [{ type: "text", text: e.message }], isError: true });
        return ok({ content: [{ type: "text", text: "The calculation failed on our side. Your rows were not kept. Please report it: https://github.com/aiporator/allbound-motion/issues" }], isError: true });
    }
}

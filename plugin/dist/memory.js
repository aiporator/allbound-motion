import { createHash } from "node:crypto";
export function memoryConfig(c = {}) {
    const url = process.env.HINDSIGHT_URL || c.memory?.url;
    if (!url)
        return undefined;
    const keyEnv = c.memory?.apiKeyEnv ?? "HINDSIGHT_API_KEY";
    return { url: url.replace(/\/+$/, ""), bank: process.env.HINDSIGHT_BANK || c.memory?.bank || "allbound", apiKey: process.env[keyEnv] || undefined };
}
export class Memory {
    cfg;
    constructor(cfg) {
        this.cfg = cfg;
    }
    async call(path, body, timeoutMs = 120_000, method = body === undefined ? "GET" : "POST") {
        const headers = { "content-type": "application/json" };
        if (this.cfg.apiKey)
            headers.authorization = `Bearer ${this.cfg.apiKey}`;
        const res = await fetch(this.cfg.url + path, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
        const text = await res.text();
        if (!res.ok) {
            let detail = text.slice(0, 300);
            try {
                const j = JSON.parse(text);
                if (typeof j.detail === "string")
                    detail = j.detail;
            }
            catch { /* not json */ }
            throw Object.assign(new Error(`Hindsight ${res.status} on ${path}: ${detail}`), { reached: true, status: res.status });
        }
        return (text ? JSON.parse(text) : {});
    }
    bankPath(rest) {
        return `/v1/default/banks/${encodeURIComponent(this.cfg.bank)}${rest}`;
    }
    health() {
        return this.call("/health", undefined, 10_000);
    }
    /** stores items; Hindsight extracts facts, entities and time. Upserts by document_id. */
    async retain(items, { wait = false } = {}) {
        let sent = 0;
        for (let i = 0; i < items.length; i += 50) {
            const chunk = items.slice(i, i + 50);
            await this.call(this.bankPath("/memories"), { items: chunk, async: !wait });
            sent += chunk.length;
        }
        return { sent };
    }
    /** removes documents Allbound wrote, with every fact Hindsight drew from them. One that is not there is fine. */
    async forget(documentIds) {
        let removed = 0;
        for (const d of documentIds) {
            try {
                await this.call(this.bankPath(`/documents/${encodeURIComponent(d)}`), undefined, 60_000, "DELETE");
                removed++;
            }
            catch (e) {
                if (e.status !== 404)
                    throw e;
            }
        }
        return { removed };
    }
    async recall(query, { maxTokens = 2048, types } = {}) {
        const r = await this.call(this.bankPath("/memories/recall"), { query, max_tokens: maxTokens, ...(types ? { types } : {}) });
        return (r.results ?? []).map(({ id, text, type, occurred_start }) => ({ id, text, type, occurred_start }));
    }
    async reflect(query, context) {
        const r = await this.call(this.bankPath("/reflect"), { query, ...(context ? { context } : {}) }, 300_000);
        return { text: r.text ?? "", abstained: Boolean(r.abstained) };
    }
}
const id = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
const day = (v) => String(v ?? "").slice(0, 10);
/** One fact per account that was worked: who it is, what signals and touches it saw, and what came of it. */
export function outcomeItems(o, store) {
    const group = (entity) => {
        const m = new Map();
        if (!o.entities.some((e) => e.name === entity))
            return m;
        for (const r of store.rows(o, entity)) {
            const k = String(r.account_id ?? "");
            if (k)
                m.set(k, [...(m.get(k) ?? []), r]);
        }
        return m;
    };
    const signals = group("Signal"), touches = group("Touch"), meetings = group("Meeting"), revenue = group("Revenue");
    const items = [];
    for (const a of store.rows(o, "Account")) {
        const key = String(a.id);
        const t = touches.get(key) ?? [], m = meetings.get(key) ?? [];
        if (!t.length && !m.length)
            continue;
        const s = signals.get(key) ?? [], r = revenue.get(key) ?? [];
        const list = (rows, f) => rows.map((x) => `${x[f] ?? "?"} ${day(x.date)}`.trim()).sort((x, y) => x.slice(-10).localeCompare(y.slice(-10))).join(", ");
        const who = [a.industry && `industry ${a.industry}`, a.employees && `${a.employees} employees`].filter(Boolean).join(", ");
        const parts = [
            `Account ${a.name ?? key}${a.domain ? ` (${a.domain})` : ""}${who ? `, ${who}` : ""}.`,
            s.length ? `Buying signals: ${list(s, "type")}.` : "No buying signals recorded.",
            t.length ? `Touches: ${list(t, "channel")}.` : "No touches recorded.",
            m.length ? `Meetings booked: ${list(m, "source")}.` : `No meeting after ${t.length} touch${t.length === 1 ? "" : "es"}.`,
            r.length ? `Closed revenue: ${r.map((x) => `${x.amount} on ${day(x.date)}`).join(", ")}.` : "",
        ];
        const dates = [...s, ...t, ...m, ...r].map((x) => day(x.date)).filter(Boolean).sort();
        items.push({
            content: parts.filter(Boolean).join(" "),
            context: "GTM outcome per account: signals, touches by channel, meetings and revenue",
            timestamp: dates.at(-1) ? `${dates.at(-1)}T00:00:00Z` : undefined,
            document_id: `account-${id(key)}`,
            tags: ["allbound", "outcome"],
            metadata: { account_id: key, ...(a.industry ? { industry: String(a.industry) } : {}) },
        });
    }
    return items;
}
/** Each agent question the ontology could not answer, as the agent's own experience. */
export function missItems(t) {
    return t.filter((x) => !x.ok).map((x) => ({
        content: `An agent (${x.actor}) asked${x.query.question ? ` "${x.query.question}"` : ""} for ${x.query.measure}${x.query.by?.length ? ` by ${x.query.by.join(", ")}` : ""}. Ontology v${x.version} could not answer: missing ${x.missing.map(missLabel).join(", ")}.`,
        context: "agent question the GTM data could not answer yet",
        timestamp: x.at,
        document_id: `miss-${id(x.at, x.query)}`,
        tags: ["allbound", "miss"],
    }));
}
function missLabel(m) {
    return m.kind === "relation" ? `relation ${m.from} -> ${m.to}` : m.kind === "field" ? `${m.entity}.${m.field}` : `entity ${m.entity}`;
}
export const LEARN_QUESTIONS = [
    "Which channels and orders of touches most often come before a booked meeting, and for which industries and company sizes?",
    "Which buying signals, alone or stacked, most often come before a meeting?",
    "Where did repeated touches produce no meeting, and what do those accounts have in common?",
    "What do agents keep asking that the GTM data cannot answer yet?",
];
const LEARN_CONTEXT = "Answer only from the retained facts. Name the accounts or counts behind each claim, and say plainly when the evidence is thin.";
export async function learnings(mem, questions = LEARN_QUESTIONS) {
    const out = [];
    for (const q of questions) {
        const r = await mem.reflect(q, LEARN_CONTEXT);
        out.push({ question: q, answer: r.text.trim(), abstained: r.abstained });
    }
    return out;
}
export function learningsMarkdown(bank, rows, at = new Date().toISOString().slice(0, 10)) {
    return [
        `# Learnings · ${at}`,
        "",
        `Written by \`allbound memory learnings\` from the Hindsight bank \`${bank}\`. Review before acting: these are patterns in your own outcomes, not rules. Keep one with \`allbound lessons add --q "..."\`.`,
        "",
        ...rows.flatMap((r) => [`## ${r.question}`, "", r.abstained || !r.answer ? "_Not enough evidence yet._" : r.answer, ""]),
    ].join("\n");
}

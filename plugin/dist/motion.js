import { createHash } from "node:crypto";
export function rankAccounts(o, store, { days = 30, minSignals = 2, now = new Date().toISOString().slice(0, 10) } = {}) {
    const since = new Date(Date.parse(now) - days * 864e5).toISOString().slice(0, 10);
    const accounts = store.rows(o, "Account");
    const by = (rows, key = "account_id") => {
        const m = new Map();
        for (const r of rows) {
            const k = String(r[key]);
            m.set(k, [...(m.get(k) ?? []), r]);
        }
        return m;
    };
    const signals = by(store.rows(o, "Signal").filter((r) => r.date && String(r.date) >= since && String(r.date) <= now));
    const touches = by(store.rows(o, "Touch").filter((r) => r.date && String(r.date) >= since && String(r.date) <= now));
    // a meeting in the last 60 days means a live conversation: the owner leads
    const recent = new Date(Date.parse(now) - 60 * 864e5).toISOString().slice(0, 10);
    const meetings = by(store.rows(o, "Meeting").filter((r) => r.date && String(r.date) >= recent && String(r.date) <= now));
    const out = [];
    for (const a of accounts) {
        const id = String(a.id);
        const sig = signals.get(id) ?? [];
        if (sig.length < minSignals)
            continue;
        const types = [...new Set(sig.map((s) => String(s.type)))];
        const last = sig.map((s) => String(s.date)).sort().at(-1) ?? null;
        const recency = last ? Math.max(0, 1 - (Date.parse(now) - Date.parse(last)) / (days * 864e5)) : 0;
        const touched = [...new Set((touches.get(id) ?? []).map((t) => String(t.channel)))];
        const met = (meetings.get(id) ?? []).length;
        const score = Math.round((types.length * 3 + sig.length + recency * 4 - (met ? 6 : 0)) * 10) / 10;
        out.push({
            id,
            name: String(a.name ?? id),
            owner: a.owner ?? null,
            score,
            signals: sig.length,
            types,
            last_signal: last,
            touched,
            meetings: met,
            why: `${sig.length} signals of ${types.length} kinds (${types.join(", ")}) in ${days} days, last on ${last}.`,
            next: {
                outbound: met ? "In conversation. Hold sequences, let the owner lead." : touched.some((c) => /email|linkedin/i.test(c)) ? "Already in a sequence. Next step uses the newest signal as the reason to write." : "Start a sequence. Open with the newest signal.",
                inbound: `Route visits from this account to ${a.owner ?? "the account owner"} the same day.`,
                ads: touched.some((c) => /ads?$/i.test(c)) ? "In the audience. Keep it warm." : "Add to the matched audience a week before the first message.",
            },
        });
    }
    return out.sort((a, b) => b.score - a.score);
}
/** contacts of ranked accounts, emails normalised and SHA-256 hashed, the
    format LinkedIn and Meta matched audiences accept */
export function audience(o, store, accounts) {
    const ids = new Set(accounts.map((a) => a.id));
    return store
        .rows(o, "Contact")
        .filter((c) => ids.has(String(c.account_id)) && c.email)
        .map((c) => ({ account_id: String(c.account_id), email_sha256: createHash("sha256").update(String(c.email).trim().toLowerCase()).digest("hex") }));
}

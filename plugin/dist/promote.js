/** accounts a channel must have touched in a segment before it counts */
export const MIN_ACCOUNTS = 5;
/** a channel that clearly books: at least 2 meetings and 20% of the accounts touched */
export const won = (t) => t.booked >= 2 && t.booked / t.touched >= 0.2;
/** outcome:<segment>:<won>><lost>, the key of a lesson taken from the exports */
export function parseOutcome(key = "") {
    const m = /^outcome:(.*):([^:>]+)>([^:>]+)$/.exec(key);
    return m ? { segment: m[1], won: m[2], lost: m[3] } : undefined;
}
const day = (v) => String(v ?? "").slice(0, 10);
/** what the exports show per segment and channel */
export function outcomeTallies(o, store) {
    const tally = new Map();
    const names = new Map([["all", "all"]]);
    const has = (e) => o.entities.some((x) => x.name === e);
    if (!has("Account") || !has("Touch") || !has("Meeting"))
        return { tallies: tally, names, latest: "" };
    const segment = new Map();
    for (const a of store.rows(o, "Account"))
        segment.set(String(a.id), String(a.industry ?? "").trim());
    /* the first touch per account and channel, and every meeting date per account */
    const first = new Map();
    let latest = "";
    for (const t of store.rows(o, "Touch")) {
        const acc = String(t.account_id ?? ""), ch = String(t.channel ?? "").trim(), d = day(t.date);
        if (!acc || !ch || !d)
            continue;
        const m = first.get(acc) ?? new Map();
        if (!m.has(ch) || d < m.get(ch))
            m.set(ch, d);
        first.set(acc, m);
        if (d > latest)
            latest = d;
    }
    const meetings = new Map();
    for (const r of store.rows(o, "Meeting")) {
        const acc = String(r.account_id ?? ""), d = day(r.date);
        if (!acc || !d)
            continue;
        meetings.set(acc, [...(meetings.get(acc) ?? []), d]);
        if (d > latest)
            latest = d;
    }
    /* per segment and channel: accounts touched, and accounts with a meeting on or after that first touch */
    const count = (seg, ch, booked) => {
        const s = tally.get(seg) ?? new Map();
        const t = s.get(ch) ?? { touched: 0, booked: 0 };
        t.touched++;
        if (booked)
            t.booked++;
        s.set(ch, t);
        tally.set(seg, s);
    };
    for (const [acc, chans] of first) {
        const seg = segment.get(acc) ?? "";
        for (const [ch, d] of chans) {
            const booked = (meetings.get(acc) ?? []).some((m) => m >= d);
            count("all", ch, booked);
            /* "Fintech" and "fintech" are one segment */
            if (seg) {
                const k = seg.toLowerCase();
                if (!names.has(k))
                    names.set(k, seg);
                count(k, ch, booked);
            }
        }
    }
    return { tallies: tally, names, latest };
}
export function outcomeCandidates(o, store, { minAccounts = MIN_ACCOUNTS } = {}) {
    const { tallies, names, latest } = outcomeTallies(o, store);
    const out = [];
    for (const [key, chans] of tallies) {
        const seg = names.get(key) ?? key;
        const enough = [...chans].filter(([, t]) => t.touched >= minAccounts);
        const best = enough.filter(([, t]) => won(t)).sort((a, b) => b[1].booked / b[1].touched - a[1].booked / a[1].touched)[0];
        if (!best)
            continue;
        for (const [lost, t] of enough.filter(([, t]) => t.booked === 0)) {
            const n = Math.min(best[1].touched, t.touched);
            const where = seg === "all" ? "Across all accounts" : `In ${seg}`;
            out.push({
                key: `outcome:${key}:${best[0]}>${lost}`,
                content: `${where}, accounts booked meetings after ${best[0]} (${best[1].booked} of ${best[1].touched}) and none after ${lost} (0 of ${t.touched}).`,
                context: `touches and meetings in the exports up to ${latest || "today"}; proposed by allbound lessons promote`,
                kind: "playbook",
                source: "outcome",
                confidence: n >= 30 ? 0.8 : n >= 10 ? 0.7 : 0.6,
                evidence: { segment: seg, won: { channel: best[0], ...best[1] }, lost: { channel: lost, touched: t.touched } },
            });
        }
    }
    return out.sort((a, b) => b.confidence - a.confidence || a.key.localeCompare(b.key));
}
/** candidates nobody has seen yet: a key that was drafted, approved or rejected is never proposed again */
export function newCandidates(cands, lessons) {
    const seen = new Set(lessons.map((l) => l.key).filter(Boolean));
    return cands.filter((c) => !seen.has(c.key));
}

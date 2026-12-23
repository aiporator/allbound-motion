import { overlap, negated, settled, unique, words, lessonStats } from "./lessons.js";
import { MIN_ACCOUNTS, parseOutcome, won } from "./promote.js";
export const CARE_DAYS = 90;
const DAY = 86_400_000;
const seenAt = (l) => [l.decided_at ?? l.at, l.confirmed_at ?? ""].sort().at(-1);
const side = ({ id, content, decided_at, confirmed_at }) => ({ id, content, decided_at, ...(confirmed_at ? { confirmed_at } : {}) });
/** What the exports say today about a lesson `lessons promote` once took from them.
    undefined: too few accounts to say anything, or not that kind of lesson. */
export function evidence(l, tallies) {
    const o = parseOutcome(l.key);
    if (!o)
        return undefined;
    const chans = tallies.get(o.segment);
    const w = chans?.get(o.won), x = chans?.get(o.lost);
    if (!w || !x || w.touched < MIN_ACCOUNTS || x.touched < MIN_ACCOUNTS)
        return undefined;
    const now = `${o.won} ${w.booked} of ${w.touched}, ${o.lost} ${x.booked} of ${x.touched}`;
    /* one stray meeting on the other channel does not overturn a lesson; half the rate does */
    const broken = !won(w) || x.booked / x.touched >= w.booked / w.touched / 2;
    return { holds: !broken && x.booked === 0, broken, now };
}
/* the same thing in other words. Two outcomes from the exports never are:
   their sentences look alike, but the segment or the channels differ. */
function alike(a, b) {
    if ((a.key && b.key) || negated(a.content) !== negated(b.content))
        return false;
    const x = words(a.content), y = words(b.content);
    if (Math.min(x.size, y.size) < 3)
        return false;
    const shared = [...x].filter((w) => y.has(w)).length;
    return overlap(a.content, b.content) === 1 || shared / (x.size + y.size - shared) >= 0.75;
}
export function care(all, { tallies, days = CARE_DAYS, now = new Date() } = {}) {
    if (!Number.isFinite(days) || days < 1)
        throw new Error("--days is a number of days, 1 or more.");
    if (Number.isNaN(now.getTime()))
        throw new Error("--now is a date like 2027-01-31.");
    const approved = unique(all.filter((l) => l.status === "approved"));
    const byId = new Map(approved.map((l) => [l.id, l]));
    const items = [];
    /* a lesson comes up once, for its strongest reason */
    const up = new Set();
    const add = (why, detail, a, b) => {
        if (up.has(a.id) || (b && up.has(b.id)))
            return;
        up.add(a.id);
        if (b)
            up.add(b.id);
        items.push({ why, detail, lesson: side(a), ...(b ? { other: side(b) } : {}) });
    };
    const age = (iso) => Math.floor((now.getTime() - Date.parse(iso)) / DAY);
    const holds = new Set();
    if (tallies) {
        for (const l of approved) {
            const e = evidence(l, tallies);
            if (e?.holds)
                holds.add(l.id);
            /* kept on purpose, although the data says otherwise: quiet until it is old again */
            else if (e?.broken && !(l.confirmed_at && age(l.confirmed_at) < days))
                add("data", e.now, l);
        }
    }
    for (const c of lessonStats(all).conflicts)
        add("conflict", c.why, byId.get(c.a), byId.get(c.b));
    for (let i = 0; i < approved.length; i++) {
        for (let j = i + 1; j < approved.length; j++) {
            if (alike(approved[i], approved[j]) && !settled(approved[i], approved[j]))
                add("duplicate", "nearly the same words", approved[i], approved[j]);
        }
    }
    /* what the exports still show needs nobody's time */
    for (const l of approved.filter((x) => !holds.has(x.id) && age(seenAt(x)) >= days).sort((a, b) => seenAt(a).localeCompare(seenAt(b)))) {
        add("age", `last looked at ${age(seenAt(l))} days ago`, l);
    }
    return { checked: approved.length, items };
}

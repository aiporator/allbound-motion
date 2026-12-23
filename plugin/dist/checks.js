/* The checks a draft has to pass. Plain rules, no model: the same text gets
   the same answer every time, in the same words, so an agent can fix exactly
   what is named and a person can trust a pass. No imports, so the check on
   www.aiporate.com/factory runs this file in the browser.

   What it cannot see: a claim without a digit ("the best", "ten times"),
   irony, taste. That is what the review station (review.ts) and the person
   are for. */
const URLS = /\bhttps?:\/\/[^\s<>()\]"']+|\bwww\.[^\s<>()\]"']+/giu;
const EMAILS = /[^\s@<>()"']+@[^\s@<>()"']+\.[a-z]{2,}/giu;
const CUR = { "€": "€", eur: "€", euro: "€", euros: "€", "$": "$", usd: "$", dollar: "$", dollars: "$", "£": "£", gbp: "£", chf: "chf", "%": "%", percent: "%", prozent: "%" };
const UNIT = "%|€|\\$|£|(?:percent|prozent|eur|euros?|usd|dollars?|gbp|chf)(?!\\p{L})";
const NUM = new RegExp(`(?<![\\p{L}\\d.,])(?:([€$£]|(?:eur|usd|gbp|chf)(?=\\s))\\s?)?(\\d[\\d.,'’]*\\d|\\d)(?!\\d)(?:(k|m|bn)(?!\\p{L}))?(?:\\s?(${UNIT}))?`, "giu");
function value(raw) {
    const s = raw.replace(/['’]/g, "");
    if (/^\d{1,3}([.,]\d{3})+$/.test(s))
        return Number(s.replace(/[.,]/g, ""));
    const dec = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
    return dec < 0 ? Number(s) : Number(`${s.slice(0, dec).replace(/[.,]/g, "")}.${s.slice(dec + 1)}`);
}
/** the numbers in a text, with their currency or percent sign, so €29 and 29% stay two things */
export function numbers(text) {
    const t = text
        .replace(URLS, " ").replace(EMAILS, " ")
        .replace(/^\s*\d{1,2}[.)]\s/gm, " ") // list markers
        .replace(/(\d[\d.,]*)\s?[-–]\s?(\d[\d.,]*\s?(%|€|\$|£))/g, "$1$3 $2") // 20–30% is two percentages
        .replace(/([€$£])\s?(\d[\d.,]*)\s?[-–]\s?(\d)/g, "$1$2 $1$3");
    return [...t.matchAll(NUM)].map((m) => {
        const unit = CUR[(m[1] ?? m[4] ?? "").toLowerCase()] ?? "";
        const n = value(m[2]) * ({ k: 1e3, m: 1e6, bn: 1e9 }[(m[3] ?? "").toLowerCase()] ?? 1);
        return { raw: m[0].trim(), key: `${unit}${n}` };
    });
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function saysNever(text, phrase) {
    const open = phrase.endsWith("*");
    const p = (open ? phrase.slice(0, -1) : phrase).trim();
    if (!p)
        return undefined;
    return new RegExp(`(?<![\\p{L}\\p{N}])${esc(p).replace(/\s+/g, "\\s+")}${open ? "\\p{L}*" : ""}(?![\\p{L}\\p{N}])`, "iu").exec(text)?.[0];
}
/** a text cut into sentences; a new line also ends one */
export const sentences = (text) => text.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const host = (u) => u.replace(/^https?:\/\//i, "").split(/[/?#:]/)[0].toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
export function check(text, r) {
    const t = text.trim();
    if (!t)
        return [{ rule: "empty", says: "There is no text." }];
    const out = [];
    for (const n of r.never ?? []) {
        const hit = saysNever(t, n);
        if (hit)
            out.push({ rule: "never", found: hit, says: `“${hit}” is on the never list. Say it another way.` });
    }
    if (r.facts) {
        const ok = new Set(r.facts.flatMap((f) => numbers(f).map((n) => n.key)));
        const seen = new Set();
        for (const n of numbers(t)) {
            if (ok.has(n.key) || seen.has(n.key))
                continue;
            seen.add(n.key);
            out.push({ rule: "number", found: n.raw, says: `“${n.raw}” is not in the facts. Use a number that is, or leave it out.` });
        }
    }
    if (r.links) {
        const hosts = r.links.map(host);
        for (const u of new Set(t.match(URLS) ?? [])) {
            const h = host(u);
            if (!hosts.some((x) => h === x || h.endsWith(`.${x}`)))
                out.push({ rule: "link", found: u, says: `Links go to ${r.links.join(", ") || "nowhere"} only.` });
        }
    }
    for (const m of r.must ?? [])
        if (!t.toLowerCase().includes(m.toLowerCase()))
            out.push({ rule: "must", found: m, says: `“${m}” has to be in it.` });
    if (r.max_chars && t.length > r.max_chars)
        out.push({ rule: "too_long", says: `${t.length} characters, ${r.max_chars} at most. Cut ${t.length - r.max_chars}.` });
    if (r.min_chars && t.length < r.min_chars)
        out.push({ rule: "too_short", says: `${t.length} characters, at least ${r.min_chars}.` });
    if (r.max_sentence_words) {
        for (const s of sentences(t.replace(URLS, "link"))) {
            const w = s.split(/\s+/);
            if (w.length > r.max_sentence_words)
                out.push({ rule: "sentence", found: `${w.slice(0, 5).join(" ")} …`, says: `This sentence has ${w.length} words, ${r.max_sentence_words} at most. Split it.` });
        }
    }
    const mail = t.match(EMAILS)?.[0];
    if (mail)
        out.push({ rule: "email", found: mail, says: "No email addresses in content." });
    return out;
}

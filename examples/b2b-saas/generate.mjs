// Writes the example dataset. Deterministic: same seed, same files.
// Every company and person here is fictional.
import { writeFileSync, mkdirSync } from "node:fs";
let s = 42;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const day = (from, to) => { const a = Date.parse(from), b = Date.parse(to); return new Date(a + rnd() * (b - a)).toISOString().slice(0, 10); };
const csv = (rows) => [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map((v) => /[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(","))].join("\n") + "\n";

const names = ["Nordlicht Logistik", "Brennwerk Systems", "Talwerk Software", "Kranich Health", "Feldmark Energy", "Lindgrün Retail", "Ostwind Payments", "Silberfluss Analytics", "Hafenkante Media", "Bergquelle Foods", "Morgenrot Robotics", "Weitblick Insurance", "Sternhagel Security", "Uferweg Mobility"];
const industries = ["SaaS", "Logistics", "Healthcare", "Energy", "Retail", "Fintech", "Manufacturing", "Insurance"];
const owners = ["lena", "jonas", "mira"];
const accounts = names.map((n, i) => ({ account_id: `acc_${String(i + 1).padStart(2, "0")}`, company_name: n, website: n.toLowerCase().split(" ")[0] + ".example", industry: pick(industries), headcount: 50 + Math.floor(rnd() * 1950), owner: owners[i % 3] }));
const first = ["Anna", "Ben", "Clara", "David", "Eva", "Felix", "Greta", "Hanna", "Ivo", "Jana", "Karl", "Lea"];
const titles = ["Head of Marketing", "VP Sales", "RevOps Lead", "CMO", "Head of Growth", "Demand Gen Manager"];
const contacts = [];
accounts.forEach((a, i) => { const n = 1 + (i % 3); for (let j = 0; j < n; j++) { const f = pick(first); contacts.push({ id: `con_${contacts.length + 1}`, company_id: a.account_id, full_name: `${f} Beispiel`, title: pick(titles), email: `${f.toLowerCase()}.${j}@${a.website}` }); } });
const sigTypes = ["pricing_page_visit", "job_post_sales", "funding_round", "intent_topic", "competitor_review", "webinar_signup"];
const signals = [];
accounts.forEach((a, i) => { const n = i < 6 ? 3 + (i % 3) : i % 2; for (let j = 0; j < n; j++) signals.push({ id: `sig_${signals.length + 1}`, account_id: a.account_id, signal_type: pick(sigTypes), date: day("2026-05-20", "2026-06-28") }); });
const channels = ["linkedin_ads", "google_ads", "email", "linkedin_dm", "events"];
const touches = [];
for (let i = 0; i < 70; i++) { const a = pick(accounts); touches.push({ id: `tch_${i + 1}`, account_id: a.account_id, channel: pick(channels), date: day("2026-04-01", "2026-06-28") }); }
const costCh = { linkedin_ads: 5200, google_ads: 3100, email: 900, linkedin_dm: 1200, events: 4000 };
const costs = [];
for (const m of ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]) for (const [ch, base] of Object.entries(costCh)) { const q2 = m >= "2026-04" ? (ch === "linkedin_ads" ? 1.6 : ch === "events" ? 1.3 : 1.0) : 1; costs.push({ id: `cst_${costs.length + 1}`, date: `${m}-28`, channel: ch, amount_eur: Math.round(base * q2 * (0.9 + rnd() * 0.2)) }); }
const meetings = [];
for (let i = 0; i < 12; i++) { const a = pick(accounts); meetings.push({ id: `mtg_${i + 1}`, account_id: a.account_id, date: day("2026-01-10", "2026-06-28"), source: pick(channels) }); }
const revenue = meetings.filter((_, i) => i % 4 === 0).map((m, i) => ({ id: `rev_${i + 1}`, account_id: m.account_id, date: day("2026-03-01", "2026-06-30"), arr: 12000 + Math.round(rnd() * 48000) }));

mkdirSync(new URL("./data/", import.meta.url), { recursive: true });
for (const [f, rows] of Object.entries({ accounts, contacts, signals, touches, costs, meetings, revenue })) writeFileSync(new URL(`./data/${f}.csv`, import.meta.url), csv(rows));
console.log("wrote", Object.keys({ accounts, contacts, signals, touches, costs, meetings, revenue }).join(", "));

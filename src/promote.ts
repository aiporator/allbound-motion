import type { Ontology, Row } from "./types.ts";
import type { Store } from "./store.ts";
import type { FullLesson } from "./lessons.ts";

/* The promotion gate. PlugMem (arXiv:2603.03296) learns only from a failure
   that turned into a success, and writes nothing otherwise: "default
   emission: 0". The GTM version of that delta: in one segment, a channel
   that booked meetings next to a channel that booked none, both with enough
   accounts to mean something. Anything thinner proposes nothing.

   It only proposes. Candidates become drafts with --write, and a person
   approves them like any other lesson. */

export interface Candidate {
  key: string;
  content: string;
  context: string;
  kind: "playbook";
  source: "outcome";
  confidence: number;
  evidence: { segment: string; won: { channel: string; booked: number; touched: number }; lost: { channel: string; touched: number } };
}

export interface PromoteOptions {
  /** accounts a channel must have touched in a segment before it counts */
  minAccounts?: number;
}

const day = (v: unknown) => String(v ?? "").slice(0, 10);

export function outcomeCandidates(o: Ontology, store: Store, { minAccounts = 5 }: PromoteOptions = {}): Candidate[] {
  const has = (e: string) => o.entities.some((x) => x.name === e);
  if (!has("Account") || !has("Touch") || !has("Meeting")) return [];

  const segment = new Map<string, string>();
  for (const a of store.rows(o, "Account")) segment.set(String(a.id), String(a.industry ?? "").trim());

  /* the first touch per account and channel, and every meeting date per account */
  const first = new Map<string, Map<string, string>>();
  let latest = "";
  for (const t of store.rows(o, "Touch")) {
    const acc = String(t.account_id ?? ""), ch = String(t.channel ?? "").trim(), d = day(t.date);
    if (!acc || !ch || !d) continue;
    const m = first.get(acc) ?? new Map<string, string>();
    if (!m.has(ch) || d < m.get(ch)!) m.set(ch, d);
    first.set(acc, m);
    if (d > latest) latest = d;
  }
  const meetings = new Map<string, string[]>();
  for (const r of store.rows(o, "Meeting") as Row[]) {
    const acc = String(r.account_id ?? ""), d = day(r.date);
    if (!acc || !d) continue;
    meetings.set(acc, [...(meetings.get(acc) ?? []), d]);
    if (d > latest) latest = d;
  }

  /* per segment and channel: accounts touched, and accounts with a meeting on or after that first touch */
  type Tally = { touched: number; booked: number };
  const tally = new Map<string, Map<string, Tally>>();
  const count = (seg: string, ch: string, booked: boolean) => {
    const s = tally.get(seg) ?? new Map<string, Tally>();
    const t = s.get(ch) ?? { touched: 0, booked: 0 };
    t.touched++;
    if (booked) t.booked++;
    s.set(ch, t);
    tally.set(seg, s);
  };
  for (const [acc, chans] of first) {
    const seg = segment.get(acc) ?? "";
    for (const [ch, d] of chans) {
      const booked = (meetings.get(acc) ?? []).some((m) => m >= d);
      count("all", ch, booked);
      if (seg) count(seg, ch, booked);
    }
  }

  const out: Candidate[] = [];
  for (const [seg, chans] of tally) {
    const enough = [...chans].filter(([, t]) => t.touched >= minAccounts);
    const won = enough.filter(([, t]) => t.booked >= 2 && t.booked / t.touched >= 0.2).sort((a, b) => b[1].booked / b[1].touched - a[1].booked / a[1].touched)[0];
    if (!won) continue;
    for (const [lost, t] of enough.filter(([, t]) => t.booked === 0)) {
      const n = Math.min(won[1].touched, t.touched);
      const where = seg === "all" ? "Across all accounts" : `In ${seg}`;
      out.push({
        key: `outcome:${seg.toLowerCase()}:${won[0]}>${lost}`,
        content: `${where}, accounts booked meetings after ${won[0]} (${won[1].booked} of ${won[1].touched}) and none after ${lost} (0 of ${t.touched}).`,
        context: `touches and meetings in the exports up to ${latest || "today"}; proposed by allbound lessons promote`,
        kind: "playbook",
        source: "outcome",
        confidence: n >= 30 ? 0.8 : n >= 10 ? 0.7 : 0.6,
        evidence: { segment: seg, won: { channel: won[0], ...won[1] }, lost: { channel: lost, touched: t.touched } },
      });
    }
  }
  return out.sort((a, b) => b.confidence - a.confidence || a.key.localeCompare(b.key));
}

/** candidates nobody has seen yet: a key that was drafted, approved or rejected is never proposed again */
export function newCandidates(cands: Candidate[], lessons: FullLesson[]): Candidate[] {
  const seen = new Set(lessons.map((l) => l.key).filter(Boolean));
  return cands.filter((c) => !seen.has(c.key));
}

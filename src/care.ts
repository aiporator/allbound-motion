import { overlap, negated, settled, unique, words, lessonStats, type FullLesson } from "./lessons.ts";
import { MIN_ACCOUNTS, parseOutcome, won, type Tallies } from "./promote.ts";

/* Memory care. A lesson is approved once and then believed forever, and a
   stale "always do X" does more harm than no lesson. So once a week the
   approved lessons are looked through for four things, and a person gets a
   short list: the exports no longer show it, two of them clash, two of them
   say the same, or nobody has looked at it for a long time.

   It only lists. Agents keep using a lesson until a person decides. */

export type CareReason = "data" | "conflict" | "duplicate" | "age";

type Side = Pick<FullLesson, "id" | "content" | "decided_at" | "confirmed_at">;

export interface CareItem {
  why: CareReason;
  detail: string;
  lesson: Side;
  /** the second lesson of a pair, the newer one */
  other?: Side;
}

export interface Care {
  /** approved lessons looked at */
  checked: number;
  /** what a person should decide on, most urgent first */
  items: CareItem[];
}

export interface CareOptions {
  /** what the exports show per segment and channel; without it that check is left out */
  tallies?: Tallies;
  /** days after which a lesson nobody confirmed comes up again */
  days?: number;
  now?: Date;
}

export const CARE_DAYS = 90;
const DAY = 86_400_000;

const seenAt = (l: FullLesson) => [l.decided_at ?? l.at, l.confirmed_at ?? ""].sort().at(-1)!;
const side = ({ id, content, decided_at, confirmed_at }: FullLesson): Side => ({ id, content, decided_at, ...(confirmed_at ? { confirmed_at } : {}) });

/** What the exports say today about a lesson `lessons promote` once took from them.
    undefined: too few accounts to say anything, or not that kind of lesson. */
export function evidence(l: FullLesson, tallies: Tallies): { holds: boolean; broken: boolean; now: string } | undefined {
  const o = parseOutcome(l.key);
  if (!o) return undefined;
  const chans = tallies.get(o.segment);
  const w = chans?.get(o.won), x = chans?.get(o.lost);
  if (!w || !x || w.touched < MIN_ACCOUNTS || x.touched < MIN_ACCOUNTS) return undefined;
  const now = `${o.won} ${w.booked} of ${w.touched}, ${o.lost} ${x.booked} of ${x.touched}`;
  /* one stray meeting on the other channel does not overturn a lesson; half the rate does */
  const broken = !won(w) || x.booked / x.touched >= w.booked / w.touched / 2;
  return { holds: !broken && x.booked === 0, broken, now };
}

/* the same thing in other words. Two outcomes from the exports never are:
   their sentences look alike, but the segment or the channels differ. */
function alike(a: FullLesson, b: FullLesson): boolean {
  if ((a.key && b.key) || negated(a.content) !== negated(b.content)) return false;
  const x = words(a.content), y = words(b.content);
  if (Math.min(x.size, y.size) < 3) return false;
  const shared = [...x].filter((w) => y.has(w)).length;
  return overlap(a.content, b.content) === 1 || shared / (x.size + y.size - shared) >= 0.75;
}

export function care(all: FullLesson[], { tallies, days = CARE_DAYS, now = new Date() }: CareOptions = {}): Care {
  if (!Number.isFinite(days) || days < 1) throw new Error("--days is a number of days, 1 or more.");
  if (Number.isNaN(now.getTime())) throw new Error("--now is a date like 2027-01-31.");
  const approved = unique(all.filter((l) => l.status === "approved"));
  const byId = new Map(approved.map((l) => [l.id, l]));
  const items: CareItem[] = [];
  /* a lesson comes up once, for its strongest reason */
  const up = new Set<string>();
  const add = (why: CareReason, detail: string, a: FullLesson, b?: FullLesson) => {
    if (up.has(a.id) || (b && up.has(b.id))) return;
    up.add(a.id);
    if (b) up.add(b.id);
    items.push({ why, detail, lesson: side(a), ...(b ? { other: side(b) } : {}) });
  };
  const age = (iso: string) => Math.floor((now.getTime() - Date.parse(iso)) / DAY);

  const holds = new Set<string>();
  if (tallies) {
    for (const l of approved) {
      const e = evidence(l, tallies);
      if (e?.holds) holds.add(l.id);
      /* kept on purpose, although the data says otherwise: quiet until it is old again */
      else if (e?.broken && !(l.confirmed_at && age(l.confirmed_at) < days)) add("data", e.now, l);
    }
  }
  for (const c of lessonStats(all).conflicts) add("conflict", c.why, byId.get(c.a)!, byId.get(c.b)!);
  for (let i = 0; i < approved.length; i++) {
    for (let j = i + 1; j < approved.length; j++) {
      if (alike(approved[i]!, approved[j]!) && !settled(approved[i]!, approved[j]!)) add("duplicate", "nearly the same words", approved[i]!, approved[j]!);
    }
  }
  /* what the exports still show needs nobody's time */
  for (const l of approved.filter((x) => !holds.has(x.id) && age(seenAt(x)) >= days).sort((a, b) => seenAt(a).localeCompare(seenAt(b)))) {
    add("age", `last looked at ${age(seenAt(l))} days ago`, l);
  }
  return { checked: approved.length, items };
}

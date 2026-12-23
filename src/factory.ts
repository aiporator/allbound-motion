import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { check, type Finding, type Rules } from "./checks.ts";
import { Lessons, recall } from "./lessons.ts";
import { claimsIn, factId, outdated, readReview, REVIEW_ANSWER, type Fact, type Proof } from "./review.ts";

/* The content factory: one brief in, one checked piece per channel out.

   It is an orchestrator, not a writer. It never calls a model. Agents ask
   `next`, get one job with only what that job needs, and hand the text back.
   A draft that breaks a rule goes back to its station with the exact reason
   (that is the healing), at most `max_tries` times, then a person looks.
   A review station does not write: it answers, sentence by sentence, which
   fact a claim stands on. One open claim and the piece goes back.
   A finished piece waits for a person; only the CLI approves, and approving
   writes a file. Nothing is ever published from here.

   .allbound/factory.jsonl is append-only like the other logs: the state is
   what you get by reading it from the top, so parallel branches merge. */

export interface Station {
  name: string;
  role: string;
  /** what this station does, in one or two sentences */
  job: string;
  /** "order" runs once per brief, before the pieces; default "piece" runs once per channel */
  per?: "order" | "piece";
  /** true: this station writes nothing. It says for every sentence which fact it stands on. */
  review?: boolean;
}
export interface Channel extends Pick<Rules, "must" | "max_chars" | "min_chars" | "max_sentence_words"> { format: string }
export interface FactoryConfig {
  brand: { name: string; voice: string; never?: string[]; facts: Fact[]; links?: string[]; max_sentence_words?: number };
  channels: Record<string, Channel>;
  stations: Station[];
  max_tries?: number;
  /** folder for approved pieces, default "content" */
  out?: string;
}

export type UnitStatus = "ready" | "stuck" | "waiting" | "approved" | "dropped" | "done";
export interface Unit {
  /** the order id, or order/channel for a piece */
  id: string;
  order: string;
  title: string;
  brief: string;
  channel?: string;
  station: string;
  status: UnitStatus;
  /** 1 on the first try at a station */
  try: number;
  /** 1 until a reviewer sends it back, then one more each time */
  round: number;
  /** goes up with every event, so an old job id never matches */
  seq: number;
  text?: string;
  plan?: string;
  findings: Finding[];
  /** from the last review: each claim in the text and the facts it stands on */
  proof?: Proof[];
  claim?: { by: string; until: number };
}

type Event = { at: string; by: string } & (
  | { type: "order"; id: string; title: string; brief: string; channels: string[] }
  | { type: "claim"; job: string; token: string }
  | { type: "submit"; job: string; text: string; try: number; findings: Finding[]; stuck?: boolean }
  | { type: "review"; job: string; try: number; findings: Finding[]; proof: Proof[]; stuck?: boolean }
  | { type: "back"; unit: string; station: string; findings: Finding[] }
  | { type: "approve" | "drop"; unit: string });

export interface Job {
  job: string;
  order: string;
  channel?: string;
  station: string;
  role: string;
  do: string;
  /** a reviewer gets neither brief nor plan: what they say is not proof */
  brief?: string;
  plan?: string;
  /** the text to work on: the last station's, or the one that came back */
  text?: string;
  /** why it came back. Change what is named here and leave the rest. */
  fix?: Finding[];
  rules?: { voice: string; format?: string } & Rules;
  /** only for a reviewer: the text cut into numbered sentences, the facts, and how to answer */
  sentences?: string[];
  facts?: string[];
  answer?: string;
  lessons?: string[];
}

export const FACTORY_FILE = "factory.json";
const LEASE = 30 * 60_000;
const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const MAX_TEXT = 20_000;

export const FACTORY_TEMPLATE: FactoryConfig = {
  brand: {
    name: "Your brand",
    voice: "Calm and friendly. Short sentences. We talk to one person.",
    never: ["cheap*", "miracle", "best in class"],
    facts: [{ fact: "Example: the day cream costs €29 for 50 ml.", source: "price list, January" }],
    links: ["example.com"],
    max_sentence_words: 20,
  },
  channels: {
    ad: { format: "One headline, one line, one call to action.", max_chars: 180 },
    email: { format: "Subject line first, then a short mail with one link.", max_chars: 900 },
    post: { format: "One idea. The first line has to make sense on its own.", max_chars: 600 },
    product: { format: "Text for the product page: what it is, who it is for, how to use it.", max_chars: 900 },
  },
  stations: [
    { name: "plan", role: "Strategist", per: "order", job: "Read the brief and write the one message all channels share, and why the reader should care. Five sentences at most." },
    { name: "write", role: "Writer", job: "Write the piece for this channel from the plan. Only use facts from the rules." },
    { name: "edit", role: "Editor", job: "You did not write this. Cut what is not needed, make it sound like the voice, and check that it says what the plan says. Return the full text." },
    { name: "review", role: "Reviewer", review: true, job: "You did not write this and you do not rewrite it. Take each sentence and ask: if this were false, would a buyer be misled about the product, the price, the company or what others say? Then it is a claim, also without a number: results, comparisons, superlatives, promises. It passes when a fact carries what a normal reader understands; the wording may differ. If no fact does, or you doubt it, it is open. Greetings, questions, calls to action, scene-setting and remarks about the reader are no claim, unless one hides in them." },
  ],
  max_tries: 3,
  out: "content",
};

export function readFactory(file: string): FactoryConfig {
  let c: FactoryConfig;
  try { c = JSON.parse(readFileSync(file, "utf8")) as FactoryConfig; }
  catch (e) { throw new Error(`${file} does not read as JSON: ${(e as Error).message}`); }
  const bad = (m: string): never => { throw new Error(`${file}: ${m}`); };
  if (!c.brand?.name || !c.brand.voice) bad("brand needs a name and a voice.");
  if (!Array.isArray(c.brand.facts) || c.brand.facts.some((f) => !f?.fact || !f.source)) bad("brand.facts is a list of { fact, source }. A fact without a source is a guess.");
  const chans = Object.keys(c.channels ?? {});
  if (!chans.length) bad("add at least one channel.");
  for (const n of chans) if (!NAME.test(n)) bad(`channel "${n}": letters, digits, - and _ only.`);
  if (!Array.isArray(c.stations) || !c.stations.some((s) => s.per !== "order")) bad("add at least one station that works per piece.");
  const names = c.stations.map((s) => s.name);
  for (const s of c.stations) if (!NAME.test(s.name ?? "") || !s.role || !s.job) bad("every station needs a name, a role and a job.");
  if (new Set(names).size !== names.length) bad("two stations have the same name.");
  for (const [i, s] of c.stations.entries())
    if (s.review && !c.stations.slice(0, i).some((x) => !x.review && (x.per ?? "piece") === (s.per ?? "piece"))) bad(`"${s.name}" reviews, so a station that writes has to come before it.`);
  return c;
}

export class Factory {
  readonly dir: string;
  readonly config: FactoryConfig;
  readonly file: string;
  readonly lessons: Lessons;

  constructor(dir: string, state = join(dir, ".allbound")) {
    this.dir = resolve(dir);
    this.config = readFactory(join(this.dir, FACTORY_FILE));
    this.file = join(state, "factory.jsonl");
    this.lessons = new Lessons(join(state, "lessons.jsonl"));
  }

  private events(): Event[] {
    if (!existsSync(this.file)) return [];
    const all = readFileSync(this.file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Event);
    /* a merge can interleave two branches: time decides, the order in the file breaks ties */
    return all.map((e, i) => ({ e, i })).sort((a, b) => a.e.at.localeCompare(b.e.at) || a.i - b.i).map((x) => x.e);
  }
  private log(e: Event) {
    mkdirSync(dirname(this.file), { recursive: true });
    appendFileSync(this.file, JSON.stringify(e) + "\n");
  }

  private line(per: "order" | "piece") { return this.config.stations.filter((s) => (s.per ?? "piece") === per); }
  /** who corrects what a review found: the last station before it that writes */
  private writerBefore(line: Station[], name = "") {
    const end = line.findIndex((s) => s.name === name);
    return line.slice(0, end < 0 ? undefined : end).filter((s) => !s.review).at(-1)!;
  }
  private stationsOf(u: Unit) { return this.line(u.channel ? "piece" : "order"); }

  /** the state, read from the log */
  units(): Unit[] {
    const us = new Map<string, Unit>();
    const pieces = (o: { id: string; title: string; brief: string }, channels: string[], plan?: string) => {
      for (const channel of channels) {
        const id = `${o.id}/${channel}`;
        us.set(id, { id, order: o.id, title: o.title, brief: o.brief, channel, station: this.line("piece")[0]!.name, status: "ready", try: 1, round: 1, seq: 0, findings: [], ...(plan ? { plan } : {}) });
      }
    };
    const channels = new Map<string, string[]>();
    for (const e of this.events()) {
      if (e.type === "order") {
        if (channels.has(e.id)) continue;
        channels.set(e.id, e.channels);
        const first = this.line("order")[0];
        if (first) us.set(e.id, { id: e.id, order: e.id, title: e.title, brief: e.brief, station: first.name, status: "ready", try: 1, round: 1, seq: 0, findings: [] });
        else pieces(e, e.channels);
        continue;
      }
      const u = "job" in e ? [...us.values()].find((x) => jobId(x) === e.job) : us.get(e.unit);
      if (!u) continue; // answered twice, or from a branch that lost
      if (e.type === "claim") {
        const until = Date.parse(e.at) + LEASE;
        if (!u.claim || u.claim.until < Date.parse(e.at)) u.claim = { by: e.token, until };
        continue;
      }
      u.seq++;
      delete u.claim;
      if (e.type === "submit" || e.type === "review") {
        const line = this.stationsOf(u);
        u.findings = e.findings;
        if (e.type === "submit") { u.text = e.text; delete u.proof; }
        else u.proof = e.proof;
        if (e.findings.length) {
          if (e.type === "submit") u.try++;
          else { u.round++; u.station = this.writerBefore(line, u.station).name; }
          if (e.stuck) u.status = "stuck";
          continue;
        }
        if (e.type === "review") u.round = 1;
        const next = line[line.findIndex((s) => s.name === u.station) + 1];
        u.try = 1;
        if (next) u.station = next.name;
        else if (u.channel) u.status = "waiting";
        else { u.status = "done"; pieces({ id: u.order, title: u.title, brief: u.brief }, channels.get(u.order)!, u.text); }
      } else if (e.type === "back") {
        u.station = e.station; u.status = "ready"; u.try = 1; u.round = 1; u.findings = e.findings;
      } else u.status = e.type === "approve" ? "approved" : "dropped";
    }
    return [...us.values()];
  }

  /** one brief becomes one piece per channel */
  add(title: string, brief: string, { channels = Object.keys(this.config.channels), by = "person" }: { channels?: string[]; by?: string } = {}) {
    const t = title.trim(), b = brief.trim();
    if (!t || !b) throw new Error("An order needs a title and a brief: what it is about, for whom, and what the reader should do.");
    if (b.length > MAX_TEXT) throw new Error(`Keep the brief under ${MAX_TEXT} characters.`);
    const want = [...new Set(channels)];
    const unknown = want.filter((c) => !Object.hasOwn(this.config.channels, c));
    if (unknown.length || !want.length) throw new Error(`Unknown channel ${unknown.join(", ")}. ${FACTORY_FILE} has ${Object.keys(this.config.channels).join(", ")}.`);
    const at = new Date().toISOString();
    const slug = t.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "order";
    const id = `${slug}-${createHash("sha256").update(t + b + at + randomUUID()).digest("hex").slice(0, 4)}`;
    this.log({ at, by, type: "order", id, title: t, brief: b, channels: want });
    /* only facts count. A number that is just in the brief would send every draft back. */
    const missing = check(b, { facts: this.facts() }).filter((f) => f.rule === "number").map((f) => f.found!);
    return { id, channels: want, ...(missing.length ? { warning: `The brief uses ${missing.join(", ")}, which is in no fact. Add it to brand.facts in ${FACTORY_FILE} with its source, or drafts that use it come back.` } : {}) };
  }

  /** what is wrong with a finished text today: the rules, and claims whose fact is gone */
  private wrong(u: Unit): Finding[] {
    const f = check(u.text!, this.rules(u));
    /* a wrong number already names its sentence */
    return [...f, ...outdated(u.proof ?? [], this.config.brand.facts).filter((o) => !f.some((x) => x.rule === "number" && o.found!.includes(x.found!)))];
  }

  private facts() { return this.config.brand.facts.map((f) => f.fact); }
  private rules(u: Unit): Rules {
    const { never, links, max_sentence_words } = this.config.brand;
    const base: Rules = { never, facts: this.facts(), links };
    if (!u.channel) return base;
    const c = this.config.channels[u.channel];
    return { ...base, max_sentence_words: c?.max_sentence_words ?? max_sentence_words, must: c?.must, max_chars: c?.max_chars, min_chars: c?.min_chars };
  }

  /** the next job, claimed for half an hour so two agents never get the same one */
  next(by = "agent"): Job | undefined {
    for (;;) {
      const now = Date.now();
      const open = this.units().filter((u) => u.status === "ready" && !(u.claim && u.claim.until > now));
      /* what is closest to done goes first: finish before starting something new */
      const depth = (u: Unit) => this.config.stations.findIndex((s) => s.name === u.station);
      const u = open.sort((a, b) => depth(b) - depth(a) || Number(b.findings.length > 0) - Number(a.findings.length > 0))[0];
      if (!u) return undefined;
      const token = randomUUID();
      this.log({ at: new Date(now).toISOString(), by, type: "claim", job: jobId(u), token });
      /* two agents can append at the same moment: the first line in the log has it */
      if (this.units().find((x) => x.id === u.id)?.claim?.by !== token) continue;
      return this.job(u);
    }
  }

  private job(u: Unit): Job {
    const s = this.config.stations.find((x) => x.name === u.station)!;
    const got = recall(this.lessons.all(), { topic: `${u.channel ?? ""} ${u.title}`, maxChars: 1200 }).lessons.map((l) => l.content);
    const fix = u.findings.length ? { fix: u.findings } : {}, lessons = got.length ? { lessons: got } : {};
    if (s.review) return {
      job: jobId(u), order: u.title, ...(u.channel ? { channel: u.channel } : {}), station: s.name, role: s.role, do: s.job,
      sentences: claimsIn(u.text!).map((x, i) => `${i + 1} ${x}`),
      facts: this.config.brand.facts.map((f) => `${factId(f)} ${f.fact} (source: ${f.source})`),
      answer: REVIEW_ANSWER, ...fix, ...lessons,
    };
    return {
      job: jobId(u), order: u.title, ...(u.channel ? { channel: u.channel } : {}), station: s.name, role: s.role, do: s.job, brief: u.brief,
      ...(u.plan ? { plan: u.plan } : {}),
      ...(u.text ? { text: u.text } : {}),
      ...fix,
      rules: { voice: this.config.brand.voice, ...(u.channel ? { format: this.config.channels[u.channel]?.format } : {}), ...this.rules(u) },
      ...lessons,
    };
  }

  submit(job: string, text: string, by = "agent") {
    const u = this.units().find((x) => jobId(x) === job);
    if (!u || u.status !== "ready") throw new Error(`Job ${job} is not open: it was answered already, or a person took it. Ask for the next one.`);
    const t = text.trim();
    if (t.length > MAX_TEXT) throw new Error(`Keep a piece under ${MAX_TEXT} characters.`);
    const max = this.config.max_tries ?? 3;
    if (this.config.stations.find((s) => s.name === u.station)?.review) return this.review(u, t, max, by);
    const findings = check(t, this.rules(u));
    const stuck = findings.length > 0 && u.try >= max;
    this.log({ at: new Date().toISOString(), by, type: "submit", job, text: t, try: u.try, findings, ...(stuck ? { stuck } : {}) });
    return {
      pass: !findings.length, findings,
      next: stuck ? `Stopped after ${max} tries. A person looks at it now.`
        : findings.length ? `Back to ${u.station}, try ${u.try + 1} of ${max}. Ask for the next job to get it with these reasons.`
        : this.whereNow(u),
    };
  }

  private review(u: Unit, answer: string, max: number, by: string) {
    const { open, proof } = readReview(answer, u.text!, this.config.brand.facts);
    const stuck = open.length > 0 && u.round >= max;
    this.log({ at: new Date().toISOString(), by, type: "review", job: jobId(u), try: u.round, findings: open, proof, ...(stuck ? { stuck } : {}) });
    const n = `${open.length} open ${open.length === 1 ? "claim" : "claims"}`;
    return {
      pass: !open.length, findings: open,
      next: stuck ? `Still ${n} after ${max} reviews. A person looks at it now.`
        : open.length ? `${n}. Back to ${this.writerBefore(this.stationsOf(u), u.station).name}, then a new review, ${u.round + 1} of ${max}.`
        : this.whereNow(u),
    };
  }

  private whereNow(u: Unit) {
    const all = this.units(), now = all.find((x) => x.id === u.id)!;
    return now.status === "waiting" ? "Finished. A person approves it."
      : now.status === "done" ? `The plan stands. ${all.filter((x) => x.order === u.order && x.channel).length} pieces are open now.`
      : `On to ${now.station}.`;
  }

  private find(id: string): Unit {
    const u = this.units().find((x) => x.id === id);
    if (!u) throw new Error(`No piece ${id}. \`allbound factory status\` lists them.`);
    return u;
  }

  /** a person's yes. The rules may have changed since the draft passed, so it is checked again.
      `anyway` overrules a reviewer whose open claims a person can answer for; it never overrules the rules. */
  approve(id: string, by = "person", { anyway = false } = {}): string {
    const u = this.find(id);
    const claims = u.status === "stuck" && u.findings.every((x) => x.rule === "claim");
    if (claims && !anyway) throw new Error(`${id} has open claims:\n${u.findings.map((x) => `  - ${x.says}`).join("\n")}\nAdd the fact with its source to ${FACTORY_FILE} and send it back, or take responsibility for them: \`allbound factory approve ${id} --anyway\`.`);
    if (u.status !== "waiting" && !claims) throw new Error(`${id} is ${u.status}, not waiting for approval.`);
    const f = this.wrong(u);
    if (f.length) throw new Error(`${id} no longer follows the rules:\n${f.map((x) => `  - ${x.says}`).join("\n")}\nSend it back: \`allbound factory recheck --reopen\`.`);
    const root = resolve(this.dir, this.config.out ?? "content");
    const file = join(root, u.order, `${u.channel}.md`);
    if (!file.startsWith(root + sep)) throw new Error(`${id} would be written outside ${root}.`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, u.text! + "\n");
    this.log({ at: new Date().toISOString(), by, type: "approve", unit: id });
    return file;
  }

  /** a person's no, with the reason the station gets */
  back(id: string, note: string, { station, learn = false, by = "person" }: { station?: string; learn?: boolean; by?: string } = {}) {
    const u = this.find(id);
    if (!note.trim()) throw new Error("Say what should change, so the next try can do it.");
    if (u.status === "done" || u.status === "dropped") throw new Error(`${id} is ${u.status}.`);
    const line = this.stationsOf(u);
    const to = station ?? (u.status === "stuck" ? u.station : line[0]!.name);
    if (!line.some((s) => s.name === to)) throw new Error(`Station is one of ${line.map((s) => s.name).join(", ")}.`);
    if (!u.text && line.find((s) => s.name === to)?.review) throw new Error(`${id} has no text to review yet.`);
    /* the lesson first: if it is refused, nothing has moved */
    const lesson = learn ? this.lessons.add(note, { by: "person", approved: true, source: "correction", context: `factory, ${id}` }) : undefined;
    this.log({ at: new Date().toISOString(), by, type: "back", unit: id, station: to, findings: [{ rule: "person", says: note.trim() }] });
    return { station: to, lesson: lesson?.id };
  }

  drop(id: string, by = "person") {
    const u = this.find(id);
    if (u.status === "approved" || u.status === "done") throw new Error(`${id} is ${u.status}. Its file stays; delete it yourself if you do not want it.`);
    this.log({ at: new Date().toISOString(), by, type: "drop", unit: id });
  }

  /** after a rule or a fact changed: which finished pieces are wrong now */
  recheck({ reopen = false, by = "person" } = {}): { id: string; status: UnitStatus; findings: Finding[] }[] {
    const out = this.units().filter((u) => u.channel && (u.status === "approved" || u.status === "waiting"))
      .map((u) => ({ id: u.id, status: u.status, findings: this.wrong(u) })).filter((x) => x.findings.length);
    const line = this.line("piece"), last = this.writerBefore(line).name;
    /* only a fact was changed or reworded: the text may still be right, so it is reviewed before anyone edits */
    const again = line.filter((s) => s.review).at(-1)?.name ?? last;
    if (reopen) for (const x of out) this.log({ at: new Date().toISOString(), by, type: "back", unit: x.id, station: x.findings.every((f) => f.rule === "claim") ? again : last, findings: x.findings });
    return out;
  }

  /** how many drafts pass on the first try, and which rule sends most of them back */
  stats() {
    const at = new Map<string, { first: number; passed: number }>();
    const rules = new Map<string, number>();
    for (const e of this.events()) {
      if (e.type !== "submit" && e.type !== "review") continue;
      const s = e.job.split("#")[1]!.split(".")[0]!;
      const x = at.get(s) ?? { first: 0, passed: 0 };
      if (e.try === 1) { x.first++; if (!e.findings.length) x.passed++; }
      at.set(s, x);
      for (const f of e.findings) { const k = `${f.rule}${f.found && f.rule !== "claim" ? `: ${f.found}` : ""}`; rules.set(k, (rules.get(k) ?? 0) + 1); }
    }
    return {
      stations: this.config.stations.filter((s) => at.has(s.name)).map((s) => ({ station: s.name, drafts: at.get(s.name)!.first, first_pass: at.get(s.name)!.passed })),
      sent_back_for: [...rules].map(([what, times]) => ({ what, times })).sort((a, b) => b.times - a.times).slice(0, 5),
    };
  }

  status() {
    const us = this.units();
    const n = (s: UnitStatus) => us.filter((u) => u.status === s).length;
    return {
      open: n("ready"), stuck: n("stuck"), waiting: n("waiting"), approved: n("approved"),
      pieces: us.filter((u) => u.status !== "done").map((u) => ({ id: u.id, station: u.station, status: u.status, try: u.try, findings: u.findings })),
      ...this.stats(),
    };
  }

  /** check any text against the brand, without an order */
  check(text: string, channel?: string): Finding[] {
    if (channel && !Object.hasOwn(this.config.channels, channel)) throw new Error(`Unknown channel ${channel}. ${FACTORY_FILE} has ${Object.keys(this.config.channels).join(", ")}.`);
    return check(text, this.rules({ channel } as Unit));
  }
}

const jobId = (u: Unit) => `${u.id}#${u.station}.${u.seq}`;

/** writes the template; an existing file stays */
export function initFactory(dir: string): boolean {
  const f = join(resolve(dir), FACTORY_FILE);
  if (existsSync(f)) return false;
  writeFileSync(f, JSON.stringify(FACTORY_TEMPLATE, null, 2) + "\n");
  return true;
}

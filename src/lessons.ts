import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { MemoryItem } from "./memory.ts";

/* Two layers of lessons, the same rule as the ontology: agents propose,
   people commit. A lesson an agent proposes is a draft. Only a person
   approves it, from the CLI, and only approved lessons are served to agents
   as something to rely on or sent to memory.

   .allbound/lessons.jsonl is append-only: one line per proposal or decision,
   the latest line per id wins. So every approval is a reviewable diff, and
   ten people approving on their own branches merge without conflicts
   (init marks .allbound/*.jsonl merge=union in .gitattributes).

   Since 0.6 a lesson also says what it is (a rule or a playbook), where it
   came from and how sure it is. The idea is from PlugMem (Yang et al., 2026,
   arXiv:2603.03296): a memory that writes too eagerly does harm, so every
   lesson carries its source and confidence, weak ones are never proposed,
   and agents get a small, ranked block instead of everything. */

export type LessonStatus = "draft" | "approved" | "rejected";
/** rule: a fact or convention to follow. playbook: steps or a channel order that worked. */
export type LessonKind = "rule" | "playbook";
/** correction: a person corrected agent work. outcome: the exports show it. repeated_miss: a question the data kept failing. explicit: someone stated it. */
export type LessonSource = "correction" | "outcome" | "repeated_miss" | "explicit";

export const KINDS: readonly LessonKind[] = ["rule", "playbook"];
export const SOURCES: readonly LessonSource[] = ["correction", "outcome", "repeated_miss", "explicit"];
/** below this an agent should not propose at all: gather more evidence first */
export const MIN_CONFIDENCE = 0.5;
/** an agent's own estimate never outranks what a person states */
const AGENT_MAX = 0.8;

export interface Lesson {
  id: string;
  at: string;
  /** "person", or the agent that proposed it */
  by: string;
  content: string;
  context?: string;
  status: LessonStatus;
  decided_at?: string;
  kind?: LessonKind;
  source?: LessonSource;
  /** 0.5 to 1 */
  confidence?: number;
  /** stable identity for a promoted outcome, so new numbers do not make a second lesson */
  key?: string;
  /** the lesson a correction retired */
  replaces?: string;
  /** the last time a person looked at it again and kept it */
  confirmed_at?: string;
  /** retired because that lesson says the same, not because it was wrong */
  same_as?: string;
}

/** a lesson with every field filled in; lines written before 0.6 get the defaults */
export type FullLesson = Lesson & { kind: LessonKind; source: LessonSource; confidence: number };

export interface AddOptions {
  by: string;
  context?: string;
  approved?: boolean;
  kind?: LessonKind;
  source?: LessonSource;
  confidence?: number;
  key?: string;
  replaces?: string;
}

const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const MAX = 1000;

export function full(l: Lesson): FullLesson {
  const person = l.by === "person";
  return { ...l, kind: l.kind ?? "rule", source: l.source ?? "explicit", confidence: l.confidence ?? (person ? 0.9 : 0.6) };
}

export class Lessons {
  readonly file: string;
  constructor(file: string) {
    this.file = file;
  }

  private lines(): Lesson[] {
    if (!existsSync(this.file)) return [];
    return readFileSync(this.file, "utf8").split("\n").filter((x) => x.trim()).map((x) => JSON.parse(x) as Lesson);
  }

  all(): FullLesson[] {
    const by = new Map<string, Lesson>();
    const kept = new Map<string, string>();
    const when = (l: Lesson) => l.decided_at ?? l.at;
    for (const l of this.lines()) {
      const had = by.get(l.id);
      if (!had || when(l) >= when(had)) by.set(l.id, l);
      if (l.confirmed_at && l.confirmed_at > (kept.get(l.id) ?? "")) kept.set(l.id, l.confirmed_at);
    }
    /* confirming is not deciding: a keep on one branch never brings back what
       a colleague retired on another, whatever order git merged the lines in */
    return [...by.values()].map((l) => (kept.has(l.id) ? { ...l, confirmed_at: kept.get(l.id) } : l)).sort((a, b) => a.at.localeCompare(b.at)).map(full);
  }

  /** ids agents once relied on and no longer do: what has to leave long-term memory too */
  retired(): string[] {
    const once = new Set(this.lines().filter((l) => l.status === "approved").map((l) => l.id));
    return this.all().filter((l) => l.status === "rejected" && once.has(l.id)).map((l) => l.id);
  }

  /** an agent's lesson becomes a draft; a person's is approved as written */
  add(content: string, o: AddOptions): FullLesson {
    const text = content.trim();
    const approved = o.approved ?? false;
    if (!text) throw new Error("A lesson needs content.");
    if (text.length > MAX) throw new Error(`Keep a lesson under ${MAX} characters: one finding, the segment it holds for, the evidence.`);
    if (EMAIL.test(text) || EMAIL.test(o.context ?? "")) throw new Error("Lessons are about companies, segments and channels. Remove the email address.");
    if (o.kind !== undefined && !KINDS.includes(o.kind)) throw new Error(`kind is one of ${KINDS.join(", ")}.`);
    if (o.source !== undefined && !SOURCES.includes(o.source)) throw new Error(`source is one of ${SOURCES.join(", ")}.`);
    if (o.source === "correction" && !approved) throw new Error("Only a person records a correction: `allbound lessons add --correction` or `lessons reject <id> --fix`.");
    let confidence = o.confidence;
    if (confidence !== undefined) {
      if (!Number.isFinite(confidence) || confidence > 1) throw new Error("confidence is a number from 0.5 to 1.");
      if (confidence < MIN_CONFIDENCE) throw new Error(`Below ${MIN_CONFIDENCE} confidence, do not propose it yet. Collect more evidence first.`);
      if (!approved) confidence = Math.min(confidence, AGENT_MAX);
    }
    const all = this.all();
    /* the same lesson twice is one lesson; a rejected one stays rejected for agents.
       A correction is an event, not a fact: giving the same one again is what
       lessonStats counts as a repeat, so it is always written. */
    const hits = o.source === "correction" ? [] : all.filter((l) => (o.key && l.key === o.key) || l.content.toLowerCase() === text.toLowerCase());
    let same = hits.find((l) => l.status === "approved") ?? hits.find((l) => l.status === "draft") ?? hits[0];
    /* retired only because another lesson says the same: that one is the answer, not "rejected" */
    for (let i = 0; same?.status === "rejected" && same.same_as && i < all.length; i++) same = all.find((l) => l.id === same!.same_as) ?? { ...same, same_as: undefined };
    /* a person may bring back what was once rejected; an agent may not */
    if (same && !(approved && same.status === "rejected")) return approved && same.status === "draft" ? this.decide(same.id, "approved") : same;
    const at = new Date().toISOString();
    const l: Lesson = {
      id: createHash("sha256").update(text + at).digest("hex").slice(0, 8),
      at,
      by: o.by,
      content: text,
      ...(o.context?.trim() ? { context: o.context.trim() } : {}),
      status: approved ? "approved" : "draft",
      ...(approved ? { decided_at: at } : {}),
      kind: o.kind ?? "rule",
      source: o.source ?? "explicit",
      confidence: confidence ?? (approved ? 0.9 : 0.6),
      ...(o.key ? { key: o.key } : {}),
      ...(o.replaces ? { replaces: o.replaces } : {}),
    };
    this.append(l);
    return full(l);
  }

  /** approve a draft, or reject a draft or a rule that went stale */
  decide(id: string, status: "approved" | "rejected", { confidence, sameAs }: { confidence?: number; sameAs?: string } = {}): FullLesson {
    const all = this.all();
    const l = all.find((x) => x.id === id);
    if (!l) throw new Error(`No lesson ${id}. \`allbound lessons\` lists them.`);
    if (status === "approved" && l.status !== "draft") throw new Error(`Lesson ${id} is already ${l.status}.`);
    if (status === "rejected" && l.status === "rejected") throw new Error(`Lesson ${id} is already rejected.`);
    if (confidence !== undefined && (!Number.isFinite(confidence) || confidence < MIN_CONFIDENCE || confidence > 1)) throw new Error("confidence is a number from 0.5 to 1.");
    if (sameAs !== undefined && (sameAs === id || !all.some((x) => x.id === sameAs && x.status === "approved"))) throw new Error(`--same-as needs the id of another approved lesson, the one that stays.`);
    const decided_at = new Date().toISOString();
    const next: Lesson = { ...l, status, decided_at, ...(confidence !== undefined ? { confidence } : {}), ...(sameAs ? { same_as: sameAs } : {}) };
    this.append(next);
    /* the same words approved twice (a correction given again) go together, or agents would still be served the copy */
    if (status === "rejected" && !sameAs) for (const x of all) if (x.id !== id && x.status === "approved" && x.content.toLowerCase() === l.content.toLowerCase()) this.append({ ...x, status, decided_at });
    return full(next);
  }

  /** a person looked at it again and it is still right */
  keep(id: string): FullLesson {
    const l = this.all().find((x) => x.id === id);
    if (!l) throw new Error(`No lesson ${id}. \`allbound lessons\` lists them.`);
    if (l.status !== "approved") throw new Error(`Lesson ${id} is ${l.status === "draft" ? "still a draft: approve or reject it" : "rejected: only approved lessons can be kept"}.`);
    const next: Lesson = { ...l, confirmed_at: new Date().toISOString() };
    this.append(next);
    return full(next);
  }

  /** a person rejects a lesson and states what is right instead: the strongest signal there is */
  correct(id: string, content: string, { context }: { context?: string } = {}): { retired: FullLesson; lesson: FullLesson } {
    const old = this.all().find((x) => x.id === id);
    if (!old) throw new Error(`No lesson ${id}. \`allbound lessons\` lists them.`);
    if (!content.trim()) throw new Error("--fix needs the corrected lesson.");
    const retired = old.status === "rejected" ? old : this.decide(id, "rejected");
    const lesson = this.add(content, { by: "person", approved: true, source: "correction", kind: old.kind, context: context ?? old.context, replaces: id });
    return { retired, lesson };
  }

  private append(l: Lesson) {
    mkdirSync(dirname(this.file), { recursive: true });
    appendFileSync(this.file, JSON.stringify(l) + "\n");
  }
}

/* Plain word overlap, no dependencies: enough to spot the same rule given
   twice or a topic that fits. Not meant to understand language. */
const STOP = new Set("the and for with that this from into are was were has have had not but you your our their its about after before when then than they them also just only very more most into onto over under what which who how why all any each per via der die das und mit für von ein eine einen dem den des ist sind auf aus bei nach vor wie was wir ihr sie zu im in am an es".split(" "));
const NEG = /\b(no|not|never|don't|dont|do not|avoid|stop|without|nicht|kein|keine|keinen|nie|niemals|ohne)\b/i;

export function words(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3 || STOP.has(raw)) continue;
    out.add(raw.length > 4 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

/** share of the shorter text's words found in the longer one */
export function overlap(a: string, b: string): number {
  const x = words(a), y = words(b);
  const [s, l] = x.size <= y.size ? [x, y] : [y, x];
  if (s.size < 2) return 0;
  let hit = 0;
  for (const w of s) if (l.has(w)) hit++;
  return hit / s.size;
}

export const negated = (t: string) => NEG.test(t);
const SAME = 0.6;

/** a person has seen both since both were decided, and kept both */
export function settled(a: Lesson, b: Lesson): boolean {
  const last = [a.decided_at ?? a.at, b.decided_at ?? b.at].sort()[1]!;
  return Boolean(a.confirmed_at && b.confirmed_at && a.confirmed_at >= last && b.confirmed_at >= last);
}

export interface Recall {
  lessons: Pick<FullLesson, "id" | "kind" | "content" | "context" | "source" | "confidence" | "decided_at" | "confirmed_at">[];
  /** approved lessons left out by the filters or the size budget */
  held_back: number;
  /** how many of the served lessons matched the topic */
  matched: number;
}

/** What an agent gets before a piece of work: approved lessons only, the ones
    that fit the topic first, then the most certain, within a size budget.
    PlugMem caps its recall block near 500 tokens; 2,000 characters is about that. */
export function recall(all: FullLesson[], { topic, kind, minConfidence = MIN_CONFIDENCE, maxChars = 2000 }: { topic?: string; kind?: LessonKind; minConfidence?: number; maxChars?: number } = {}): Recall {
  const approved = all.filter((l) => l.status === "approved");
  const fit = approved.filter((l) => l.confidence >= minConfidence && (!kind || l.kind === kind));
  const scored = fit.map((l) => ({ l, s: topic ? overlapAny(topic, `${l.content} ${l.context ?? ""}`) : 0 }));
  scored.sort((a, b) => b.s - a.s || b.l.confidence - a.l.confidence || (b.l.decided_at ?? b.l.at).localeCompare(a.l.decided_at ?? a.l.at));
  const out: Recall["lessons"] = [];
  /* outcomes from the exports read alike, but each is about its own segment and channels */
  const keys = new Map(approved.map((l) => [l.id, l.key]));
  let used = 0, matched = 0;
  for (const { l, s } of scored) {
    /* a correction given twice, in the same or other words, is served once */
    if (out.some((x) => !(keys.get(x.id) && l.key) && overlap(x.content, l.content) >= SAME && negated(x.content) === negated(l.content))) continue;
    const size = l.content.length + (l.context?.length ?? 0);
    if (used + size > maxChars) continue;
    used += size;
    if (s > 0) matched++;
    out.push({ id: l.id, kind: l.kind, content: l.content, ...(l.context ? { context: l.context } : {}), source: l.source, confidence: l.confidence, decided_at: l.decided_at, ...(l.confirmed_at ? { confirmed_at: l.confirmed_at } : {}) });
  }
  return { lessons: out, held_back: unique(approved).length - out.length, matched };
}

/* a topic is short ("outbound email fintech"): any shared word counts */
function overlapAny(topic: string, text: string): number {
  const t = words(topic), x = words(text);
  let hit = 0;
  for (const w of t) if (x.has(w)) hit++;
  return t.size ? hit / t.size : 0;
}

/* newest first wins, so a repeated correction counts once */
export function unique<T extends Lesson>(ls: T[]): T[] {
  const by = new Map<string, T>();
  for (const l of ls) by.set(l.content.toLowerCase(), l);
  return [...by.values()];
}

export interface LessonStats {
  approved: number;
  rules: number;
  playbooks: number;
  drafts: number;
  rejected: number;
  corrections: number;
  /** corrections a person had to give although an approved lesson already said the same */
  repeated: { id: string; content: string; same_as: string }[];
  /** approved lessons that may say opposite things */
  conflicts: { a: string; b: string; why: string }[];
}

/** The number that shows the memory learns: repeated corrections should fall to zero. */
export function lessonStats(all: FullLesson[]): LessonStats {
  const approved = unique(all.filter((l) => l.status === "approved"));
  const corrections = all.filter((l) => l.status === "approved" && l.source === "correction");
  const repeated: LessonStats["repeated"] = [];
  for (const c of corrections) {
    const earlier = all.find((l) => l.id !== c.id && l.id !== c.replaces && (l.status === "approved" || l.source === "correction") && (l.decided_at ?? l.at) < c.at
      && overlap(l.content, c.content) >= SAME && negated(l.content) === negated(c.content));
    if (earlier) repeated.push({ id: c.id, content: c.content, same_as: earlier.id });
  }
  const conflicts: LessonStats["conflicts"] = [];
  for (let i = 0; i < approved.length; i++) {
    for (let j = i + 1; j < approved.length; j++) {
      const a = approved[i]!, b = approved[j]!;
      if (settled(a, b)) continue;
      if (a.key && b.key && flip(a.key) === b.key) conflicts.push({ a: a.id, b: b.id, why: "the same segment with the channels the other way round" });
      else if (overlap(a.content, b.content) >= SAME && negated(a.content) !== negated(b.content)) conflicts.push({ a: a.id, b: b.id, why: "similar words, one says no" });
    }
  }
  return {
    approved: approved.length,
    rules: approved.filter((l) => l.kind === "rule").length,
    playbooks: approved.filter((l) => l.kind === "playbook").length,
    drafts: all.filter((l) => l.status === "draft").length,
    rejected: all.filter((l) => l.status === "rejected").length,
    corrections: corrections.length,
    repeated,
    conflicts,
  };
}

/* outcome:<segment>:<won>><lost> read the other way round */
function flip(key: string) {
  const m = /^(outcome:.*:)([^:>]+)>([^:>]+)$/.exec(key);
  return m ? `${m[1]}${m[3]}>${m[2]}` : "";
}

/** approved lessons only, upserted by id on every memory sync */
export function lessonItems(all: Lesson[]): MemoryItem[] {
  return unique(all.filter((l) => l.status === "approved")).map(full).map((l) => ({
    content: l.content,
    context: l.context ?? "lesson approved by the team",
    timestamp: l.decided_at ?? l.at,
    document_id: `lesson-${l.id}`,
    tags: ["allbound", "lesson", "approved", l.kind, l.source],
    metadata: { kind: l.kind, source: l.source, confidence: String(l.confidence) },
  }));
}

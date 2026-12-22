import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ground } from "./ontology.ts";
import { evaluate, gaps, propose, proposeConstraints } from "./evolve.ts";
import { query } from "./query.ts";
import { Store } from "./store.ts";
import { findDrops, readCounts, type Drop } from "./guard.ts";
import { Lessons } from "./lessons.ts";
import type { Change, Config, Evaluation, Ontology, Query, Slice, Trajectory } from "./types.ts";

/* A project is a config file plus a state folder you commit to git:

     .allbound/ontology.json        the current version
     .allbound/history/v0003.json   every version ever accepted
     .allbound/history.jsonl        what changed, why, and the evaluation
     .allbound/trajectories.jsonl   every query an agent or person ran
     .allbound/lessons.jsonl        lessons: agent drafts, approved by people
     .allbound/sources.json         rows per source at the last run that passed
                                    (git-ignored: it follows this machine's exports) */

export interface EvolveStep {
  change?: Change;
  needs_data?: string;
  evaluation?: Omit<Evaluation, "change">;
  committed?: number;
}

export class Project {
  readonly dir: string;
  readonly state: string;
  readonly config: Config;
  readonly store: Store;
  readonly lessons: Lessons;
  /** exports that shrank sharply since the last run (see guard.ts) */
  readonly drops: Drop[];
  ontology: Ontology;

  constructor(configPath = "allbound.config.json") {
    const file = resolve(configPath);
    this.dir = dirname(file);
    this.config = JSON.parse(readFileSync(file, "utf8")) as Config;
    this.state = join(this.dir, this.config.stateDir ?? ".allbound");
    this.store = new Store(this.config.sources, this.dir);
    this.lessons = new Lessons(join(this.state, "lessons.jsonl"));
    this.drops = findDrops(readCounts(this.state), this.counts(), this.config.sources);
    const cur = join(this.state, "ontology.json");
    this.ontology = existsSync(cur) ? (JSON.parse(readFileSync(cur, "utf8")) as Ontology) : this.init();
  }

  /** v0, grounded in the configured sources. Safe to call once. */
  private init(): Ontology {
    const o = ground(this.config.sources, (s) => this.store.columns(s.name));
    this.save(o, { at: new Date().toISOString(), version: 0, note: o.note });
    return o;
  }

  private save(o: Ontology, log: Record<string, unknown>) {
    mkdirSync(join(this.state, "history"), { recursive: true });
    writeFileSync(join(this.state, "ontology.json"), JSON.stringify(o, null, 2) + "\n");
    writeFileSync(join(this.state, "history", `v${String(o.version).padStart(4, "0")}.json`), JSON.stringify(o, null, 2) + "\n");
    appendFileSync(join(this.state, "history.jsonl"), JSON.stringify(log) + "\n");
  }

  counts(): Record<string, number> {
    return Object.fromEntries(this.config.sources.map((s) => [s.name, this.store.raw.get(s.name)?.length ?? 0]));
  }

  /** takes today's row counts as the baseline the next run is checked against */
  keepCounts() {
    const f = join(this.state, "sources.json");
    const body = JSON.stringify({ rows: this.counts() }, null, 2) + "\n";
    if (existsSync(f) && readFileSync(f, "utf8") === body) return;
    mkdirSync(this.state, { recursive: true });
    writeFileSync(f, body);
  }

  trajectories(): Trajectory[] {
    const f = join(this.state, "trajectories.jsonl");
    if (!existsSync(f)) return [];
    return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Trajectory);
  }

  /** 1. Use. Every call is logged; misses become the evolution signal. */
  ask(q: Query, actor = "cli"): Slice {
    const s = query(this.ontology, this.store, q);
    const t: Trajectory = { at: new Date().toISOString(), version: this.ontology.version, actor, query: q, ok: s.ok, missing: s.missing };
    mkdirSync(this.state, { recursive: true });
    appendFileSync(join(this.state, "trajectories.jsonl"), JSON.stringify(t) + "\n");
    return s;
  }

  gaps(minCount = 2) {
    return gaps(this.trajectories(), this.ontology, minCount);
  }

  /** 2-4. Observe, update, evaluate; commit accepted steps when asked to */
  evolve({ commit = false, minCount = 2, constraints = true } = {}): EvolveStep[] {
    const steps: EvolveStep[] = [];
    const t = this.trajectories();
    let o = this.ontology;
    for (const g of gaps(t, o, minCount)) {
      const p = propose(g, o, this.store);
      if (p.op === "needs_data") { steps.push({ needs_data: p.reason }); continue; }
      const { candidate_ontology, change, ...evaluation } = evaluate(o, p, t, this.store);
      const step: EvolveStep = { change, evaluation };
      if (evaluation.accept && commit) {
        o = candidate_ontology;
        this.save(o, { at: new Date().toISOString(), version: o.version, parent: o.parent, note: o.note, change, evaluation });
        step.committed = o.version;
      } else if (evaluation.accept) o = candidate_ontology; // dry run: keep proposing on top
      steps.push(step);
    }
    if (constraints) {
      for (const c of proposeConstraints(o, this.store, t)) {
        const { candidate_ontology, change, ...evaluation } = evaluate(o, c, t, this.store);
        const step: EvolveStep = { change, evaluation };
        if (evaluation.accept && commit) {
          o = candidate_ontology;
          this.save(o, { at: new Date().toISOString(), version: o.version, parent: o.parent, note: o.note, change, evaluation });
          step.committed = o.version;
        } else if (evaluation.accept) o = candidate_ontology;
        steps.push(step);
      }
    }
    if (commit) this.ontology = o;
    return steps;
  }

  history(): { version: number; note: string; at: string }[] {
    const f = join(this.state, "history.jsonl");
    if (!existsSync(f)) return [];
    return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  }

  version(n: number): Ontology | undefined {
    const f = join(this.state, "history", `v${String(n).padStart(4, "0")}.json`);
    return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : undefined;
  }

  versions(): number[] {
    const d = join(this.state, "history");
    return existsSync(d) ? readdirSync(d).map((f) => Number(f.slice(1, 5))).filter(Number.isFinite).sort((a, b) => a - b) : [];
  }
}

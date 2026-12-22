import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ground } from "./ontology.js";
import { evaluate, gaps, propose, proposeConstraints } from "./evolve.js";
import { query } from "./query.js";
import { Store } from "./store.js";
import { findDrops, readCounts } from "./guard.js";
import { Lessons } from "./lessons.js";
export class Project {
    dir;
    state;
    config;
    store;
    lessons;
    /** exports that shrank sharply since the last run (see guard.ts) */
    drops;
    ontology;
    constructor(configPath = "allbound.config.json") {
        const file = resolve(configPath);
        this.dir = dirname(file);
        this.config = JSON.parse(readFileSync(file, "utf8"));
        this.state = join(this.dir, this.config.stateDir ?? ".allbound");
        this.store = new Store(this.config.sources, this.dir);
        this.lessons = new Lessons(join(this.state, "lessons.jsonl"));
        this.drops = findDrops(readCounts(this.state), this.counts(), this.config.sources);
        const cur = join(this.state, "ontology.json");
        this.ontology = existsSync(cur) ? JSON.parse(readFileSync(cur, "utf8")) : this.init();
    }
    /** v0, grounded in the configured sources. Safe to call once. */
    init() {
        const o = ground(this.config.sources, (s) => this.store.columns(s.name));
        this.save(o, { at: new Date().toISOString(), version: 0, note: o.note });
        return o;
    }
    save(o, log) {
        mkdirSync(join(this.state, "history"), { recursive: true });
        writeFileSync(join(this.state, "ontology.json"), JSON.stringify(o, null, 2) + "\n");
        writeFileSync(join(this.state, "history", `v${String(o.version).padStart(4, "0")}.json`), JSON.stringify(o, null, 2) + "\n");
        appendFileSync(join(this.state, "history.jsonl"), JSON.stringify(log) + "\n");
    }
    counts() {
        return Object.fromEntries(this.config.sources.map((s) => [s.name, this.store.raw.get(s.name)?.length ?? 0]));
    }
    /** takes today's row counts as the baseline the next run is checked against */
    keepCounts() {
        const f = join(this.state, "sources.json");
        const body = JSON.stringify({ rows: this.counts() }, null, 2) + "\n";
        if (existsSync(f) && readFileSync(f, "utf8") === body)
            return;
        mkdirSync(this.state, { recursive: true });
        writeFileSync(f, body);
    }
    trajectories() {
        const f = join(this.state, "trajectories.jsonl");
        if (!existsSync(f))
            return [];
        return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    }
    /** 1. Use. Every call is logged; misses become the evolution signal. */
    ask(q, actor = "cli") {
        const s = query(this.ontology, this.store, q);
        const t = { at: new Date().toISOString(), version: this.ontology.version, actor, query: q, ok: s.ok, missing: s.missing };
        mkdirSync(this.state, { recursive: true });
        appendFileSync(join(this.state, "trajectories.jsonl"), JSON.stringify(t) + "\n");
        return s;
    }
    gaps(minCount = 2) {
        return gaps(this.trajectories(), this.ontology, minCount);
    }
    /** 2-4. Observe, update, evaluate; commit accepted steps when asked to */
    evolve({ commit = false, minCount = 2, constraints = true } = {}) {
        const steps = [];
        const t = this.trajectories();
        let o = this.ontology;
        for (const g of gaps(t, o, minCount)) {
            const p = propose(g, o, this.store);
            if (p.op === "needs_data") {
                steps.push({ needs_data: p.reason });
                continue;
            }
            const { candidate_ontology, change, ...evaluation } = evaluate(o, p, t, this.store);
            const step = { change, evaluation };
            if (evaluation.accept && commit) {
                o = candidate_ontology;
                this.save(o, { at: new Date().toISOString(), version: o.version, parent: o.parent, note: o.note, change, evaluation });
                step.committed = o.version;
            }
            else if (evaluation.accept)
                o = candidate_ontology; // dry run: keep proposing on top
            steps.push(step);
        }
        if (constraints) {
            for (const c of proposeConstraints(o, this.store, t)) {
                const { candidate_ontology, change, ...evaluation } = evaluate(o, c, t, this.store);
                const step = { change, evaluation };
                if (evaluation.accept && commit) {
                    o = candidate_ontology;
                    this.save(o, { at: new Date().toISOString(), version: o.version, parent: o.parent, note: o.note, change, evaluation });
                    step.committed = o.version;
                }
                else if (evaluation.accept)
                    o = candidate_ontology;
                steps.push(step);
            }
        }
        if (commit)
            this.ontology = o;
        return steps;
    }
    history() {
        const f = join(this.state, "history.jsonl");
        if (!existsSync(f))
            return [];
        return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    }
    version(n) {
        const f = join(this.state, "history", `v${String(n).padStart(4, "0")}.json`);
        return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : undefined;
    }
    versions() {
        const d = join(this.state, "history");
        return existsSync(d) ? readdirSync(d).map((f) => Number(f.slice(1, 5))).filter(Number.isFinite).sort((a, b) => a - b) : [];
    }
}

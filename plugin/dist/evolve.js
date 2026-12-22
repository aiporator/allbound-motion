import { apply, constraintId, entity, mappedColumn, matchColumn, size } from "./ontology.js";
import { resolve } from "./query.js";
import { inferType } from "./store.js";
/* Observe -> update -> evaluate. Agents never edit the ontology. They use it;
   their misses are logged; a miss that recurs becomes one small candidate
   change; the candidate is replayed against everything already asked and
   only ships if it answers more without breaking the data. */
const keyOf = (m) => JSON.stringify(m);
/** 2. Observe: misses that keep coming back, most frequent first */
export function gaps(trajectories, o, minCount = 2) {
    const by = new Map();
    for (const t of trajectories) {
        // judge against the current version: a gap closed since then is not a gap
        for (const m of resolve(o, t.query).missing) {
            const g = by.get(keyOf(m)) ?? { missing: m, count: 0, questions: [] };
            g.count += 1;
            if (t.query.question && !g.questions.includes(t.query.question) && g.questions.length < 3)
                g.questions.push(t.query.question);
            by.set(keyOf(m), g);
        }
    }
    return [...by.values()].filter((g) => g.count >= minCount).sort((a, b) => b.count - a.count);
}
/** 3. Update: one small semantic change per gap, grounded in a real column */
export function propose(gap, o, store) {
    const m = gap.missing;
    const why = `${gap.count} queries needed this${gap.questions[0] ? `, e.g. "${gap.questions[0]}"` : ""}.`;
    if (m.kind === "field") {
        for (const s of store.sources.filter((x) => x.entity === m.entity)) {
            const col = matchColumn(m.field, store.columns(s.name));
            if (!col)
                continue;
            if (entity(o, m.entity)?.fields[m.field])
                return { op: "map_field", entity: m.entity, field: m.field, source: s.name, column: col, reason: why };
            return { op: "add_field", entity: m.entity, field: m.field, type: inferType(store.values(s.name, col)), source: s.name, column: col, reason: why };
        }
        return { op: "needs_data", missing: m, reason: `No source for ${m.entity} has a column for "${m.field}". Add one to a source, then run evolve again.` };
    }
    if (m.kind === "relation") {
        const to = entity(o, m.to);
        const via = `${m.to.toLowerCase()}_id`;
        for (const s of store.sources.filter((x) => x.entity === m.from)) {
            const col = matchColumn(via, store.columns(s.name));
            if (col && to)
                return { op: "add_relation", from: m.from, to: m.to, via, source: s.name, column: col, reason: why };
        }
        return { op: "needs_data", missing: m, reason: `No ${m.from} source carries a ${via} column to join on.` };
    }
    return { op: "needs_data", missing: m, reason: `No source feeds ${m.entity}. Add one to allbound.config.json.` };
}
/** guard the fields people actually use: money and counts cannot go
    negative, small vocabularies (channel, type, source) get pinned so drift
    shows up as a violation. Fields nobody queries get no rules. */
export function proposeConstraints(o, store, trajectories = []) {
    const out = [];
    const used = new Set();
    for (const t of trajectories) {
        const r = resolve(o, t.query);
        used.add(`${r.measure.entity}.${r.measure.field}`);
        for (const d of r.dims)
            used.add(`${d.entity}.${d.field}`);
    }
    for (const e of o.entities) {
        for (const [field, type] of Object.entries(e.fields)) {
            const at = mappedColumn(o, e.name, field);
            if (!at || field === e.key || field.endsWith("_id") || !used.has(`${e.name}.${field}`))
                continue;
            const has = (kind) => o.constraints.some((c) => c.id === constraintId(e.name, field, kind));
            const values = store.values(at.source, at.column).filter((v) => v !== "" && v != null);
            if (type === "number" && /amount|cost|spend|revenue|employees/.test(field) && !has("min")) {
                out.push({ op: "add_constraint", constraint: { id: constraintId(e.name, field, "min"), entity: e.name, field, rule: { min: 0 } }, reason: `${e.name}.${field} is money or a count; it cannot be negative.` });
            }
            if (type === "string" && /channel|type|source|stage/.test(field) && !has("oneof")) {
                const vocab = [...new Set(values.map(String))].sort();
                if (vocab.length > 1 && vocab.length <= 12) {
                    out.push({ op: "add_constraint", constraint: { id: constraintId(e.name, field, "oneof"), entity: e.name, field, rule: { oneOf: vocab } }, reason: `${e.name}.${field} has a small fixed vocabulary (${vocab.join(", ")}). New values should be a decision, not a typo.` });
                }
            }
        }
    }
    return out;
}
export function violations(o, store) {
    const out = [];
    for (const c of o.constraints) {
        const rows = store.rows(o, c.entity);
        let bad = 0;
        let example;
        for (const r of rows) {
            const v = r[c.field];
            const fail = (c.rule.required && (v === null || v === "")) ||
                (c.rule.min !== undefined && typeof v === "number" && v < c.rule.min) ||
                (c.rule.max !== undefined && typeof v === "number" && v > c.rule.max) ||
                (c.rule.oneOf && v !== null && !c.rule.oneOf.includes(String(v)));
            if (fail) {
                bad++;
                example ??= v;
            }
        }
        if (bad)
            out.push(`${c.id}: ${bad} row(s) break it, e.g. ${JSON.stringify(example)}`);
    }
    return out;
}
/** 4. Evaluate: replay every logged query on parent and candidate */
export function evaluate(parent, change, trajectories, store) {
    const cand = apply(parent, change);
    const resolved = (o) => trajectories.filter((t) => resolve(o, t.query).missing.length === 0).length;
    const before = resolved(parent);
    const after = resolved(cand);
    const newViolations = violations(cand, store).filter((v) => !violations(parent, store).includes(v));
    const growth = size(cand) - size(parent);
    let accept;
    let why;
    if (newViolations.length) {
        accept = false;
        why = `Rejected: the data already breaks it (${newViolations[0]}).`;
    }
    else if (change.op === "add_constraint") {
        accept = after >= before;
        why = accept ? "Accepted: current data satisfies it and nothing that resolved before stops resolving." : "Rejected: it would stop answering queries that work today.";
    }
    else if (after > before) {
        accept = true;
        why = `Accepted: answers ${after - before} more of ${trajectories.length} logged queries, +${growth} to the ontology.`;
    }
    else {
        accept = false;
        why = "Rejected: no logged query gets answered by it. Kept lean.";
    }
    return {
        change,
        parent: { version: parent.version, resolved: before },
        candidate: { resolved: after, violations: newViolations },
        replayed: trajectories.length,
        growth,
        accept,
        why,
        candidate_ontology: cand,
    };
}

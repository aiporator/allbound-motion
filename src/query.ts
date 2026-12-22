import { entity, mappedColumn, relation } from "./ontology.ts";
import type { Store } from "./store.ts";
import type { Missing, Ontology, Query, Row, Slice } from "./types.ts";

/* Use: answer a question with only the slice of the ontology it needs. When
   something is missing, say exactly what, so the gap can be logged and
   closed later instead of guessed around. */

type Dim = { label: string; entity: string; field: string };

function parseRef(ref: string, home: string): { entity: string; field: string } {
  const i = ref.indexOf(".");
  return i === -1 ? { entity: home, field: ref } : { entity: ref.slice(0, i), field: ref.slice(i + 1) };
}

export function resolve(o: Ontology, q: Query): { missing: Missing[]; dims: Dim[]; measure: { entity: string; field: string } } {
  const measure = parseRef(q.measure, "");
  const missing: Missing[] = [];
  const need = (ent: string, field: string) => {
    const e = entity(o, ent);
    if (!e) {
      if (!missing.some((m) => m.kind === "entity" && m.entity === ent)) missing.push({ kind: "entity", entity: ent });
      return;
    }
    if (field === "*") return;
    if (!e.fields[field] || !mappedColumn(o, ent, field)) missing.push({ kind: "field", entity: ent, field });
  };
  need(measure.entity, measure.field);
  const dims: Dim[] = [];
  for (const b of q.by ?? []) {
    const d = parseRef(b, measure.entity);
    dims.push({ label: b, ...d });
    need(d.entity, d.field);
    if (d.entity !== measure.entity && entity(o, d.entity) && entity(o, measure.entity)) {
      const r = relation(o, measure.entity, d.entity);
      if (!r || !mappedColumn(o, measure.entity, r.via)) missing.push({ kind: "relation", from: measure.entity, to: d.entity });
    }
  }
  for (const w of q.where ?? []) need(measure.entity, w.field);
  return { missing, dims, measure };
}

export function query(o: Ontology, store: Store, q: Query): Slice {
  const { missing, dims, measure } = resolve(o, q);
  const op = q.op ?? (measure.field === "*" ? "count" : "sum");
  const touched = {
    entities: [...new Set([measure.entity, ...dims.map((d) => d.entity)])],
    fields: [...new Set([`${measure.entity}.${measure.field}`, ...dims.map((d) => `${d.entity}.${d.field}`), ...(q.where ?? []).map((w) => `${measure.entity}.${w.field}`)])],
    relations: dims.filter((d) => d.entity !== measure.entity).map((d) => `${measure.entity}->${d.entity}`),
  };
  if (missing.length) return { ok: false, version: o.version, question: q.question, touched, rows: [], missing };

  const index = new Map<string, Map<string, Row>>();
  for (const d of dims) {
    if (d.entity === measure.entity || index.has(d.entity)) continue;
    const key = entity(o, d.entity)!.key;
    index.set(d.entity, new Map(store.rows(o, d.entity).map((r) => [String(r[key]), r])));
  }

  const groups = new Map<string, { row: Row; sum: number; n: number }>();
  for (const r of store.rows(o, measure.entity)) {
    if (!(q.where ?? []).every((w) => pass(r[w.field], w))) continue;
    const row: Row = {};
    for (const d of dims) {
      if (d.entity === measure.entity) row[d.label] = r[d.field] ?? null;
      else {
        const via = relation(o, measure.entity, d.entity)!.via;
        row[d.label] = index.get(d.entity)!.get(String(r[via]))?.[d.field] ?? null;
      }
    }
    const k = JSON.stringify(row);
    const g = groups.get(k) ?? { row, sum: 0, n: 0 };
    const v = measure.field === "*" ? 1 : r[measure.field];
    if (op === "count") g.sum += 1;
    else if (typeof v === "number") g.sum += v;
    g.n += 1;
    groups.set(k, g);
  }
  const rows = [...groups.values()]
    .map((g) => ({ ...g.row, [op]: op === "avg" ? round(g.sum / Math.max(g.n, 1)) : round(g.sum) }))
    .sort((a, b) => Number(b[op]) - Number(a[op]));
  return { ok: true, version: o.version, question: q.question, touched, rows, missing: [] };
}

function pass(v: unknown, w: { eq?: string | number; gte?: string | number; lt?: string | number }): boolean {
  if (v === null || v === undefined) return false;
  if (w.eq !== undefined && String(v) !== String(w.eq)) return false;
  if (w.gte !== undefined && (typeof w.gte === "number" ? Number(v) < w.gte : String(v) < w.gte)) return false;
  if (w.lt !== undefined && (typeof w.lt === "number" ? Number(v) >= w.lt : String(v) >= w.lt)) return false;
  return true;
}

const round = (n: number) => Math.round(n * 100) / 100;

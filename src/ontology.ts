import type { Change, Constraint, Entity, FieldType, Mapping, Ontology, Relation, Source } from "./types.ts";

/* The GTM starter: the entities every B2B motion shares. It is deliberately
   small. Whatever your team actually asks for gets added later, one
   evaluated change at a time. */
export const GTM_STARTER: Entity[] = [
  { name: "Account", key: "id", fields: { id: "string", name: "string", domain: "string", industry: "string", employees: "number", owner: "string" }, description: "A company you sell to." },
  { name: "Contact", key: "id", fields: { id: "string", account_id: "string", name: "string", title: "string", email: "string" }, description: "A person at an account." },
  { name: "Signal", key: "id", fields: { id: "string", account_id: "string", type: "string", date: "date" }, description: "Evidence an account is in market: a visit, a hire, a funding round, an intent topic." },
  { name: "Touch", key: "id", fields: { id: "string", account_id: "string", channel: "string", date: "date" }, description: "Any time you reached an account: an email, a LinkedIn message, an ad impression, a call." },
  { name: "Meeting", key: "id", fields: { id: "string", account_id: "string", date: "date", source: "string" }, description: "A first meeting with an account." },
  { name: "Cost", key: "id", fields: { id: "string", date: "date", amount: "number" }, description: "Money spent: media, tools, people." },
  { name: "Revenue", key: "id", fields: { id: "string", account_id: "string", date: "date", amount: "number" }, description: "Closed-won value." },
];

export const STARTER_RELATIONS: Relation[] = [
  { from: "Contact", to: "Account", via: "account_id" },
  { from: "Signal", to: "Account", via: "account_id" },
  { from: "Touch", to: "Account", via: "account_id" },
  { from: "Meeting", to: "Account", via: "account_id" },
  { from: "Revenue", to: "Account", via: "account_id" },
];

/* Column names differ in every stack. These are the spellings we meet most;
   matching is case- and punctuation-insensitive. */
const SYNONYMS: Record<string, string[]> = {
  id: ["id", "uuid", "record_id"],
  account_id: ["account_id", "company_id", "accountid", "org_id"],
  name: ["name", "company", "company_name", "full_name"],
  domain: ["domain", "website", "company_domain"],
  amount: ["amount", "amount_eur", "amount_usd", "spend", "cost", "value", "arr"],
  channel: ["channel", "utm_source", "platform", "source_channel"],
  date: ["date", "day", "created_at", "occurred_at", "timestamp"],
  type: ["type", "signal_type", "kind", "event"],
  employees: ["employees", "headcount", "employee_count", "size"],
  email: ["email", "email_address", "work_email"],
};

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function matchColumn(field: string, columns: string[]): string | undefined {
  const wanted = (SYNONYMS[field] ?? [field]).map(norm);
  if (!wanted.includes(norm(field))) wanted.unshift(norm(field));
  for (const w of wanted) {
    const hit = columns.find((c) => norm(c) === w);
    if (hit) return hit;
  }
  return undefined;
}

export const entity = (o: Ontology, name: string) => o.entities.find((e) => e.name === name);

export function mappedColumn(o: Ontology, ent: string, field: string): { source: string; column: string } | undefined {
  for (const m of o.mappings) if (m.entity === ent && m.columns[field]) return { source: m.source, column: m.columns[field]! };
  return undefined;
}

export const relation = (o: Ontology, from: string, to: string) => o.relations.find((r) => r.from === from && r.to === to);

/** v0: the starter, grounded in your sources. Only columns that match a
    starter field are mapped; everything else waits until someone needs it. */
export function ground(sources: Source[], columnsOf: (s: Source) => string[]): Ontology {
  const mappings: Mapping[] = [];
  for (const s of sources) {
    const e = GTM_STARTER.find((x) => x.name === s.entity);
    if (!e) continue;
    const cols = columnsOf(s);
    const columns: Record<string, string> = {};
    for (const f of Object.keys(e.fields)) {
      // a key is often spelled after its entity: account_id for Account.id
      const c = matchColumn(f, cols) ?? (f === e.key ? matchColumn(`${e.name.toLowerCase()}_id`, cols) : undefined);
      if (c) columns[f] = c;
    }
    mappings.push({ entity: e.name, source: s.name, columns });
  }
  const used = new Set(sources.map((s) => s.entity));
  const entities = GTM_STARTER.filter((e) => used.has(e.name)).map((e) => ({
    ...e,
    fields: Object.fromEntries(Object.entries(e.fields).filter(([f]) => mappings.some((m) => m.entity === e.name && m.columns[f]))) as Record<string, FieldType>,
  }));
  const relations = STARTER_RELATIONS.filter((r) => used.has(r.from) && used.has(r.to) && entities.find((e) => e.name === r.from)?.fields[r.via]);
  return { version: 0, parent: null, note: "Initial grounded structure.", entities, relations, mappings, constraints: [] };
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** apply one small change; returns a new ontology one version up */
export function apply(o: Ontology, c: Change): Ontology {
  const n = clone(o);
  n.parent = o.version;
  n.version = o.version + 1;
  n.note = describe(c);
  const mapOf = (ent: string, source: string) => {
    let m = n.mappings.find((x) => x.entity === ent && x.source === source);
    if (!m) n.mappings.push((m = { entity: ent, source, columns: {} }));
    return m;
  };
  if (c.op === "add_field" || c.op === "map_field") {
    const e = n.entities.find((x) => x.name === c.entity);
    if (!e) throw new Error(`unknown entity ${c.entity}`);
    if (c.op === "add_field") e.fields[c.field] = c.type;
    mapOf(c.entity, c.source).columns[c.field] = c.column;
  } else if (c.op === "add_relation") {
    const e = n.entities.find((x) => x.name === c.from);
    if (!e) throw new Error(`unknown entity ${c.from}`);
    e.fields[c.via] ??= "string";
    mapOf(c.from, c.source).columns[c.via] = c.column;
    n.relations.push({ from: c.from, to: c.to, via: c.via });
  } else {
    n.constraints.push(c.constraint);
  }
  return n;
}

export function describe(c: Change): string {
  switch (c.op) {
    case "add_field": return `New field ${c.entity}.${c.field} from ${c.source}.${c.column}.`;
    case "map_field": return `New mapping ${c.entity}.${c.field} -> ${c.source}.${c.column}.`;
    case "add_relation": return `New relation ${c.from} -> ${c.to} via ${c.via}.`;
    case "add_constraint": return `New constraint ${c.constraint.entity}.${c.constraint.field} ${JSON.stringify(c.constraint.rule)}.`;
  }
}

export const size = (o: Ontology) =>
  o.entities.reduce((n, e) => n + Object.keys(e.fields).length, 0) + o.relations.length + o.constraints.length;

export function constraintId(entityName: string, field: string, kind: string): string {
  return `${entityName}.${field}.${kind}`.toLowerCase();
}

export type { Constraint };

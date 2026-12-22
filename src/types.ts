/* The shapes everything else passes around. An ontology is plain JSON so it
   can be diffed, reviewed in a pull request and read by any agent. */

export type FieldType = "string" | "number" | "date" | "boolean";

export interface Entity {
  name: string;
  /** field that identifies a row, e.g. "id" */
  key: string;
  fields: Record<string, FieldType>;
  description?: string;
}

/** `from.via` holds the key of a `to` row (Meeting.account_id -> Account.id) */
export interface Relation {
  from: string;
  to: string;
  via: string;
}

/** where an entity's rows come from: field -> column of a source */
export interface Mapping {
  entity: string;
  source: string;
  columns: Record<string, string>;
}

export interface Rule {
  required?: boolean;
  min?: number;
  max?: number;
  oneOf?: string[];
}

export interface Constraint {
  id: string;
  entity: string;
  field: string;
  rule: Rule;
}

export interface Ontology {
  version: number;
  parent: number | null;
  note: string;
  entities: Entity[];
  relations: Relation[];
  mappings: Mapping[];
  constraints: Constraint[];
}

export interface Source {
  name: string;
  path: string;
  /** the entity this source feeds */
  entity: string;
  format?: "csv" | "jsonl";
}

export interface Config {
  sources: Source[];
  /** where state lives, relative to the config file. Default ".allbound" */
  stateDir?: string;
  /** the team's website, for `allbound tracking` (example.com or a full URL) */
  site?: string;
  /** optional long-term memory through a Hindsight server (see docs/memory.md) */
  memory?: { url?: string; bank?: string; apiKeyEnv?: string };
}

export type Row = Record<string, string | number | boolean | null>;

export interface Filter {
  field: string;
  eq?: string | number;
  gte?: string | number;
  lt?: string | number;
}

export interface Query {
  /** the question in plain words, kept for the trajectory log */
  question?: string;
  /** "Entity.field" to aggregate, e.g. "Cost.amount". Use "Entity.*" with op count. */
  measure: string;
  op?: "sum" | "count" | "avg";
  /** dimensions: "field" on the measured entity or "Entity.field" one relation away */
  by?: string[];
  where?: Filter[];
}

export type Missing =
  | { kind: "entity"; entity: string }
  | { kind: "field"; entity: string; field: string }
  | { kind: "relation"; from: string; to: string };

export interface Slice {
  ok: boolean;
  version: number;
  question?: string;
  /** only the part of the ontology this answer touched */
  touched: { entities: string[]; fields: string[]; relations: string[] };
  rows: Row[];
  missing: Missing[];
}

export interface Trajectory {
  at: string;
  version: number;
  actor: string;
  query: Query;
  ok: boolean;
  missing: Missing[];
}

export type Change =
  | { op: "add_field"; entity: string; field: string; type: FieldType; source: string; column: string; reason: string }
  | { op: "map_field"; entity: string; field: string; source: string; column: string; reason: string }
  | { op: "add_relation"; from: string; to: string; via: string; source: string; column: string; reason: string }
  | { op: "add_constraint"; constraint: Constraint; reason: string };

export interface Gap {
  missing: Missing;
  count: number;
  questions: string[];
}

export interface Evaluation {
  change: Change;
  parent: { version: number; resolved: number };
  candidate: { resolved: number; violations: string[] };
  replayed: number;
  growth: number;
  accept: boolean;
  why: string;
}

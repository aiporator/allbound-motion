import { readFileSync } from "node:fs";
import { resolve } from "node:path";
/* Raw rows per source, read once. Entity rows are a view through the current
   ontology's mappings, so a new mapping needs no re-import. */
export function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    cell += '"';
                    i++;
                }
                else
                    quoted = false;
            }
            else
                cell += ch;
        }
        else if (ch === '"')
            quoted = true;
        else if (ch === ",") {
            row.push(cell);
            cell = "";
        }
        else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text[i + 1] === "\n")
                i++;
            row.push(cell);
            cell = "";
            if (row.some((c) => c !== ""))
                rows.push(row);
            row = [];
        }
        else
            cell += ch;
    }
    row.push(cell);
    if (row.some((c) => c !== ""))
        rows.push(row);
    const [head, ...body] = rows;
    if (!head)
        return [];
    const cols = head.map((h) => h.trim());
    return body.map((r) => Object.fromEntries(cols.map((c, i) => [c, (r[i] ?? "").trim()])));
}
export class Store {
    raw = new Map();
    sources;
    constructor(sources, baseDir) {
        this.sources = sources;
        for (const s of sources) {
            const text = readFileSync(resolve(baseDir, s.path), "utf8");
            const fmt = s.format ?? (s.path.endsWith(".jsonl") ? "jsonl" : "csv");
            this.raw.set(s.name, fmt === "jsonl" ? text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : parseCsv(text));
        }
    }
    /** for tests and in-memory use */
    static fromRows(data) {
        const s = Object.create(Store.prototype);
        s.raw = new Map(Object.entries(data).map(([k, v]) => [k, v.rows]));
        s.sources = Object.entries(data).map(([name, v]) => ({ name, path: "", entity: v.entity }));
        return s;
    }
    columns(source) {
        const rows = this.raw.get(source) ?? [];
        const set = new Set();
        for (const r of rows.slice(0, 50))
            for (const k of Object.keys(r))
                set.add(k);
        return [...set];
    }
    values(source, column) {
        return (this.raw.get(source) ?? []).map((r) => r[column]);
    }
    /** rows of an entity, typed, through every mapping that feeds it */
    rows(o, entityName) {
        const e = o.entities.find((x) => x.name === entityName);
        if (!e)
            return [];
        const out = [];
        for (const m of o.mappings.filter((x) => x.entity === entityName)) {
            for (const r of this.raw.get(m.source) ?? []) {
                const row = {};
                for (const [field, type] of Object.entries(e.fields)) {
                    const col = m.columns[field];
                    row[field] = col === undefined ? null : coerce(r[col], type);
                }
                out.push(row);
            }
        }
        return out;
    }
}
export function coerce(v, t) {
    if (v === undefined || v === null || v === "")
        return null;
    if (t === "number") {
        const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.\-]/g, ""));
        return Number.isFinite(n) ? n : null;
    }
    if (t === "boolean")
        return v === true || /^(true|1|yes)$/i.test(String(v));
    if (t === "date")
        return String(v).slice(0, 10);
    return String(v);
}
export function inferType(values) {
    const seen = values.filter((v) => v !== "" && v !== null && v !== undefined).slice(0, 200);
    if (!seen.length)
        return "string";
    if (seen.every((v) => /^\d{4}-\d{2}-\d{2}/.test(String(v))))
        return "date";
    if (seen.every((v) => typeof v === "number" || /^-?[0-9][0-9.,]*$/.test(String(v))))
        return "number";
    if (seen.every((v) => /^(true|false)$/i.test(String(v))))
        return "boolean";
    return "string";
}

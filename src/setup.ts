import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { audit, DECISIONS } from "./audit.ts";
import { GTM_STARTER, ground, matchColumn } from "./ontology.ts";
import { parseCsv, Store } from "./store.ts";
import { checkExports } from "./tracking.ts";
import { findDrops, readCounts } from "./guard.ts";
import { Lessons, lessonStats } from "./lessons.ts";
import { care, CARE_DAYS } from "./care.ts";
import { outcomeTallies, type Tallies } from "./promote.ts";
import type { Config, Source } from "./types.ts";

/* Self-serve setup. `init` lays out a project anyone can fill from their own
   exports; `doctor` says what is there, what is missing and how to fix each
   point, without writing anything. Neither needs an API key or a network. */

const PKG = (() => {
  try { return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }; }
  catch { return { version: "0.0.0" }; }
})();
export const VERSION = PKG.version;
/** where this exact version is served; installs need neither npm nor GitHub */
export const DIST_URL = `https://www.aiporate.com/allbound/allbound-motion-${VERSION}.tgz`;
const STARTER_DIR = fileURLToPath(new URL("../starter/", import.meta.url));
const CLI_JS = fileURLToPath(new URL("./cli.js", import.meta.url));
/** true when this copy runs from the Claude plugin, which brings its own code */
const IN_PLUGIN = existsSync(new URL("../.claude-plugin/plugin.json", import.meta.url));

/** the commands to print: the local install when this runs from the
    project's node_modules, otherwise this exact version from its URL. A bare
    `npx allbound` would look the name up on npm, where it is not ours. */
export function invocation(cwd = process.cwd()) {
  const self = process.argv[1] ? resolve(process.argv[1]) : "";
  const local = self.startsWith(resolve(cwd, "node_modules") + sep);
  if (IN_PLUGIN) return { local: false, cli: `node "${CLI_JS}"`, mcp: () => "The plugin has done this already: ask your question in plain words." };
  return {
    local,
    cli: local ? "npx allbound" : `npx -y ${DIST_URL}`,
    mcp: (config: string): string => (local ? `claude mcp add allbound -- node ${CLI_JS} mcp --config ${config}` : `claude mcp add allbound -- npx -y ${DIST_URL} mcp --config ${config}`),
  };
}

export interface StarterSource {
  name: string;
  file: string;
  entity: string;
  /** header row of the template: the starter fields plus the columns the
      first evolutions usually ask for (channel, meeting_id, ...) */
  columns: string[];
  /** where the export usually comes from */
  from: string;
}

export const STARTER_SOURCES: StarterSource[] = [
  { name: "crm_accounts", file: "accounts.csv", entity: "Account", columns: ["id", "name", "domain", "industry", "employees", "owner"], from: "CRM company export (HubSpot companies, Pipedrive organisations, Salesforce accounts)" },
  { name: "crm_contacts", file: "contacts.csv", entity: "Contact", columns: ["id", "account_id", "name", "title", "email"], from: "CRM contact export, with the company id on every row" },
  { name: "signals", file: "signals.csv", entity: "Signal", columns: ["id", "account_id", "type", "date"], from: "Website visitor identification, intent data, job changes, funding news" },
  { name: "touches", file: "touches.csv", entity: "Touch", columns: ["id", "account_id", "channel", "date"], from: "Sequencer or CRM activity export: emails, LinkedIn messages, calls, ad impressions" },
  { name: "meetings", file: "meetings.csv", entity: "Meeting", columns: ["id", "account_id", "date", "source"], from: "CRM meetings or deals created, with the channel that booked them" },
  { name: "finance_costs", file: "costs.csv", entity: "Cost", columns: ["id", "date", "amount", "channel"], from: "Ad spend reports (LinkedIn, Meta, Google) and tool or agency invoices" },
  { name: "crm_revenue", file: "revenue.csv", entity: "Revenue", columns: ["id", "account_id", "date", "amount", "meeting_id"], from: "Closed-won deals from the CRM, with the first meeting they came from" },
];

const README = `# exports

Drop your exports here as CSV (or JSONL), one file per source. Column names do
not need to match exactly: company_id, amount_eur, utm_source, headcount and the
other usual spellings are understood. Run \`npm run doctor\` (or \`allbound
doctor\`) after every change; it tells you what is missing and what each file
unlocks.

| file | what it holds | where it usually comes from |
| --- | --- | --- |
${STARTER_SOURCES.map((s) => `| ${s.file} | ${s.entity}: ${s.columns.join(", ")} | ${s.from} |`).join("\n")}

The files in \`templates/\` show the header row each file expects.

Your exports contain personal data. They are git-ignored by default; keep this
repository private, and only commit them if your data protection rules allow it.
`;

const GITIGNORE = ["# allbound: raw exports stay local", "exports/*.csv", "exports/*.jsonl", "!exports/templates/", "node_modules/", "report.html", "audience.csv", ".allbound/sources.json", ""];
/** the logs are append-only, so parallel branches merge by keeping every line */
export const GITATTRIBUTES = ["# allbound: append-only logs merge without conflicts", ".allbound/*.jsonl merge=union", ""];

export interface InitResult { created: string[]; skipped: string[] }
export interface InitOptions {
  /** the team's website, saved in the config for `allbound tracking` */
  site?: string;
  /** also lay out the starter: package.json with the scripts, AGENTS.md and
      CLAUDE.md for coding agents, project MCP config and skills, README,
      Codespace and the weekly GitHub Action */
  starter?: boolean;
}

export const hasStarter = () => existsSync(join(STARTER_DIR, "AGENTS.md"));

/* copy the bundled starter; files that exist are left alone. npm drops
   .gitignore from packages, so it travels as `gitignore`. */
function copyStarter(from: string, to: string, rel: string, out: InitResult) {
  for (const name of readdirSync(from).sort()) {
    const src = join(from, name);
    const target = name === "gitignore" && !rel ? ".gitignore" : name;
    const r = rel ? `${rel}/${target}` : target;
    if (statSync(src).isDirectory()) { copyStarter(src, join(to, target), r, out); continue; }
    const dest = join(to, target);
    if (existsSync(dest)) { out.skipped.push(r); continue; }
    mkdirSync(dirname(dest), { recursive: true });
    if (r === "package.json") {
      const pkg = JSON.parse(readFileSync(src, "utf8")) as { name?: string; dependencies?: Record<string, string> };
      const folder = basename(to).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+|-+$/g, "");
      if (folder) pkg.name = folder;
      pkg.dependencies = { ...pkg.dependencies, "allbound-motion": DIST_URL };
      writeFileSync(dest, JSON.stringify(pkg, null, 2) + "\n");
    } else writeFileSync(dest, readFileSync(src));
    out.created.push(r);
  }
}

/** lay out a project in `dir`; never overwrites a file that exists */
export function init(dir = ".", opts: InitOptions = {}): InitResult {
  const root = resolve(dir);
  const created: string[] = [];
  const skipped: string[] = [];
  if (opts.starter) {
    if (!hasStarter()) throw new Error("This copy of allbound-motion has no starter files. Get the starter from https://www.aiporate.com/setup");
    mkdirSync(root, { recursive: true });
    copyStarter(STARTER_DIR, root, "", { created, skipped });
  }
  const write = (rel: string, text: string): boolean => {
    const f = join(root, rel);
    if (existsSync(f)) { if (!skipped.includes(rel) && !created.includes(rel)) skipped.push(rel); return false; }
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
    created.push(rel);
    return true;
  };
  const config: Config = { sources: STARTER_SOURCES.map((s): Source => ({ name: s.name, path: `exports/${s.file}`, entity: s.entity })) };
  if (opts.site) config.site = opts.site;
  const wroteConfig = write("allbound.config.json", JSON.stringify(config, null, 2) + "\n");
  if (opts.site && !wroteConfig) {
    /* an existing config only gains the site, and only when it has none */
    const f = join(root, "allbound.config.json");
    try {
      const have = JSON.parse(readFileSync(f, "utf8")) as Config;
      if (!have.site) {
        have.site = opts.site;
        writeFileSync(f, JSON.stringify(have, null, 2) + "\n");
        /* the starter's own config was just copied: one line, not two */
        const i = created.indexOf("allbound.config.json");
        const line = `allbound.config.json (site: ${opts.site})`;
        if (i >= 0) created[i] = line; else created.push(line);
      }
      else if (have.site !== opts.site) skipped.push(`allbound.config.json (site stays ${have.site})`);
    } catch { skipped.push("allbound.config.json (unreadable, site not added)"); }
  }
  for (const s of STARTER_SOURCES) {
    const header = s.columns.join(",") + "\n";
    write(`exports/templates/${s.file}`, header);
    write(`exports/${s.file}`, header);
  }
  write("exports/README.md", README);
  /* git rules: append only the lines a file does not have yet */
  const rules = (file: string, lines: string[], label: string) => {
    const f = join(root, file);
    const have = existsSync(f) ? readFileSync(f, "utf8") : "";
    const present = new Set(have.split(/\r?\n/).map((l) => l.trim()));
    const missing = lines.filter((l) => l && !l.startsWith("#") && !present.has(l));
    if (!missing.length) { if (!created.includes(file)) skipped.push(file); return; }
    const head = lines[0]!.startsWith("#") && !present.has(lines[0]!) ? [lines[0]!] : [];
    appendFileSync(f, (have && !have.endsWith("\n") ? "\n" : "") + [...head, ...missing, ""].join("\n"));
    if (!created.includes(file)) created.push(`${file} (${label})`);
  };
  rules(".gitignore", GITIGNORE, "exports rules");
  rules(".gitattributes", GITATTRIBUTES, "merge rules for the logs");
  return { created, skipped };
}

export type CheckStatus = "ok" | "warn" | "fail";
export interface Check { status: CheckStatus; label: string; detail?: string; fix?: string }
export interface DoctorReport {
  checks: Check[];
  sources: { name: string; entity: string; rows: number; mapped: string[]; unmapped: string[]; ok: boolean }[];
  ready: number;
  total: number;
  score?: number;
  decisions?: { ready: number; partial: number; blocked: number };
  next: string[];
  mcp: string;
  ok: boolean;
}

const unlocks = (entity: string) =>
  DECISIONS.filter((d) => d.queries.some((q) => q.measure.split(".")[0] === entity || (q.by ?? []).some((b) => b.split(".")[0] === entity))).map((d) => d.decision);

/** what a source is good for, in one line */
export function purpose(entity: string): string {
  if (entity === "Contact") return "Contact feeds matched audiences for ads (allbound audience) and the people behind each ranked account.";
  const n = unlocks(entity).length;
  return `${entity} feeds ${n} of ${DECISIONS.length} decisions.`;
}

/** check a project without writing anything */
export function doctor(configPath = "allbound.config.json"): DoctorReport {
  const checks: Check[] = [];
  const file = resolve(configPath);
  const dir = dirname(file);
  const major = Number(process.versions.node.split(".")[0]);
  checks.push(major >= 20
    ? { status: "ok", label: `Node ${process.versions.node}` }
    : { status: "fail", label: `Node ${process.versions.node}`, detail: "Allbound needs Node 20 or newer.", fix: "Install the current LTS from nodejs.org, or open the repository in a GitHub Codespace." });
  const run = invocation(dir);
  const mcp = run.mcp(file);
  const empty = (msg: Check): DoctorReport => ({ checks: [...checks, msg], sources: [], ready: 0, total: STARTER_SOURCES.length, next: [], mcp, ok: false });

  if (!existsSync(file)) return empty({ status: "fail", label: "No allbound.config.json", detail: `Looked in ${dir}.`, fix: `Run \`${run.cli} init\` here to create the config, the export templates and the exports folder.` });
  let config: Config;
  try {
    config = JSON.parse(readFileSync(file, "utf8")) as Config;
    if (!Array.isArray(config.sources) || !config.sources.length) throw new Error("no sources");
  } catch (e) {
    return empty({ status: "fail", label: "allbound.config.json cannot be read", detail: (e as Error).message, fix: `It must be JSON with a non-empty \`sources\` list. \`${run.cli} init\` in an empty folder writes a valid one.` });
  }
  checks.push({ status: "ok", label: `Config with ${config.sources.length} sources`, detail: file });

  /* each source: file there, rows in it, starter fields found in its columns */
  const loaded: Source[] = [];
  const sources: DoctorReport["sources"] = [];
  const counts: Record<string, number> = {};
  for (const s of config.sources) {
    const path = resolve(dir, s.path);
    const starter = GTM_STARTER.find((e) => e.name === s.entity);
    if (!existsSync(path)) {
      const hint = STARTER_SOURCES.find((x) => x.entity === s.entity)?.from;
      checks.push({ status: "fail", label: `${s.path} is missing`, detail: purpose(s.entity), fix: hint ? `Export from: ${hint}. Save it as ${s.path}.` : `Save the export as ${s.path}.` });
      sources.push({ name: s.name, entity: s.entity, rows: 0, mapped: [], unmapped: starter ? Object.keys(starter.fields) : [], ok: false });
      continue;
    }
    let rows: Record<string, unknown>[];
    try {
      const text = readFileSync(path, "utf8");
      const fmt = s.format ?? (s.path.endsWith(".jsonl") ? "jsonl" : "csv");
      rows = fmt === "jsonl" ? text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : parseCsv(text);
    } catch (e) {
      checks.push({ status: "fail", label: `${s.path} cannot be parsed`, detail: (e as Error).message, fix: "Export as UTF-8 CSV with a header row, comma-separated." });
      sources.push({ name: s.name, entity: s.entity, rows: 0, mapped: [], unmapped: [], ok: false });
      continue;
    }
    counts[s.name] = rows.length;
    const cols = new Set<string>();
    for (const r of rows.slice(0, 50)) for (const k of Object.keys(r)) cols.add(k);
    const header = cols.size ? [...cols] : (readFileSync(path, "utf8").split(/\r?\n/)[0] ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    const fields = starter ? Object.keys(starter.fields) : [];
    const mapped = fields.filter((f) => matchColumn(f, header) ?? (f === starter?.key ? matchColumn(`${s.entity.toLowerCase()}_id`, header) : undefined));
    const unmapped = fields.filter((f) => !mapped.includes(f));
    const ok = rows.length > 0 && (!starter || mapped.includes(starter.key));
    sources.push({ name: s.name, entity: s.entity, rows: rows.length, mapped, unmapped, ok });
    if (!starter) checks.push({ status: "warn", label: `${s.path}: unknown entity ${s.entity}`, fix: `Use one of ${GTM_STARTER.map((e) => e.name).join(", ")}.` });
    else if (!rows.length) checks.push({ status: "warn", label: `${s.path} has only a header row`, detail: purpose(s.entity), fix: `Paste your export into it. Usually from: ${STARTER_SOURCES.find((x) => x.entity === s.entity)?.from ?? "your tools"}.` });
    else if (!mapped.includes(starter.key)) checks.push({ status: "warn", label: `${s.path}: no id column found`, detail: `Columns: ${header.join(", ")}`, fix: `Add a column \`${starter.key}\` (or ${s.entity.toLowerCase()}_id) that identifies each row.` });
    else checks.push({ status: unmapped.length ? "warn" : "ok", label: `${s.path}: ${rows.length} rows · ${s.entity}`, detail: `found ${mapped.join(", ")}${unmapped.length ? ` · not found: ${unmapped.join(", ")}` : ""}`, fix: unmapped.length ? `Optional: add columns for ${unmapped.join(", ")}; usual spellings are understood.` : undefined });
    if (rows.length) loaded.push(s);
  }

  /* an export far smaller than at the last run is usually a partial one */
  for (const d of findDrops(readCounts(join(dir, config.stateDir ?? ".allbound")), counts, config.sources))
    checks.push({ status: "fail", label: `${d.path} shrank from ${d.before} to ${d.now} rows`, detail: "A drop this sharp is usually a filter or page limit left on in the export.", fix: "Re-export the full file. If the drop is real, run any command once with --accept-drop." });

  /* tracking hygiene in the exports: one line here, the details in `allbound tracking` */
  const hygiene = checkExports(config, dir).checks.filter((c) => c.status !== "ok");
  if (hygiene.length) checks.push({ status: "warn", label: `Tracking: ${hygiene.length} finding${hygiene.length === 1 ? "" : "s"} in your exports`, detail: hygiene[0]!.label, fix: `Run \`${run.cli} tracking\` for each finding and its fix (add --site your-domain.com to check the website too).` });

  /* entities no source feeds yet */
  const configured = new Set(config.sources.map((s) => s.entity));
  for (const e of GTM_STARTER) {
    if (configured.has(e.name)) continue;
    const hint = STARTER_SOURCES.find((x) => x.entity === e.name);
    checks.push({ status: "warn", label: `No source for ${e.name}`, detail: purpose(e.name), fix: hint ? `Add { "name": "${hint.name}", "path": "exports/${hint.file}", "entity": "${e.name}" } to sources. From: ${hint.from}.` : undefined });
  }

  /* the audit on what is there, in memory: nothing is written */
  let tallies: Tallies | undefined;
  let score: number | undefined;
  let decisions: DoctorReport["decisions"];
  const next: string[] = [];
  if (loaded.length) {
    try {
      const store = new Store(loaded, dir);
      const o = ground(loaded, (s) => store.columns(s.name));
      tallies = outcomeTallies(o, store).tallies;
      const a = audit(o, store);
      score = a.score;
      decisions = { ready: a.decisions.filter((d) => d.status === "ready").length, partial: a.decisions.filter((d) => d.status === "partial").length, blocked: a.decisions.filter((d) => d.status === "blocked").length };
      for (const u of a.next.slice(0, 3)) next.push(`${u.label} (unlocks ${u.unlocks.length})`);
    } catch (e) {
      checks.push({ status: "warn", label: "Audit could not run on these files", detail: (e as Error).message });
    }
  }

  /* state and version control */
  const state = join(dir, config.stateDir ?? ".allbound");
  checks.push(existsSync(join(state, "ontology.json"))
    ? { status: "ok", label: `Ontology state in ${config.stateDir ?? ".allbound"}/`, detail: "Commit it: its history is your repository's history." }
    : { status: "ok", label: "Ontology starts on first run", detail: "v0 is written to .allbound/ the first time you run describe, audit or report." });
  /* lessons: what agents rely on, and whether the memory is learning */
  const lessonFile = join(state, "lessons.jsonl");
  if (existsSync(lessonFile)) {
    try {
      const all = new Lessons(lessonFile).all();
      const st = lessonStats(all);
      checks.push({
        status: "ok",
        label: `Lessons: ${st.approved} approved (${st.rules} rules, ${st.playbooks} playbooks), ${st.drafts} draft${st.drafts === 1 ? "" : "s"} waiting`,
        detail: st.corrections ? `${st.corrections} correction${st.corrections === 1 ? "" : "s"}, ${st.repeated.length} given again although a lesson already said it. That number should fall to zero.` : undefined,
      });
      if (st.conflicts.length) checks.push({ status: "warn", label: `Lessons: ${st.conflicts.length} pair${st.conflicts.length === 1 ? " may contradict" : "s may contradict"}`, detail: st.conflicts.map((c) => `${c.a} and ${c.b}: ${c.why}`).join("; "), fix: `Retire the stale one with \`${run.cli} lessons reject <id>\`, or replace it with \`--fix "..."\`. If both are right: \`${run.cli} lessons keep ${st.conflicts[0]!.a} ${st.conflicts[0]!.b}\`.` });
      const old = care(all, { tallies }).items.filter((x) => x.why !== "conflict");
      if (old.length) checks.push({ status: "warn", label: `Lessons: ${old.length} to look at again`, detail: `The exports no longer show it, it is there twice, or nobody has looked at it for ${CARE_DAYS} days.`, fix: `\`${run.cli} lessons check\` lists them with the command for each.` });
    } catch (e) {
      checks.push({ status: "warn", label: "lessons.jsonl cannot be read", detail: (e as Error).message, fix: "Each line must be one JSON object. Look at the last lines git merged." });
    }
  }

  let d = dir;
  let git = false;
  for (let i = 0; i < 12; i++) { if (existsSync(join(d, ".git"))) { git = true; break; } const up = dirname(d); if (up === d) break; d = up; }
  checks.push(git ? { status: "ok", label: "Inside a git repository" } : { status: "warn", label: "Not a git repository", fix: "Run `git init` (or use the starter template) so every ontology version is reviewed and kept." });

  const ready = sources.filter((s) => s.ok).length;
  return { checks, sources, ready, total: Math.max(config.sources.length, STARTER_SOURCES.length), score, decisions, next, mcp, ok: !checks.some((c) => c.status === "fail") && ready > 0 };
}

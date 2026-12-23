#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { serve } from "./mcp.js";
import { audit, missingLabel } from "./audit.js";
import { renderReport } from "./report.js";
import { audience, rankAccounts } from "./motion.js";
import { Project } from "./project.js";
import { doctor, init, invocation } from "./setup.js";
import { tracking } from "./tracking.js";
import { learnings, learningsMarkdown, Memory, memoryConfig, missItems, outcomeItems } from "./memory.js";
import { lessonItems, lessonStats, recall } from "./lessons.js";
import { newCandidates, outcomeCandidates, outcomeTallies } from "./promote.js";
import { care, CARE_DAYS } from "./care.js";
import { dropMessage } from "./guard.js";
import { FACTORY_FILE, initFactory } from "./factory.js";
import { factoryAt } from "./mcp.js";
const HELP = `allbound · an evolving GTM ontology for outbound, inbound and ads

Usage: allbound <command> [options]

  init [dir] [--starter]           set up a project: config, export templates, exports folder
       [--site example.com]        --starter adds scripts, AGENTS.md, skills, MCP config, README
  doctor                           check what is there, what is missing, how to fix it
  tracking [--site example.com]    website tags (analytics, ads, consent, visitor id) and
                                   channel hygiene in your exports
  describe                         the current ontology
  ask --measure Cost.amount        answer from the ontology (logged)
      [--by channel] [--op sum|count|avg]
      [--from 2026-04-01] [--to 2026-07-01] [--date-field date]
      [--where field=value] [--q "the question in words"]
  gaps [--min 2]                   what keeps being asked and cannot be answered
  evolve [--commit] [--min 2]      propose, evaluate and (with --commit) accept changes
  history                          every version with what changed
  accounts [--days 30] [--min 2]   the ranked Allbound list with next steps
           [--now YYYY-MM-DD] [--limit 20]
  audience --out file.csv          hashed contacts of ranked accounts for matched audiences
  audit [--now YYYY-MM-DD]         which decisions your data can answer, the story, what to add
  report --out report.html         the audit as a one-file HTML report with charts
  mcp                              run the MCP server on stdio
  lessons                          drafts waiting for a person, approved lessons, and how
                                   often the same correction had to be given again
  lessons approve <id>             a person decides; agents rely only on approved ones
          [--confidence 0.8]
  lessons reject <id>              reject a draft, or retire a rule that went stale
          [--fix "the right lesson"]  ...and record what is right instead (a correction)
          [--same-as <id>]         ...because that lesson already says it
  lessons check [--days 90]        the short weekly list: lessons the exports no longer show,
          [--limit 7]              that clash, say the same, or that nobody looked at in 90 days
  lessons keep <id> [<id>]         you looked again and it is still right
  lessons add --q "lesson"         add a lesson yourself (approved as written)
          [--kind rule|playbook] [--correction] [--confidence 0.9]
  lessons promote [--min 5]        outcomes in the exports worth a lesson: a channel that
          [--write]                booked next to one that did not; --write saves drafts
  lessons recall [--topic "..."]   what an agent gets from list_lessons for that work
  factory init                     content factory: writes factory.json (brand, channels, stations)
  factory add --q "title" --brief brief.md [--channel ad --channel email]
                                   one brief in, one piece per channel
  factory next                     the next job for an agent, as JSON
  factory submit <job> --file f    hand a draft back; it is checked and moves on or comes back
  factory status                   what is open, stuck, waiting for a person, approved
  factory show <id>                one piece with its text
  factory approve <id> ...         a person's yes: writes the piece to content/
          [--anyway]               also with claims the reviewer found no proof for
  factory back <id> --fix "why"    a person's no, with the reason
          [--station write] [--learn]  --learn also keeps it as a lesson for every piece
  factory drop <id>                stop a piece
  factory recheck [--reopen]       after a price or a rule changed: which pieces are wrong now;
                                   --reopen sends them back to be corrected
  factory check --file f [--channel ad]  check any text against the brand
  memory status                    optional long-term memory (Hindsight): is it reachable
  memory sync [--wait]             send outcomes per account, agent misses and approved
                                   lessons to memory
  memory recall --q "..."          search memory
  memory reflect --q "..."         reason over memory
  memory learnings [--out LEARNINGS.md]  what the outcomes teach, as a file to review in git

Options: --config path/to/allbound.config.json (default ./allbound.config.json), --json
         --accept-drop  take a much smaller export as real. Without it, commands that
                        read exports stop when one lost over 75% of its rows since the
                        last run: usually a partial export.
Docs: https://www.aiporate.com/setup`;
const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        config: { type: "string", default: "allbound.config.json" },
        json: { type: "boolean", default: false },
        measure: { type: "string" },
        by: { type: "string", multiple: true },
        op: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        "date-field": { type: "string", default: "date" },
        where: { type: "string", multiple: true },
        q: { type: "string" },
        min: { type: "string" },
        commit: { type: "boolean", default: false },
        days: { type: "string" },
        now: { type: "string" },
        limit: { type: "string" },
        out: { type: "string" },
        dir: { type: "string", default: "." },
        site: { type: "string" },
        starter: { type: "boolean", default: false },
        wait: { type: "boolean", default: false },
        fix: { type: "string" },
        kind: { type: "string" },
        confidence: { type: "string" },
        correction: { type: "boolean", default: false },
        "same-as": { type: "string" },
        write: { type: "boolean", default: false },
        topic: { type: "string" },
        brief: { type: "string" },
        file: { type: "string" },
        channel: { type: "string", multiple: true },
        station: { type: "string" },
        learn: { type: "boolean", default: false },
        reopen: { type: "boolean", default: false },
        anyway: { type: "boolean", default: false },
        "accept-drop": { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
    },
});
const cmd = positionals[0];
if (!cmd || v.help) {
    console.log(HELP);
    process.exit(0);
}
const print = (x) => console.log(JSON.stringify(x, null, 2));
const mark = { ok: "\u2713", warn: "!", fail: "\u2717" };
const line = (c, pad = "  ") => console.log(`${pad}${mark[c.status]} ${c.label}${c.detail ? `\n${pad}    ${c.detail}` : ""}${c.fix && c.status !== "ok" ? `\n${pad}    fix: ${c.fix}` : ""}`);
/* the setup commands run before a project exists */
if (cmd === "init") {
    const dir = positionals[1] ?? v.dir;
    let r;
    try {
        r = init(dir, { site: v.site, starter: v.starter });
    }
    catch (e) {
        console.error(e.message);
        process.exit(1);
    }
    if (v.json)
        print(r);
    else {
        for (const f of r.created)
            console.log(`  + ${f}`);
        for (const f of r.skipped)
            console.log(`  = ${f} (exists, left as it is)`);
        const cd = dir === "." ? "" : `cd ${dir}, then `;
        console.log(v.starter
            ? `\nNext: ${cd}npm install and npm run doctor. Open the folder in Claude Code, Codex or Cursor: AGENTS.md tells the agent the rest.`
            : `\nNext: put your exports into exports/ (see exports/README.md), then run \`${invocation().cli} doctor\`.`);
    }
    process.exit(0);
}
if (cmd === "doctor") {
    const r = doctor(v.config);
    if (v.json) {
        print(r);
        process.exit(r.ok ? 0 : 1);
    }
    console.log("allbound doctor\n");
    for (const c of r.checks)
        line(c);
    console.log(`\n  sources ready  ${r.ready}/${r.total}`);
    if (r.score !== undefined && r.decisions)
        console.log(`  audit score    ${r.score}/100 · ${r.decisions.ready} decisions ready, ${r.decisions.partial} partial, ${r.decisions.blocked} blocked`);
    if (r.next.length)
        console.log(`  add next       ${r.next.join(" · ")}`);
    console.log(`\n  Connect your agent:\n    ${r.mcp}`);
    const failing = r.checks.some((c) => c.status === "fail");
    const run = invocation().cli;
    console.log(r.ok ? `\nReady. Run \`${run} audit\` or \`${run} report --out report.html\`.`
        : failing ? "\nNot ready yet: fix the points marked \u2717, then run doctor again."
            : "\nNot ready yet: no source has rows. Start with your CRM accounts export, then run doctor again.");
    process.exit(r.ok ? 0 : 1);
}
if (cmd === "tracking") {
    const r = await tracking(v.config, { site: v.site });
    if (v.json) {
        print(r);
        process.exit(r.ok ? 0 : 1);
    }
    console.log("allbound tracking\n");
    if (r.site) {
        console.log(`  Website · ${r.site.finalUrl ?? r.site.url}`);
        for (const c of r.site.checks)
            line(c, "    ");
    }
    else
        console.log("  Website · not checked: add --site your-domain.com, or \"site\" to allbound.config.json");
    console.log("");
    if (!r.exports)
        console.log("  Exports · no allbound.config.json here");
    else if (!r.exports.checks.length)
        console.log("  Exports · no touches, costs or meetings with rows yet");
    else {
        console.log("  Exports");
        for (const c of r.exports.checks)
            line(c, "    ");
    }
    console.log(r.findings ? `\n${r.findings} finding${r.findings === 1 ? "" : "s"}.` : "\nNothing to fix.");
    if (r.site)
        console.log("The page source shows what loads first; tags inside a tag manager only show in its preview.\nFor a full GA4 + GTM plan built with your agent, see the open-source skill analytics-tracking-automation:\n  https://github.com/jtrackingai/analytics-tracking-automation");
    process.exit(r.ok ? 0 : 1);
}
/* the content factory needs no exports, so it runs without a project config */
if (cmd === "factory") {
    try {
        factoryCommand(positionals[1] ?? "status", positionals.slice(2));
    }
    catch (e) {
        console.error(e.message);
        process.exit(1);
    }
    process.exit();
}
function factoryCommand(sub, ids) {
    const dir = dirname(resolve(v.config));
    if (sub === "init") {
        console.log(initFactory(dir)
            ? `+ ${FACTORY_FILE}\n\nNext: put in your voice, your facts with their source, and the words you never use. Then \`allbound factory add --q "title" --brief brief.md\`.`
            : `= ${FACTORY_FILE} (exists, left as it is)`);
        return;
    }
    const f = factoryAt(resolve(v.config));
    if (!f)
        throw new Error(`No ${FACTORY_FILE} here. \`allbound factory init\` writes one.`);
    const need = (x, what) => { if (x === undefined)
        throw new Error(`factory ${sub} needs ${what}.`); return x; };
    const text = () => readFileSync(v.file === undefined || v.file === "-" ? 0 : v.file, "utf8");
    const why = (l) => l.map((x) => `\n      ${x.says}`).join("");
    switch (sub) {
        case "add": {
            const r = f.add(need(v.q, '--q "title"'), readFileSync(need(v.brief, "--brief <file>"), "utf8"), { channels: v.channel });
            if (v.json) {
                print(r);
                break;
            }
            console.log(`Order ${r.id}: ${r.channels.join(", ")}.${r.warning ? `\n! ${r.warning}` : ""}`);
            break;
        }
        case "next":
            print(f.next() ?? { job: null, says: "Nothing open.", ...f.status(), pieces: undefined });
            break;
        case "submit": {
            const r = f.submit(need(ids[0], "the job id from `factory next`"), text());
            print(r);
            if (!r.pass)
                process.exitCode = 1;
            break;
        }
        case "status": {
            const s = f.status();
            if (v.json) {
                print(s);
                break;
            }
            if (!s.pieces.length) {
                console.log('No orders yet. `allbound factory add --q "title" --brief brief.md` starts one.');
                break;
            }
            console.log(`${s.open} open · ${s.stuck} stuck · ${s.waiting} waiting for a person · ${s.approved} approved\n`);
            for (const p of s.pieces)
                console.log(`  ${p.status.padEnd(9)} ${p.id}${p.status === "ready" ? `  at ${p.station}${p.try > 1 ? `, try ${p.try}` : ""}` : ""}${why(p.findings)}`);
            if (s.stations.length)
                console.log(`\n  right on the first try: ${s.stations.map((x) => `${x.station} ${x.first_pass}/${x.drafts}`).join(" · ")}`);
            if (s.sent_back_for.length)
                console.log(`  sent back most for:     ${s.sent_back_for.slice(0, 3).map((x) => `${x.what} (${x.times}x)`).join(" · ")}`);
            break;
        }
        case "show": {
            const u = f.units().find((x) => x.id === need(ids[0], "the id"));
            if (!u)
                throw new Error(`No piece ${ids[0]}.`);
            if (v.json)
                print(u);
            else
                console.log(`${u.id} · ${u.status}${why(u.findings)}\n\n${u.text ?? "No text yet."}${u.proof?.length ? `\n\nWhat it claims, and where that comes from:\n${u.proof.map((p) => `  “${p.says}”\n      ${p.facts.map((x) => `${x.fact} (${x.source})`).join("\n      ")}`).join("\n")}` : ""}`);
            break;
        }
        case "approve":
            need(ids[0], "the id");
            for (const id of ids)
                console.log(`Approved ${id} -> ${f.approve(id, "person", { anyway: v.anyway })}`);
            break;
        case "back": {
            const r = f.back(need(ids[0], "the id"), need(v.fix, '--fix "what should change"'), { station: v.station, learn: v.learn });
            console.log(`Back to ${r.station}.${r.lesson ? ` Kept as lesson ${r.lesson}: every later piece gets it.` : ""}`);
            break;
        }
        case "drop":
            f.drop(need(ids[0], "the id"));
            console.log(`Dropped ${ids[0]}.`);
            break;
        case "recheck": {
            const r = f.recheck({ reopen: v.reopen });
            if (v.json) {
                print(r);
                break;
            }
            for (const x of r)
                console.log(`  ${x.status.padEnd(9)} ${x.id}${why(x.findings)}`);
            console.log(!r.length ? "Every finished piece still follows the rules."
                : v.reopen ? `\n${r.length} sent back to be corrected. The files in ${f.config.out ?? "content"}/ stay as they are until you approve the new version.`
                    : `\n${r.length} no longer follow the rules. --reopen sends them back to be corrected.`);
            break;
        }
        case "check": {
            const r = f.check(text(), v.channel?.[0]);
            if (v.json)
                print(r);
            else
                console.log(r.length ? r.map((x) => `\u2717 ${x.says}`).join("\n") : "\u2713 Follows the rules.");
            if (r.length)
                process.exitCode = 1;
            break;
        }
        default: throw new Error(`Unknown factory command "${sub}". \`allbound --help\` lists them.`);
    }
}
/* agents connect before a project exists: the server starts anyway and
   says how to set one up, then opens the project once the config is there */
if (cmd === "mcp") {
    const base = existsSync(resolve(v.config)) ? process.cwd() : process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    serve(resolve(base, v.config));
}
else if (cmd !== "factory")
    await run(cmd);
async function run(cmd) {
    const p = new Project(v.config);
    /* a much smaller export is usually a partial one: stop before anything reads it */
    if (["ask", "evolve", "accounts", "audience", "audit", "report"].includes(cmd) || (cmd === "memory" && positionals[1] === "sync") || (cmd === "lessons" && ["promote", "check"].includes(positionals[1] ?? ""))) {
        if (p.drops.length && !v["accept-drop"]) {
            console.error(dropMessage(p.drops));
            process.exit(1);
        }
        p.keepCounts();
    }
    switch (cmd) {
        case "describe": {
            if (v.json) {
                print(p.ontology);
                break;
            }
            const o = p.ontology;
            console.log(`v${o.version} · ${o.note}\n`);
            for (const e of o.entities)
                console.log(`  ${e.name.padEnd(9)} ${Object.entries(e.fields).map(([f, t]) => `${f}:${t}`).join("  ")}`);
            if (o.relations.length)
                console.log(`\n  relations    ${o.relations.map((r) => `${r.from}.${r.via} -> ${r.to}`).join("  ")}`);
            if (o.constraints.length)
                console.log(`  constraints  ${o.constraints.map((c) => `${c.id} ${JSON.stringify(c.rule)}`).join("  ")}`);
            break;
        }
        case "ask": {
            if (!v.measure) {
                console.error("ask needs --measure, e.g. --measure Cost.amount");
                process.exit(2);
            }
            const where = [];
            if (v.from)
                where.push({ field: v["date-field"], gte: v.from });
            if (v.to)
                where.push({ field: v["date-field"], lt: v.to });
            for (const w of v.where ?? []) {
                const [field, eq] = w.split("=");
                if (field && eq !== undefined)
                    where.push({ field, eq });
            }
            const q = { question: v.q, measure: v.measure, op: v.op, by: v.by, where };
            const s = p.ask(q, "cli");
            if (v.json) {
                print(s);
                break;
            }
            if (!s.ok) {
                console.log(`v${s.version} cannot answer yet. Missing:`);
                for (const m of s.missing)
                    console.log(`  - ${m.kind === "relation" ? `relation ${m.from} -> ${m.to}` : m.kind === "field" ? `${m.entity}.${m.field}` : `entity ${m.entity}`}`);
                console.log("Logged. Run `allbound gaps` to see what keeps coming up.");
                process.exitCode = 1;
                break;
            }
            console.log(`v${s.version} · touched ${s.touched.fields.join(", ")}`);
            console.table(s.rows);
            break;
        }
        case "gaps": {
            const g = p.gaps(Number(v.min ?? 2));
            if (v.json) {
                print(g);
                break;
            }
            if (!g.length)
                console.log("No recurring gaps.");
            for (const x of g) {
                const m = x.missing;
                const label = m.kind === "relation" ? `relation ${m.from} -> ${m.to}` : m.kind === "field" ? `${m.entity}.${m.field}` : `entity ${m.entity}`;
                console.log(`${String(x.count).padStart(3)}x  ${label}${x.questions[0] ? `   e.g. "${x.questions[0]}"` : ""}`);
            }
            break;
        }
        case "evolve": {
            const steps = p.evolve({ commit: v.commit, minCount: Number(v.min ?? 2) });
            if (v.json) {
                print(steps);
                break;
            }
            if (!steps.length)
                console.log("Nothing to change. The ontology answers what is being asked.");
            for (const s of steps) {
                if (s.needs_data) {
                    console.log(`  ·  needs data: ${s.needs_data}`);
                    continue;
                }
                const mark = s.evaluation.accept ? (s.committed !== undefined ? `v${s.committed}` : "ok") : "no";
                console.log(`  ${mark.padEnd(4)} ${s.change.op} · ${s.evaluation.why}\n       ${s.change.reason}`);
            }
            if (!v.commit && steps.some((s) => s.evaluation?.accept))
                console.log("\nDry run. Re-run with --commit to accept.");
            break;
        }
        case "history": {
            const h = p.history();
            if (v.json) {
                print(h);
                break;
            }
            for (const x of h)
                console.log(`  v${x.version}  ${x.at.slice(0, 16).replace("T", " ")}  ${x.note}`);
            break;
        }
        case "accounts": {
            const r = rankAccounts(p.ontology, p.store, { days: Number(v.days ?? 30), minSignals: Number(v.min ?? 2), now: v.now }).slice(0, Number(v.limit ?? 20));
            if (v.json) {
                print(r);
                break;
            }
            for (const a of r)
                console.log(`${String(a.score).padStart(5)}  ${a.name.padEnd(24)} ${a.why}\n       outbound: ${a.next.outbound}\n       inbound:  ${a.next.inbound}\n       ads:      ${a.next.ads}`);
            if (!r.length) {
                /* an empty list must say why, or it reads as "nothing to do" */
                const days = Number(v.days ?? 30), min = Number(v.min ?? 2);
                const newest = p.store.rows(p.ontology, "Signal").map((s) => String(s.date ?? "")).filter(Boolean).sort().at(-1);
                console.log(newest
                    ? `No account has ${min} or more signals in the last ${days} days. Newest signal: ${newest}.\nAdd a fresh signals export, or widen the window: accounts --days 90 --min 1`
                    : "No signals yet. Add exports/signals.csv (website visits, intent, job changes) and run it again.");
            }
            break;
        }
        case "audience": {
            const r = rankAccounts(p.ontology, p.store, { days: Number(v.days ?? 30), minSignals: Number(v.min ?? 2), now: v.now });
            const rows = audience(p.ontology, p.store, r);
            const csv = "account_id,email_sha256\n" + rows.map((x) => `${x.account_id},${x.email_sha256}`).join("\n") + "\n";
            if (v.out) {
                writeFileSync(v.out, csv);
                console.log(`${rows.length} hashed contacts from ${r.length} accounts -> ${v.out}`);
            }
            else
                process.stdout.write(csv);
            break;
        }
        case "audit": {
            const a = audit(p.ontology, p.store, { now: v.now });
            if (v.json) {
                print(a);
                break;
            }
            console.log(`score ${a.score}/100 · v${a.version} · ${a.period.from} to ${a.period.to}\n`);
            for (const x of a.processes)
                console.log(`  ${x.label.padEnd(12)} ${"█".repeat(Math.round(x.score / 5)).padEnd(20, "·")} ${String(x.score).padStart(3)}%  ${x.ready}/${x.total} ready`);
            console.log("");
            for (const d of a.decisions)
                console.log(`  ${d.status.padEnd(8)} ${d.decision}${d.missing.length ? `\n           needs ${d.missing.map(missingLabel).join(", ")}` : ""}`);
            if (a.insights.length) {
                console.log("");
                for (const i of a.insights)
                    console.log(`  · ${i.headline}`);
            }
            if (a.next.length) {
                console.log("\nAdd next:");
                for (const u of a.next.slice(0, 5))
                    console.log(`  ${u.label.padEnd(24)} unlocks ${u.unlocks.length}`);
            }
            break;
        }
        case "report": {
            const a = audit(p.ontology, p.store, { now: v.now });
            const html = renderReport(a);
            if (v.out) {
                writeFileSync(v.out, html);
                console.log(`report written to ${v.out} (score ${a.score}/100)`);
            }
            else
                process.stdout.write(html);
            break;
        }
        case "lessons": {
            const sub = positionals[1] ?? "list";
            const conf = () => (v.confidence === undefined ? undefined : Number(v.confidence));
            const tag = (l) => `${l.kind}, ${l.source.replace("_", " ")}, ${l.confidence.toFixed(1)}`;
            const synced = memoryConfig(p.config) ? " `allbound memory sync` sends it to memory." : "";
            try {
                if (sub === "list") {
                    const all = p.lessons.all();
                    const st = lessonStats(all);
                    if (v.json) {
                        print(all);
                        break;
                    }
                    const drafts = all.filter((l) => l.status === "draft"), approved = all.filter((l) => l.status === "approved");
                    if (!drafts.length && !approved.length)
                        console.log('No lessons yet. Agents propose them over MCP (propose_lesson); add your own with `allbound lessons add --q "..."`; `allbound lessons promote` looks for them in your exports.');
                    if (drafts.length) {
                        console.log(`Drafts, waiting for a person (${drafts.length})`);
                        for (const l of drafts)
                            console.log(`  ${l.id}  ${l.content}\n            ${l.by}, ${l.at.slice(0, 10)} · ${tag(l)}${l.context ? ` · ${l.context}` : ""}`);
                        console.log('  Approve with `allbound lessons approve <id>`, reject with `allbound lessons reject <id>`, or correct with `reject <id> --fix "..."`.\n');
                    }
                    if (approved.length) {
                        console.log(`Approved (${st.approved}: ${st.rules} rules, ${st.playbooks} playbooks)`);
                        for (const l of approved)
                            console.log(`  ${l.id}  ${l.content}  (${tag(l)})`);
                    }
                    if (st.corrections) {
                        console.log(`\nCorrections ${st.corrections} · given again although a lesson already said it: ${st.repeated.length}`);
                        for (const r of st.repeated)
                            console.log(`  ${r.id} repeats ${r.same_as}: check that agents call list_lessons with a topic before this kind of work.`);
                    }
                    for (const c of st.conflicts)
                        console.log(`\n! ${c.a} and ${c.b} may contradict (${c.why}). Retire the stale one: \`allbound lessons reject <id>\`, or if both are right: \`allbound lessons keep ${c.a} ${c.b}\`.`);
                }
                else if (sub === "add") {
                    if (!v.q) {
                        console.error('lessons add needs --q "the lesson"');
                        process.exit(2);
                    }
                    const before = p.lessons.all();
                    const l = p.lessons.add(v.q, { by: "person", approved: true, kind: v.kind, source: v.correction ? "correction" : undefined, confidence: conf() });
                    console.log(`Kept as ${l.id} (${tag(l)}).${synced}`);
                    if (v.correction) {
                        const rep = lessonStats([...before, l]).repeated.find((r) => r.id === l.id);
                        if (rep)
                            console.log(`Lesson ${rep.same_as} already said this, so this counts as a repeated correction. Agents had the rule and did not apply it: make sure they call list_lessons with a topic first.`);
                    }
                }
                else if (sub === "approve" || sub === "reject") {
                    const id = positionals[2];
                    if (!id) {
                        console.error(`lessons ${sub} needs the id, e.g. \`allbound lessons ${sub} 3f9a01bc\``);
                        process.exit(2);
                    }
                    if (sub === "reject" && v.fix) {
                        const { retired, lesson } = p.lessons.correct(id, v.fix);
                        console.log(`Rejected ${retired.id} and kept the correction as ${lesson.id} (${tag(lesson)}). Agents see it in list_lessons now.${synced}`);
                        break;
                    }
                    const gone = memoryConfig(p.config) ? " `allbound memory sync` takes it out of memory too." : "";
                    if (sub === "reject" && v["same-as"]) {
                        const l = p.lessons.decide(id, "rejected", { sameAs: v["same-as"] });
                        console.log(`Retired ${l.id}: ${l.same_as} says the same and stays.${gone}`);
                        break;
                    }
                    const was = p.lessons.all().find((x) => x.id === id)?.status;
                    const l = p.lessons.decide(id, sub === "approve" ? "approved" : "rejected", { confidence: conf() });
                    console.log(l.status === "approved" ? `Approved ${l.id} (${tag(l)}). Agents see it in list_lessons now.${synced}` : `Rejected ${l.id}. Agents proposing it again get "rejected" back.${was === "approved" ? gone : ""}`);
                }
                else if (sub === "keep") {
                    const ids = positionals.slice(2);
                    if (!ids.length) {
                        console.error("lessons keep needs the id, e.g. `allbound lessons keep 3f9a01bc`");
                        process.exit(2);
                    }
                    for (const id of ids) {
                        const l = p.lessons.keep(id);
                        console.log(`Kept ${l.id}: looked at today, ${l.content}`);
                    }
                }
                else if (sub === "check") {
                    const limit = Number(v.limit ?? 7);
                    if (!Number.isInteger(limit) || limit < 1)
                        throw new Error("--limit is a whole number, 1 or more.");
                    const c = care(p.lessons.all(), {
                        tallies: outcomeTallies(p.ontology, p.store).tallies,
                        days: Number(v.days ?? CARE_DAYS),
                        now: v.now ? new Date(v.now) : undefined,
                    });
                    const items = c.items.slice(0, limit), more = c.items.length - items.length;
                    if (v.json) {
                        print({ checked: c.checked, items, more });
                        break;
                    }
                    if (!c.checked) {
                        console.log("No approved lessons yet, so nothing can be out of date.");
                        break;
                    }
                    if (!items.length) {
                        console.log(`Nothing to decide: ${c.checked} approved lesson${c.checked === 1 ? "" : "s"} checked.`);
                        break;
                    }
                    console.log(`${c.items.length} thing${c.items.length === 1 ? "" : "s"} to decide, ${c.checked} approved lesson${c.checked === 1 ? "" : "s"} checked. Agents use them as they are until you do.`);
                    const title = { data: "The exports no longer show it", conflict: "These two may contradict", duplicate: "These two say nearly the same", age: "Nobody has looked at it for a while" };
                    const date = (l) => (l.confirmed_at ? `kept ${l.confirmed_at.slice(0, 10)}` : `approved ${(l.decided_at ?? "").slice(0, 10)}`);
                    items.forEach((it, i) => {
                        const { lesson: a, other: b } = it;
                        console.log(`\n${i + 1}. ${title[it.why]}${it.why === "duplicate" ? "" : ` (${it.why === "data" ? "now " : ""}${it.detail})`}`);
                        for (const l of b ? [a, b] : [a])
                            console.log(`   ${l.id}  ${l.content}  (${date(l)})`);
                        if (it.why === "duplicate")
                            console.log(`   one is enough:   allbound lessons reject ${a.id} --same-as ${b.id}`);
                        else
                            console.log(`   drop it:         allbound lessons reject ${b ? "<id>" : a.id}   or say what is right instead: --fix "..."`);
                        console.log(`   ${b ? "both are right: " : "still right:    "} allbound lessons keep ${a.id}${b ? ` ${b.id}` : ""}`);
                    });
                    if (more)
                        console.log(`\n${more} more, shown once these are decided (or with --limit ${c.items.length}).`);
                }
                else if (sub === "promote") {
                    const all = outcomeCandidates(p.ontology, p.store, { minAccounts: Number(v.min ?? 5) });
                    const fresh = newCandidates(all, p.lessons.all());
                    if (v.write)
                        for (const c of fresh)
                            p.lessons.add(c.content, { by: "allbound (promote)", context: c.context, kind: c.kind, source: c.source, confidence: c.confidence, key: c.key });
                    if (v.json) {
                        print({ candidates: fresh, already_seen: all.length - fresh.length, written: v.write });
                        break;
                    }
                    if (!fresh.length)
                        console.log(all.length ? `Nothing new: the ${all.length} outcome${all.length === 1 ? " is" : "s are"} already drafted, approved or rejected.` : `No outcome is clear enough yet. A lesson needs, in one segment, a channel that booked meetings next to one that booked none, each with ${Number(v.min ?? 5)} or more accounts touched.`);
                    for (const c of fresh)
                        console.log(`  ${c.confidence.toFixed(1)}  ${c.content}`);
                    if (fresh.length)
                        console.log(v.write ? `\n${fresh.length} draft${fresh.length === 1 ? "" : "s"} saved. A person approves each with \`allbound lessons approve <id>\`.` : "\nDry run. Re-run with --write to save them as drafts.");
                }
                else if (sub === "recall") {
                    const r = recall(p.lessons.all(), { topic: v.topic, kind: v.kind });
                    if (v.json) {
                        print(r);
                        break;
                    }
                    if (!r.lessons.length)
                        console.log("No approved lessons yet: agents get nothing to rely on.");
                    for (const l of r.lessons)
                        console.log(`  ${l.id}  ${l.content}  (${l.kind}, ${l.confidence.toFixed(1)})`);
                    console.log(`\n${r.lessons.length} served${v.topic ? `, ${r.matched} matching "${v.topic}"` : ""}${r.held_back ? `, ${r.held_back} held back (lower confidence, over the size budget, or a duplicate)` : ""}.`);
                }
                else {
                    console.error(`Unknown lessons command "${sub}".`);
                    process.exit(2);
                }
            }
            catch (e) {
                console.error(e.message);
                process.exit(2);
            }
            break;
        }
        case "memory": {
            const cfg = memoryConfig(p.config);
            const sub = positionals[1] ?? "status";
            if (!cfg) {
                console.error('Memory is off. Run a Hindsight server and add "memory": { "url": "http://localhost:8888", "bank": "allbound" } to allbound.config.json (or set HINDSIGHT_URL). See docs/memory.md.');
                process.exit(sub === "status" ? 0 : 2);
            }
            const mem = new Memory(cfg);
            const needQ = () => { if (!v.q) {
                console.error(`memory ${sub} needs --q "..."`);
                process.exit(2);
            } return v.q; };
            try {
                if (sub === "status") {
                    const h = await mem.health();
                    if (v.json)
                        print({ ...cfg, apiKey: cfg.apiKey ? "set" : undefined, health: h });
                    else
                        console.log(`\u2713 Hindsight at ${cfg.url} · bank ${cfg.bank}${cfg.apiKey ? " · API key set" : ""}`);
                }
                else if (sub === "sync") {
                    const outcomes = outcomeItems(p.ontology, p.store), misses = missItems(p.trajectories()), lessons = lessonItems(p.lessons.all());
                    await mem.retain([...outcomes, ...misses, ...lessons], { wait: v.wait });
                    /* a lesson a person retired must not live on in long-term memory */
                    const { removed } = await mem.forget(p.lessons.retired().map((id) => `lesson-${id}`));
                    if (v.json)
                        print({ outcomes: outcomes.length, misses: misses.length, lessons: lessons.length, removed });
                    else
                        console.log(`${outcomes.length} account outcomes, ${misses.length} agent misses and ${lessons.length} approved lessons sent to bank ${cfg.bank}${v.wait ? "" : " (processing in the background)"}. Re-running updates them in place.${removed ? ` ${removed} retired lesson${removed === 1 ? "" : "s"} removed.` : ""}`);
                }
                else if (sub === "recall") {
                    const r = await mem.recall(needQ());
                    if (v.json)
                        print(r);
                    else
                        for (const x of r)
                            console.log(`  · ${x.text}${x.occurred_start ? `  (${x.occurred_start.slice(0, 10)})` : ""}`);
                }
                else if (sub === "reflect") {
                    const r = await mem.reflect(needQ());
                    if (v.json)
                        print(r);
                    else
                        console.log(r.abstained ? "Not enough evidence yet." : r.text);
                }
                else if (sub === "learnings") {
                    const rows = await learnings(mem);
                    const md = learningsMarkdown(cfg.bank, rows);
                    if (v.json)
                        print(rows);
                    else if (v.out) {
                        writeFileSync(v.out, md);
                        console.log(`learnings written to ${v.out}. Review the diff before acting on it.`);
                    }
                    else
                        console.log(md);
                }
                else {
                    console.error(`Unknown memory command "${sub}".`);
                    process.exit(2);
                }
            }
            catch (e) {
                const err = e;
                console.error(err.reached ? err.message : `${err.message}\nIs the Hindsight server running at ${cfg.url}? \`allbound memory status\` checks it.`);
                process.exit(1);
            }
            break;
        }
        default:
            console.error(`Unknown command "${cmd}".\n\n${HELP}`);
            process.exit(2);
    }
}

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { rankAccounts } from "./motion.js";
import { audit } from "./audit.js";
import { invocation, VERSION } from "./setup.js";
import { Project } from "./project.js";
import { Memory, memoryConfig, missItems } from "./memory.js";
import { dropMessage } from "./guard.js";
import { Factory, FACTORY_FILE } from "./factory.js";
import { recall } from "./lessons.js";
/** the order agents follow when a lesson and a written rule disagree */
export const PRECEDENCE = "Rules your team wrote (AGENTS.md, brand guides, claims) win over lessons. Higher confidence wins between lessons. Say which lesson you applied.";
/* A Model Context Protocol server over stdio, no dependencies. Agents can
   read and query the ontology and see its gaps. They cannot change it:
   evolve runs from the CLI, where a person reviews the diff. Every query
   an agent makes is logged, so agent work is what teaches the ontology.
   Lessons follow the same rule: agents propose drafts, people approve. */
const PROTOCOL = "2025-06-18";
const TOOLS = [
    {
        name: "describe_ontology",
        description: "The current GTM ontology: entities, fields, relations, constraints and version. Call this first to know what can be asked.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
        name: "query_slice",
        description: "Answer a question with an aggregate over the ontology. measure is 'Entity.field' (or 'Entity.*' with op count); by lists dimensions as 'field' on the measured entity or 'Entity.field' one relation away; where filters the measured entity. If something is missing the answer says exactly what, and the miss is logged so the ontology can learn it.",
        inputSchema: {
            type: "object",
            required: ["measure"],
            properties: {
                question: { type: "string", description: "The question in plain words, kept in the log." },
                measure: { type: "string", examples: ["Cost.amount", "Meeting.*"] },
                op: { type: "string", enum: ["sum", "count", "avg"] },
                by: { type: "array", items: { type: "string" }, examples: [["channel"], ["Account.industry"]] },
                where: {
                    type: "array",
                    items: { type: "object", required: ["field"], properties: { field: { type: "string" }, eq: { type: ["string", "number"] }, gte: { type: ["string", "number"] }, lt: { type: ["string", "number"] } } },
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "list_gaps",
        description: "Things agents keep asking for that the ontology cannot answer yet, most frequent first.",
        inputSchema: { type: "object", properties: { min_count: { type: "number", default: 2 } }, additionalProperties: false },
    },
    {
        name: "propose_updates",
        description: "Dry run of the next evolution: the small changes that would close the gaps, each with its evaluation. Nothing is written.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
        name: "audit",
        description: "Which marketing decisions the data can answer today (budget by channel, accounts this week, outbound, inbound routing, ads targeting, attribution, SEO and GEO, the weekly pulse), coverage per process, a short story computed from the data, the dashboard each decision deserves, and what data to add next.",
        inputSchema: { type: "object", properties: { now: { type: "string", description: "YYYY-MM-DD, defaults to the latest date in the data" } }, additionalProperties: false },
    },
    {
        name: "rank_accounts",
        description: "The Allbound list: accounts with stacked buying signals, ranked, with the reason and the next step per channel (outbound, inbound, ads).",
        inputSchema: {
            type: "object",
            properties: { days: { type: "number", default: 30 }, min_signals: { type: "number", default: 2 }, now: { type: "string", description: "YYYY-MM-DD, defaults to today" }, limit: { type: "number", default: 20 } },
            additionalProperties: false,
        },
    },
    {
        name: "list_lessons",
        description: "Lessons the team approved: rules to follow and playbooks that worked, per segment and channel. Call it before a piece of work with topic set to that work (e.g. 'outbound email fintech', 'pricing reply', 'linkedin ads'): matching lessons come first, then the most certain, within a small budget. Rules your team wrote in its own files (AGENTS.md, brand guides) win over these. Drafts are only counted: nobody approved them yet.",
        inputSchema: {
            type: "object",
            properties: {
                topic: { type: "string", description: "the work you are about to do, in a few words" },
                kind: { type: "string", enum: ["rule", "playbook"] },
                min_confidence: { type: "number", default: 0.5 },
                max_chars: { type: "number", default: 2000, description: "budget for the lessons served; about 500 tokens by default" },
            },
            additionalProperties: false,
        },
    },
    {
        name: "propose_lesson",
        description: "Suggest one lesson from your work, only when there is a clear signal: an outcome in the data, or a question the data kept failing. Say what worked or did not, for which segment or channel, and the evidence. It is saved as a draft until a person approves it. Be conservative: a wrong lesson does harm, so below 0.5 confidence do not propose at all. Companies, segments and channels only: no names, emails or phone numbers of people.",
        inputSchema: {
            type: "object",
            required: ["content"],
            properties: {
                content: { type: "string" },
                context: { type: "string", description: "where the evidence comes from" },
                kind: { type: "string", enum: ["rule", "playbook"], description: "rule: a fact or convention. playbook: steps or a channel order that worked. Default rule." },
                source: { type: "string", enum: ["outcome", "repeated_miss", "explicit"], description: "what the lesson rests on. Corrections come only from people." },
                confidence: { type: "number", description: "0.5 to 0.8 for agents; default 0.6" },
            },
            additionalProperties: false,
        },
    },
];
/* these read the exports, so they stop while an export looks partial */
const READS_EXPORTS = new Set(["query_slice", "propose_updates", "audit", "rank_accounts"]);
/* listed only when the project has memory configured */
const MEMORY_TOOLS = [
    {
        name: "recall_memory",
        description: "Search long-term memory: past outcomes per account (signals, touches by channel, meetings, revenue), lessons the team kept and questions the data could not answer. Use it before planning outreach to an account or a segment.",
        inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" }, max_tokens: { type: "number", default: 2048 } }, additionalProperties: false },
    },
    {
        name: "reflect_memory",
        description: "Reason over everything in memory to answer a question that needs judgement, e.g. 'Why do mid-size SaaS accounts book after LinkedIn but not after email?'. Slower than recall. Says when evidence is thin.",
        inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" } }, additionalProperties: false },
    },
];
/* listed only when the folder has a factory.json. No approve tool: that is a person's command. */
const FACTORY_TOOLS = [
    {
        name: "factory_next",
        description: "The content factory gives you one job: your role, the brief, the plan, the rules and, when a draft came back, `fix` with the exact reasons. Do only this job, then call factory_submit with its `job` id. Several agents can call it at once; nobody gets the same job twice. When you get `fix`, change what it names and leave the rest. A review job has `sentences`, `facts` and `answer` instead: you judge, you do not rewrite.",
        inputSchema: { type: "object", properties: { agent: { type: "string", description: "a name for yourself in the log, e.g. writer-2" } }, additionalProperties: false },
    },
    {
        name: "factory_submit",
        description: "Hand in the full text for a job. It is checked against the brand rules at once: it moves on, or comes back with what is wrong. Hand in only the text itself, no comments. For a review job hand in one line per sentence as its `answer` says; an incomplete review is refused. A finished piece waits for a person; you cannot approve it.",
        inputSchema: { type: "object", required: ["job", "text"], properties: { job: { type: "string" }, text: { type: "string" }, agent: { type: "string" } }, additionalProperties: false },
    },
    {
        name: "factory_status",
        description: "What is open, stuck, waiting for a person and approved, how many drafts pass on the first try, and which rules send drafts back most.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
];
/** the factory next to this config, if there is one. The config itself may not exist: content needs no exports. */
export function factoryAt(configPath) {
    const dir = dirname(configPath);
    if (!existsSync(join(dir, FACTORY_FILE)))
        return undefined;
    const state = existsSync(configPath) ? JSON.parse(readFileSync(configPath, "utf8")).stateDir : undefined;
    return new Factory(dir, state ? join(dir, state) : undefined);
}
function factoryCall(name, a, configPath) {
    const f = factoryAt(configPath);
    if (!f)
        throw new Error(`No ${FACTORY_FILE} here. Offer the user \`${invocation().cli} factory init\`.`);
    const by = `agent (${String(a.agent ?? "mcp").slice(0, 40)})`;
    if (name === "factory_next")
        return f.next(by) ?? { job: null, says: "Nothing open.", waiting_for_a_person: f.units().filter((u) => u.status === "waiting" || u.status === "stuck").map((u) => u.id) };
    if (name === "factory_submit")
        return f.submit(String(a.job ?? ""), String(a.text ?? ""), by);
    return f.status();
}
export function handle(p, msg, actor = "mcp", mem = p ? memoryFor(p) : undefined, configPath = p ? join(p.dir, "allbound.config.json") : undefined) {
    const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
    const text = (v) => reply({ content: [{ type: "text", text: JSON.stringify(v, null, 2) }] });
    const fail = (e) => reply({ isError: true, content: [{ type: "text", text: e.message }] });
    switch (msg.method) {
        case "initialize":
            return reply({ protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "allbound-motion", version: VERSION } });
        case "ping":
            return reply({});
        case "tools/list":
            return reply({ tools: [...TOOLS, ...(mem ? MEMORY_TOOLS : []), ...(configPath && existsSync(join(dirname(configPath), FACTORY_FILE)) ? FACTORY_TOOLS : [])] });
        case "tools/call": {
            const name = msg.params?.name;
            const a = (msg.params?.arguments ?? {});
            try {
                if (configPath && FACTORY_TOOLS.some((t) => t.name === name))
                    return text(factoryCall(name, a, configPath));
                if (READS_EXPORTS.has(name) && p.drops.length)
                    return fail(new Error(`${dropMessage(p.drops)}\nA person has to decide: run \`allbound doctor\`.`));
                if (name === "describe_ontology")
                    return text(p.ontology);
                if (name === "query_slice") {
                    const s = p.ask(a, actor);
                    // a miss also becomes the agent's experience; best effort, never blocks the answer
                    if (!s.ok && mem) {
                        const t = p.trajectories().at(-1); // the line ask() just logged, so a later sync upserts it
                        if (t)
                            mem.retain(missItems([t])).catch(() => { });
                    }
                    return text(s);
                }
                if (mem && name === "recall_memory")
                    return mem.recall(String(a.query), { maxTokens: Number(a.max_tokens ?? 2048) }).then(text, fail);
                if (mem && name === "reflect_memory")
                    return mem.reflect(String(a.query)).then(text, fail);
                if (name === "list_lessons") {
                    const all = p.lessons.all();
                    const r = recall(all, {
                        topic: a.topic,
                        kind: a.kind,
                        minConfidence: a.min_confidence === undefined ? undefined : Number(a.min_confidence),
                        maxChars: a.max_chars === undefined ? undefined : Number(a.max_chars),
                    });
                    return text({ approved: r.lessons, drafts: all.filter((l) => l.status === "draft").length, held_back: r.held_back, ...(a.topic ? { matched: r.matched } : {}), precedence: PRECEDENCE });
                }
                if (name === "propose_lesson") {
                    if (a.source === "correction")
                        return fail(new Error("Corrections come from people: `allbound lessons add --correction` or `lessons reject <id> --fix`."));
                    const l = p.lessons.add(String(a.content ?? ""), {
                        by: `agent (${actor})`,
                        context: a.context,
                        kind: a.kind,
                        source: a.source,
                        confidence: a.confidence === undefined ? undefined : Number(a.confidence),
                    });
                    return text({ id: l.id, status: l.status, next: l.status === "draft" ? `Saved as a draft. A person approves it with \`allbound lessons approve ${l.id}\`.` : `This lesson is already ${l.status}.` });
                }
                if (name === "list_gaps")
                    return text(p.gaps(Number(a.min_count ?? 2)));
                if (name === "propose_updates")
                    return text(p.evolve({ commit: false }));
                if (name === "audit")
                    return text(audit(p.ontology, p.store, { now: a.now ?? undefined }));
                if (name === "rank_accounts")
                    return text(rankAccounts(p.ontology, p.store, { days: Number(a.days ?? 30), minSignals: Number(a.min_signals ?? 2), now: a.now ?? undefined }).slice(0, Number(a.limit ?? 20)));
                return { jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Unknown tool ${name}` } };
            }
            catch (e) {
                return reply({ isError: true, content: [{ type: "text", text: e.message }] });
            }
        }
        default:
            if (msg.id === undefined)
                return undefined; // notification
            return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
    }
}
function memoryFor(p) {
    const c = memoryConfig(p.config);
    return c ? new Memory(c) : undefined;
}
/** Without a project the handshake and the tool list still work; every tool
    call answers with the one thing that is missing. */
export function handleWithoutProject(msg, configPath) {
    if (msg.method === "tools/call" && !FACTORY_TOOLS.some((t) => t.name === msg.params?.name))
        return { jsonrpc: "2.0", id: msg.id, result: { isError: true, content: [{ type: "text", text: `Allbound is not set up here yet: no config at ${configPath}. Offer to set it up: \`${invocation().cli} init\` in the project folder creates the config, the export templates and an exports folder. Then the team adds its CRM accounts export and calls this tool again.` }] } };
    return handle(undefined, msg, "mcp", undefined, configPath);
}
/** takes an open project, or the path of a config that may not exist yet */
export function serve(target) {
    let p;
    let mem;
    const open = () => {
        if (p || (typeof target === "string" && !existsSync(target)))
            return;
        p = typeof target === "string" ? new Project(target) : target;
        mem = memoryFor(p);
        if (!p.drops.length)
            p.keepCounts();
    };
    const rl = createInterface({ input: process.stdin });
    rl.on("line", (line) => {
        if (!line.trim())
            return;
        let msg;
        try {
            msg = JSON.parse(line);
        }
        catch {
            process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
            return;
        }
        let out;
        try {
            open();
            out = p ? handle(p, msg, "mcp", mem, typeof target === "string" ? target : undefined) : handleWithoutProject(msg, String(target));
        }
        catch (e) {
            // a config that does not parse or names a missing file: say so, stay up
            const text = `Allbound could not open ${String(target)}: ${e.message}. Run \`${invocation().cli} doctor\`.`;
            out = msg.method === "tools/call" ? { jsonrpc: "2.0", id: msg.id, result: { isError: true, content: [{ type: "text", text }] } } : handleWithoutProject(msg, String(target));
        }
        void Promise.resolve(out).then((out) => {
            if (out !== undefined)
                process.stdout.write(JSON.stringify(out) + "\n");
        });
    });
}

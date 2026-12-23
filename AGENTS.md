# Working on Allbound Motion (for agents)

This file is for agents changing this repository: Claude Code, Codex, Cursor
and the rest. The guide for agents *using* Allbound in a team's project is
`starter/AGENTS.md`.

## Commands

```bash
npm install
npm test        # builds with tsc, then node --test test/*.test.mjs
npm run demo    # the whole loop on examples/b2b-saas
```

Run `npm test` before you say a change works. Node 20 or newer.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | TypeScript, compiled to `dist/` by `npm run build`. Never edit `dist/`. |
| `src/cli.ts` | every command; `HELP` at the top is the CLI's documentation |
| `src/mcp.ts` | the MCP server over stdio, no dependencies |
| `src/project.ts` | config plus the `.allbound/` state folder |
| `src/evolve.ts` | gaps, proposals, evaluation by replay |
| `src/lessons.ts` | lessons: agent drafts, approved by people |
| `src/care.ts` | the weekly second look at approved lessons: it lists, people decide |
| `src/guard.ts` | stops reads of an export that shrank sharply |
| `src/review.ts` | reads a reviewer's answer strictly: every sentence, only real facts, numbers in the fact that is named |
| `src/factory.ts` | the content factory: orders, stations, claims, approvals, all read from an append-only log |
| `src/checks.ts` | the rules a draft has to pass. No imports: the website runs this file in the browser |
| `skills/` | the four agent skills; copied into the starter |
| `starter/` | the starter template `init --starter` lays out; `npm run sync-starter` copies the skills into it |
| `plugin/` | the Claude plugin. By hand: `README.md`, `.mcp.json`, `.claude-plugin/`. The rest is built by `npm run build-plugin`; never edit it. |
| `directory/` | the Claude directory plugin: text only, no program, uses the hosted server. Written by hand, with its own version: raise it only when its text changes, each change is reviewed again. |
| `src/hosted.ts` | the hosted server's tools. No files, no logs, no storage, no people. `www.aiporate.com/api/allbound` serves it. |
| `test/` | `node:test`, one file per area; `helpers.mjs` copies the example project to a temp folder |

## Promises every change keeps

1. **Agents propose, people commit.** No MCP tool writes the ontology, approves a lesson or a piece of content, or accepts a shrunken export. Those stay CLI commands a person runs.
2. **Nothing is accepted without replay.** An ontology change must answer more of the logged queries, and a constraint must hold on today's data.
3. **No contact people leave the machine.** Memory gets accounts, segments and channels: no names, titles, emails or phone numbers. The audience export is hashed.
4. **Zero runtime dependencies.** A new one needs a reason in the pull request.
5. **Say what is missing, never guess.** An answer the data cannot give names the exact entity, field or relation.

## How to change things

- One change per pull request, with a test that fails without it.
- A new command or MCP tool: update `HELP` in `src/cli.ts`, `docs/mcp.md` for tools, and `CHANGELOG.md` under Unreleased.
- `src/` or `skills/` changed: run `npm run build-plugin` and commit `plugin/`.
- Skill or starter text changed: run `node scripts/sync-starter.mjs` and commit both copies.
- Comments say why, not what. Keep files small; this project stays small on purpose.
- Never use real customer data in tests, examples or issues. `examples/b2b-saas` is fictional.

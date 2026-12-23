# Changelog

## 0.11.0 · 2026-12-23

Lessons get a second look. An approved lesson used to be believed forever.

- `allbound lessons check` lists what a person should decide on, seven at most: lessons the exports no longer show, two that clash, two that say nearly the same, and lessons nobody has looked at for 90 days. It changes nothing.
- `allbound lessons keep <id>`: still right, ask again in 90 days. Keeping both of a pair settles it, for `lessons` and `doctor` too.
- `allbound lessons reject <id> --same-as <id>`: retire one because the other says the same. An agent that proposes it again is pointed to the one that stays, not told "rejected".
- `doctor`, the weekly skill and the starter's Monday run include the check.
- Fixed: a dropped lesson stayed in long-term memory (Hindsight). `allbound memory sync` now deletes it there, with every fact drawn from it.
- Fixed: when the same correction had been given twice, dropping one left the copy in use.
- Fixed: a person adding a lesson that was once rejected was told it was kept, but it stayed rejected.
- Fixed: outcomes of two segments read alike, so `list_lessons` served only one of them.
- Fixed: `lessons promote` counted "Fintech" and "fintech" as two segments.

## 0.10.0 · 2026-12-23

A reviewer for the content factory. It does not write; it asks "says who?" of every sentence.

- New station type, `"review": true`, and a `review` station at the end of the default line. The agent gets the numbered sentences and the facts, not the brief: a brief is not proof. For each sentence it answers `no claim`, `fact <id>` or `open: <reason>`.
- The engine checks the review itself. A skipped sentence, a fact that does not exist, or a number that is not in the fact named for it: the review is refused and the job stays open.
- One open claim sends the piece back to the last station that writes, with the sentence and the reason, then it is reviewed again. After `max_tries` reviews a person looks.
- `factory show <id>` lists what a piece claims and the source of each claim.
- `factory recheck` also finds sentences without a number whose fact was changed or removed. With `--reopen` those are reviewed first and only edited if they are really wrong.
- `factory approve <id> --anyway`: a person can answer for claims the reviewer found no proof for. It never overrules the plain rules.
- For library users: `brief` and `rules` in `Job` are optional now, a review job has neither.
- An existing `factory.json` stays as it is. To add the reviewer, copy the `review` station from a new `factory init` to the end of `stations`.

## 0.9.0 · 2026-12-23

The content factory: one brief in, one checked piece per channel out. It needs no exports.

- `allbound factory init` writes `factory.json`: the brand (voice, facts with their source, words never used, allowed links), the channels and the stations. The default line is plan, write, edit.
- It is an orchestrator. `factory next` gives an agent one job with only what that job needs, and claims it for 30 minutes, so several agents can work at once. What is closest to done goes first. It never calls a model and never publishes.
- Drafts are checked by plain rules, the same every time: numbers that are in no fact, never words, links, length, long sentences, email addresses. A draft that fails goes back with the exact reason, three times at most, then a person looks.
- `factory approve` is a person's command and writes the piece to `content/`. `factory back <id> --fix "why"` sends it back; `--learn` keeps the reason as a lesson for every later piece.
- `factory recheck [--reopen]`: after a price or a rule changed, it lists every finished piece that is wrong now and sends it back to be corrected.
- `factory status` counts how many drafts are right on the first try and what sends them back most.
- Three MCP tools, listed only when the folder has a `factory.json`: `factory_next`, `factory_submit`, `factory_status`. None approves.
- New skill `allbound-factory`.

## 0.8.0 · 2026-12-22

- The plugin in `directory/` now covers the whole loop in five skills: `allbound-setup`, `allbound-icp` (who fits, from won and lost deals), `allbound-week` (the plan for this week on one page, replaces `allbound-accounts` there), `allbound-channels` and `allbound-lessons` (lessons a person approves, in a text file the team owns).
- The hosted server has a fifth tool, `compare_segments`: win rate per company trait against all other deals. It says when there are too few deals to rely on it.

## 0.7.0 · 2026-12-22

- New `directory/`: a Claude plugin without any program in it, for the Claude directory. Its three skills use a hosted server at `https://www.aiporate.com/api/allbound` with four read-only tools: `check_exports`, `rank_accounts`, `compare_channels` and `show_example`.
- `src/hosted.ts` is that server's code. It calculates in memory, stores and logs nothing, and refuses values that hold an email address.
- The local version in `plugin/` is unchanged and still sends nothing to Aiporate.
- Fixed: the description of the `allbound-weekly` skill was cut off by a colon, so Claude could miss when to use it.

## 0.6.1 · 2026-12-22

- The Claude plugin has its own folder, `plugin/`, and carries the compiled engine: installing it downloads and launches nothing. `npm run build-plugin` rebuilds it from `src/` and `skills/`.
- `allbound mcp` starts in a folder that is not set up yet. The tools say what is missing and how to set it up, and work as soon as the config is there. Before, the server crashed at start. A config that does not parse is named instead of ending the server.
- `allbound mcp` also looks for the config in `CLAUDE_PROJECT_DIR`.
- `SECURITY.md` names the two cases in which the program goes online.

## 0.6.0 · 2026-12-21

Lessons learn the way [PlugMem](https://arxiv.org/abs/2603.03296) (Yang et al., ICML 2026) recommends: write rarely, say where it came from, serve little.

- Every lesson has a `kind` (`rule` or `playbook`), a `source` (`correction`, `outcome`, `repeated_miss`, `explicit`) and a `confidence` from 0.5 to 1. Agents cannot propose below 0.5, cannot rate their own lesson above 0.8, and cannot record corrections. Lines from 0.5 read with defaults.
- `allbound lessons promote [--min 5] [--write]`: the promotion gate. Proposes a playbook only when, in one segment, a channel booked meetings next to one that booked none, each with enough accounts touched. Dry run by default; `--write` saves drafts. An outcome seen once is never proposed again.
- `allbound lessons reject <id> --fix "..."` retires a draft or a stale rule and keeps the correction. `allbound lessons add --q "..." --correction` records a correction of agent work.
- `list_lessons` takes `topic`, `kind`, `min_confidence` and `max_chars` (2,000 by default, about 500 tokens): lessons that fit the work come first, near-duplicates once, and `held_back` counts what did not fit. Every answer states the precedence: a team's own written rules win over lessons. `allbound lessons recall --topic "..."` shows what an agent gets.
- Repeated corrections: `allbound lessons` and `doctor` count corrections a person had to give although an approved lesson already said the same. It should fall to zero. `doctor` also warns when two approved lessons may contradict.
- Memory sync tags lessons with kind and source and sends their confidence.

## 0.5.0 · 2026-12-19

- Lessons in two layers: agents propose drafts over MCP (`propose_lesson`), a person approves or rejects them (`allbound lessons approve|reject <id>`, or `allbound lessons add --q "..."`), and agents rely only on approved ones (`list_lessons`). Kept in `.allbound/lessons.jsonl`, so approvals are reviewed in git. Only approved lessons go to memory, on `memory sync`. Replaces `retain_learning` and `memory note`, which wrote straight to memory.
- Export guard: when an export lost more than 10 rows and more than 75% of them since the last run, the commands and MCP tools that read exports stop and name the file; `doctor` fails on it. `--accept-drop` takes the new size as real. Row counts per source live in `.allbound/sources.json`.
- Built for teams: lessons are an append-only log, and `init` adds `.allbound/*.jsonl merge=union` to `.gitattributes`, so trajectories, history and lessons from parallel branches merge without conflicts. `.allbound/sources.json` is git-ignored (it follows each machine's exports). `init` now appends only the git rules a project is missing.
- `AGENTS.md` for agents working on this repository: commands, layout, the promises every change keeps.
- Optional memory through [Hindsight](https://github.com/hindsightai/hindsight), over its HTTP API, no new dependency. `allbound memory sync` sends one outcome fact per worked account (signals, touches by channel, meetings, revenue; never contact people) and every unanswered agent question. `memory recall`, `memory reflect`, `memory note`, and `memory learnings --out LEARNINGS.md` for a weekly file of lessons to review in git. With memory on, MCP adds `recall_memory`, `reflect_memory` and `retain_learning`, and agent misses are retained live. See `docs/memory.md`.

## 0.4.0

- `allbound tracking [--site example.com]`: reads the home page and reports tag manager (first-party or not), GA4, ad platform tags, consent banner, Google Consent Mode v2, CRM tracking and visitor identification, each finding with its fix. On the exports: one channel spelled several ways, spend no meeting can be credited to, meetings without a source, `utm_medium` values GA4 cannot place. `doctor` sums the export findings up in one line.
- `allbound init --starter [dir]`: lays out the whole starter (npm scripts, `AGENTS.md`, project MCP config, the three skills, README, Codespace, weekly workflow), pinned to this version. `--site` saves the website in the config.
- Every version is served from `https://www.aiporate.com/allbound/allbound-motion-<version>.tgz`: no npm or GitHub needed. Printed commands use the local install inside a project and the versioned URL everywhere else, never a bare `npx allbound` (the name is not on npm).
- The package ships its TypeScript sources.

## 0.3.0

- `allbound init`: lays out a project (config, export templates with the expected header rows, exports folder with a guide, git rules that keep raw exports local). Never overwrites.
- `allbound doctor`: checks Node, config, every export (present, rows, which starter fields were found), the sources nothing feeds yet, runs the audit in memory and prints the fix for each point and the MCP command. Writes nothing; exit code 1 until ready.
- Claude Code plugin: `.claude-plugin/` with the MCP server and three skills (`allbound-setup`, `allbound-weekly`, `allbound-accounts`).
- Codespaces: `.devcontainer/` runs the demo on start.
- README: three ways to start, what you need per file, a doctor transcript.

## 0.2.0 · 2026-12-08

- `allbound audit`: ten GTM decisions (budget by channel, accounts this week, outbound, inbound routing, ads targeting, revenue by industry and channel, SEO and GEO, the weekly pulse, cost trend), each answered or blocked with the exact field, relation or entity it needs. Coverage per process, a score, and what to add next, ranked by decisions unblocked.
- The story in the data: cost per meeting by channel, spend change against the previous 90 days, hot accounts without a meeting, revenue by industry. Computed only from what the ontology can answer.
- `allbound report --out report.html`: the audit as one self-contained HTML file with charts. No scripts, no external requests.
- New MCP tool `audit` (read-only). Six tools in all.

## 0.1.0 · 2026-12-08

First public release.

- Evolving GTM ontology: grounded starter (v0), versioned history, plain JSON you can review in a pull request.
- The loop: `ask` logs every query, `gaps` finds recurring misses, `evolve` proposes one small change per gap and replays every logged query before accepting it.
- Demand-driven constraints: fields people query get guarded (non-negative money, pinned vocabularies), fields nobody queries get no rules.
- The motion: one ranked account list with the next step for outbound, inbound and ads; SHA-256 hashed audience export for matched audiences.
- MCP server over stdio with five read-only tools. Agents propose, people commit.
- CSV and JSONL sources, zero runtime dependencies, Node 20+.

<p align="center">
  <a href="https://www.aiporate.com"><img src=".github/assets/allbound.gif" width="100%" alt="You ask which accounts to work this week. Allbound Motion reads your exports, returns five accounts with a reason each, and gives outbound, inbound and ads the next step. Agents propose, you decide. Example data."></a>
</p>

<h1 align="center">Allbound Motion</h1>

<p align="center">
  <b>Which accounts should we work this week, and why?</b><br>
  One list for outbound, inbound and ads, from the exports you already have.<br>
  An open-source GTM engine for Claude Code, Codex and Cursor.
</p>

<p align="center">
  <a href="https://github.com/aiporator/allbound-motion/actions/workflows/ci.yml"><img src="https://github.com/aiporator/allbound-motion/actions/workflows/ci.yml/badge.svg" alt="Tests"></a>
  <img src="https://img.shields.io/badge/license-Apache--2.0-1f3fcc" alt="License Apache-2.0">
  <img src="https://img.shields.io/badge/node-20%2B-2fbf71" alt="Node 20 or newer">
  <img src="https://img.shields.io/badge/dependencies-0-9fe3cc" alt="Zero runtime dependencies">
</p>

<p align="center">
  <a href="#start-in-one-minute">Start</a> ·
  <a href="#what-you-can-ask">What you can ask</a> ·
  <a href="#how-it-learns">How it learns</a> ·
  <a href="#your-data-stays-yours">Your data</a> ·
  <a href="docs/concepts.md">Docs</a> ·
  <a href="https://www.aiporate.com/demo">Live demo</a>
</p>

---

## Start in one minute

**In Claude Code**, install the plugin:

```
/plugin install allbound-motion --marketplace aiporator/allbound-motion
```

Then say: *"Set up Allbound in this folder."* Claude does the rest and asks you for the first export.

**In Codex, Cursor or any other coding agent**, paste one line:

```
Set up Allbound for us: https://www.aiporate.com/setup.md
```

You need Node 20 or newer. No API key, no account with us.

<details>
<summary><b>Other ways: starter folder, any folder, just looking</b></summary>

**A starter folder**, your own repository with scripts, agent guide and skills:

```bash
npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz init --starter --site your-domain.com my-allbound
cd my-allbound && npm install && npm run doctor
```

**Any folder**, on exports you already have:

```bash
npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz init
npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz doctor
```

**Just looking?** This runs everything on fictional data:

```bash
git clone https://github.com/aiporator/allbound-motion
cd allbound-motion && npm install && npm run demo
```

</details>

## What you can ask

| You ask | You get |
| --- | --- |
| *Which accounts should we work this week?* | A ranked list. Each account with its signals and the next step for outbound, inbound and ads. |
| *Which channel gets next month's budget?* | Cost, meetings and revenue per channel. Or the exact field that is missing to answer. |
| *What can our data decide today?* | A score and ten marketing decisions: ready, partial or blocked. |
| *Is our tracking complete?* | What your home page loads, what is missing, and how to fix it. |
| *Run the weekly review.* | What could not be answered, what the system wants to learn, and your yes or no. |

<details>
<summary><b>What the list looks like (example data)</b></summary>

The ontology exists to run one motion. `allbound accounts` ranks accounts by stacked buying signals (kinds, count, recency) and gives each channel its next step:

```
15.3  Lindgrün Retail   3 signals of 3 kinds (competitor_review, intent_topic, webinar_signup) in 30 days
      outbound: Already in a sequence. Next step uses the newest signal as the reason to write.
      inbound:  Route visits from this account to mira the same day.
      ads:      In the audience. Keep it warm.
```

- **Outbound** writes to the people at those accounts, with the newest signal as the reason.
- **Inbound** routes a visit from those accounts to the owner the same day.
- **Ads** warm the same accounts: `allbound audience --out audience.csv` exports contacts as normalised SHA-256 emails, the format LinkedIn and Meta matched audiences accept.

Nothing here sends a message or spends money. It hands each channel its list and the reason behind every entry.

</details>

<details>
<summary><b>What the audit looks like (example data)</b></summary>

`allbound audit` checks ten decisions a marketing lead makes, from "which channel gets next month's budget?" to "which pages and AI answers bring buyers in?", against the ontology. Each one is **ready**, **partial** or **blocked**, and blocked names the exact field, relation or entity it needs. On the example data:

```
score 56/100 · v0                      score 73/100 · v3 (after one evolve)
  Outbound     100%  2/2 ready           Ads          100%  2/2 ready
  Ads           63%  1/2 ready           Leadership   100%  2/2 ready
  SEO and GEO    0%  0/1 ready           SEO and GEO    0%  0/1 ready

  partial  Which channel gets next month's budget?   needs Cost.channel
  blocked  Which channel created the revenue?        needs Revenue → Meeting
  blocked  Which pages and AI answers bring buyers?  needs Page, Citation

  · Spend is up 30% against the previous 90 days; linkedin_ads accounts for most of the change (+74%).
  · 5 accounts show stacked buying signals in the last 30 days; 3 of them have no meeting yet.
```

`allbound report --out report.html` writes the same as one self-contained page: coverage per process, the story with charts, the decision map, the dashboard each decision deserves (buildable today or blocked) and what to add next. No scripts, no external requests; it opens offline and prints.

</details>

## How it learns

Your agents ask. What they cannot answer gets logged. When the same gap keeps coming back, Allbound proposes one small change, tests it against every question asked so far, and waits for your yes.

```mermaid
flowchart LR
  A[Agents ask] --> B[Gaps are logged]
  B --> C[One small change<br/>is proposed]
  C --> D{Does it answer more?<br/>Is the data still valid?}
  D -->|yes| E[You approve]
  D -->|no| F[Rejected]
  E --> A
```

1. **Agents propose, people commit.** No tool changes the data model, approves a lesson, sends a message or spends money.
2. **Nothing ships untested.** Every change is replayed against all logged questions first.
3. **It never guesses.** If the data cannot answer, it names the exact field that is missing.

<details>
<summary><b>The loop on example data, step by step</b></summary>

```mermaid
flowchart LR
  D[Your data<br/>CSV · JSONL · exports] --> O[(Ontology vN)]
  O -->|1. Use<br/>query_slice| A[Agents and people]
  A -->|every query logged| T[Trajectories]
  T -->|2. Observe<br/>recurring gaps| G[Gaps]
  G -->|3. Update<br/>one small change| C[Candidate vN+1]
  C -->|4. Evaluate<br/>replay all queries| E{Answers more?<br/>Data still valid?}
  E -->|yes| O2[(Ontology vN+1)]
  E -->|no| X[Rejected, kept lean]
```

What `npm run demo` shows, on fictional example data:

```
v0 · Initial grounded structure.
  Cost     id, date, amount

1. Use · agents ask
  missing   "Why did cost rise in Q2 by channel?"  -> Cost.channel
  missing   "Cost per channel last month"          -> Cost.channel
  answered  "Meetings by industry"

2. Observe · recurring gaps
  2x Cost.channel

3 + 4. Update and evaluate
  v1  Accepted: answers 2 more of 3 logged queries, +1 to the ontology.
  v2  Accepted: current data satisfies it ...      (Cost.amount >= 0)
  v3  Accepted: current data satisfies it ...      (Cost.channel in a fixed vocabulary)

New state · v3
  "Why did cost rise in Q2 by channel?" touched only: Cost.amount, Cost.channel, Cost.date
  linkedin_ads 26470 · events 15179 · google_ads 9143 · linkedin_dm 3569 · email 2678
```

Three promises the code keeps (and the tests check):

1. **Agents propose, people commit.** The MCP tools are read-only. `evolve --commit` runs from the CLI, and every version lands in `.allbound/` as JSON you can review in a pull request.
2. **Nothing ships unevaluated.** Every candidate is replayed against every logged query. It must answer more, or, for a constraint, hold on today's data without breaking anything.
3. **Lean by default.** A change no query needs is rejected. Constraints only guard fields people actually use.

</details>

<details>
<summary><b>Lessons and optional memory</b></summary>

Point Allbound at a [Hindsight](https://github.com/hindsightai/hindsight) server and agents learn from outcomes: `allbound memory sync` sends what happened per account (signals, touches by channel, meetings, revenue), agents get `recall_memory` and `reflect_memory` through MCP, and `allbound memory learnings --out LEARNINGS.md` writes the week's lessons to a file you review in git. Off by default, no extra dependency. [docs/memory.md](docs/memory.md)

Lessons have two layers, with or without memory. Agents propose drafts (`propose_lesson`); a person approves them (`allbound lessons approve <id>`); agents rely only on approved ones (`list_lessons`). Each lesson is a rule or a playbook, with its source and a confidence. `allbound lessons promote` proposes drafts only from clear outcomes in your exports, `lessons reject <id> --fix "..."` keeps a person's correction, and agents get a small block that fits the work at hand. `allbound lessons` counts corrections a person had to give twice: that number should fall to zero. `allbound lessons check` is the short weekly list of lessons that went stale: the exports no longer show it, two clash, or nobody has looked for 90 days. A person keeps or drops each one. [docs/concepts.md](docs/concepts.md#lessons)

</details>

## Your data stays yours

The version you install from here runs on your machine and sends nothing to Aiporate. No telemetry. It goes online in two cases only, both your choice: checking the home page you name, and a memory server you set up yourself. Raw exports are kept out of Git by default. [What it runs, reads and writes](plugin/README.md#what-it-runs-reads-writes-and-sends) · [Security](SECURITY.md)

No program on your computer? The [online version](directory/README.md) calculates on our server and stores nothing.

## Guides

Plain-language walkthroughs, written while building this:

- [From CSV exports to this week's account list](https://www.aiporate.com/articles/claude-code-for-gtm-from-exports-to-an-account-list): the first hour with Claude Code, with real output
- [Five names a week, with a reason each](https://www.aiporate.com/articles/account-prioritization-five-names-a-week-with-a-reason): the ranking formula and where it breaks
- [Fact-check AI copy before a customer does](https://www.aiporate.com/articles/fact-check-ai-marketing-content-before-it-goes-out): the reviewer that asks "says who?"
- [Give agent memory a second look](https://www.aiporate.com/articles/ai-agent-memory-goes-stale-give-it-a-second-look): ten minutes a week
- [What to check before you install a GTM skill](https://www.aiporate.com/articles/open-source-gtm-skills-for-claude-code-what-to-check): seven questions, for ours too
- [The B2B playbook for 2027](https://www.aiporate.com/articles/b2b-playbook-2027-own-your-memory): own the memory, rent the agents

## Go deeper

<details>
<summary><b>Which exports it reads</b></summary>

No API keys, no connectors, no account with us. Exports as CSV (or JSONL) from tools you already have; column names do not need to match. `allbound init` writes a template with the header row for each file.

| File | Holds | Usually from | Unlocks |
| --- | --- | --- | --- |
| `accounts.csv` | id, name, domain, industry, employees, owner | CRM companies (HubSpot, Pipedrive, Salesforce) | the account list, revenue by industry, routing |
| `contacts.csv` | id, account_id, name, title, email | CRM contacts | matched audiences for ads |
| `signals.csv` | id, account_id, type, date | website visitor identification, intent data, job changes | which accounts to work this week, routing, the weekly pulse |
| `touches.csv` | id, account_id, channel, date | sequencer or CRM activities, ad impressions | is outbound working, are ads reaching the targets |
| `meetings.csv` | id, account_id, date, source | CRM meetings or deals created | budget by channel, revenue by channel, the weekly pulse |
| `costs.csv` | id, date, amount, channel | ad spend reports, invoices | budget by channel, cost trend, the weekly pulse |
| `revenue.csv` | id, account_id, date, amount, meeting_id | closed-won deals | revenue by industry and by channel |

Start with accounts; every file you add unlocks more. `allbound doctor` says exactly which:

```
$ npm run doctor
  ✓ Node 22.23.5
  ✓ Config with 7 sources
  ✓ exports/accounts.csv: 14 rows · Account
      found id, name, domain, industry, employees, owner
  ! exports/meetings.csv has only a header row
      Meeting feeds 4 of 10 decisions.
      fix: Paste your export into it. Usually from: CRM meetings or deals created, with the channel that booked them.
  ...
  sources ready  7/7
  audit score    56/100 · 5 decisions ready, 2 partial, 3 blocked
  add next       Cost.channel (unlocks 2) · Signal.routed_at (unlocks 1) · Revenue → Meeting (unlocks 1)

  Connect your agent:
    claude mcp add allbound -- node /path/to/node_modules/allbound-motion/dist/cli.js mcp --config /path/to/allbound.config.json
```

</details>

<details>
<summary><b>Commands and config</b></summary>

```bash
npm install https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz
```

`allbound.config.json` names your sources and the entity each one feeds:

```json
{
  "sources": [
    { "name": "crm_accounts",  "path": "exports/hubspot-companies.csv", "entity": "Account" },
    { "name": "crm_contacts",  "path": "exports/hubspot-contacts.csv",  "entity": "Contact" },
    { "name": "web_signals",   "path": "exports/visits.jsonl",          "entity": "Signal" },
    { "name": "sequencer",     "path": "exports/touches.csv",           "entity": "Touch" },
    { "name": "finance_costs", "path": "exports/spend.csv",             "entity": "Cost" }
  ]
}
```

Column names don't need to match. `company_id`, `amount_eur`, `utm_source`, `headcount` and the other usual spellings are mapped to the starter fields. Anything else waits until someone asks for it.

```bash
npx allbound describe                                   # what v0 looks like
npx allbound ask --measure Cost.amount --by channel \
  --from 2026-04-01 --to 2026-07-01 --q "Q2 cost by channel"
npx allbound gaps                                       # what keeps being missed
npx allbound evolve                                     # dry run: proposals with evaluations
npx allbound evolve --commit                            # accept, version, log
npx allbound history
npx allbound accounts --days 30 --min 2
npx allbound audience --out audience.csv
npx allbound audit                                      # what your data can decide
npx allbound report --out report.html                   # the same, as a page with charts
```

Commit `.allbound/` to git. Your ontology's history is then your repository's history.

</details>

<details>
<summary><b>Connect Claude Desktop, Cursor or your own agent (MCP)</b></summary>

```bash
claude mcp add allbound -- npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz mcp --config /path/to/allbound.config.json
```

In a starter folder Claude Code finds the server by itself (`.mcp.json`) and the four skills in `.claude/skills/` (`allbound-setup`, `allbound-weekly`, `allbound-accounts`, `allbound-factory`).

Claude Desktop or Cursor (`mcpServers` in the client's config):

```json
{
  "mcpServers": {
    "allbound": { "command": "npx", "args": ["-y", "https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz", "mcp", "--config", "/path/to/allbound.config.json"] }
  }
}
```

Use the versioned URL, not a bare `npx allbound`: that name is not on npm, so a bare call would fetch whatever someone else publishes under it.

| Tool | What it does |
| --- | --- |
| `describe_ontology` | The current version: entities, fields, relations, constraints. |
| `query_slice` | Aggregate over the ontology. Says exactly what is missing when it can't answer, and logs the miss. |
| `list_gaps` | What agents keep asking for, most frequent first. |
| `propose_updates` | Dry run of the next evolution, each change with its evaluation. Writes nothing. |
| `audit` | Which decisions the data can answer, the story, the dashboards, what to add next. |
| `rank_accounts` | The Allbound list with the next step per channel. |
| `list_lessons` | The lessons your team approved, the ones that fit the work first. |
| `propose_lesson` | Saves a draft. A person approves it. |
| `factory_next`, `factory_submit`, `factory_status` | The content factory, when the folder has a `factory.json`: one job, one draft handed in and checked, what is open. |

Then ask in plain words: *"Why did cost rise in Q2 by channel?"* The agent calls `query_slice`. If the ontology can't answer yet, the miss is logged, and the next `evolve` closes it. More: [docs/mcp.md](docs/mcp.md).

</details>

<details>
<summary><b>Content factory: one brief, every channel, checked</b></summary>

Works without any export. Your brand is one file, agents work station by station, and every draft is checked before a person sees it.

```bash
npx allbound factory init                                  # factory.json: voice, facts, never words, channels
npx allbound factory add --q "Day cream" --brief brief.md  # one brief, one piece per channel
```

Then tell your agent *"run the content factory"*. The `allbound-factory` skill does the rest:

```mermaid
flowchart LR
  B[Brief] --> P[Plan] --> W[Write<br/>one agent per channel] --> C{Follows<br/>the rules?}
  C -->|no, with the reason| W
  C -->|yes| E[Edit] --> R{Every claim<br/>has a source?}
  R -->|no, with the sentence| E
  R -->|yes| Y[A person says yes] --> F[content/]
```

- **It names what is wrong.** `"€19" is not in the facts.` `"miracle" is on the never list.` Plain rules, no model, the same answer every time.
- **It asks for proof.** A reviewer that did not write the text names a source for every claim, sentence by sentence: *"Dermatologists love it." is not proven.* It cannot wave a draft through: the engine refuses a review that skips a sentence, names a fact that does not exist, or names one that has a different number.
- **It stops.** After three tries a person looks.
- **Change it once.** New price in `factory.json`, then `npx allbound factory recheck --reopen`: every finished piece with the old price goes back to be corrected. That also finds sentences without a number whose fact is gone.
- **It learns.** `factory back <id> --fix "why" --learn` gives your reason to every later piece.

The engine does not call a model and does not publish. Whether a fact really says the same as a sentence is the judgement of your agent, so the last word is a person's: `factory show <id>` lists what a piece claims and where that comes from.

</details>

<details>
<summary><b>Tracking check</b></summary>

Channel decisions stand on tracking. `allbound tracking --site your-domain.com` reads the HTML your home page sends and lists what is there and what is missing: Google Tag Manager (and whether it is served first-party), GA4, ad platform tags (LinkedIn, Meta, Google Ads, Microsoft, TikTok), the consent banner and Google Consent Mode v2, CRM tracking and website visitor identification. With an `allbound.config.json` it also checks your exports: one channel spelled several ways (`LinkedIn Ads` and `linkedin_ads` split cost per meeting in two), spend no meeting can be credited to, meetings without a source, and `utm_medium` values GA4's default channel grouping cannot place. `doctor` sums the export findings up in one line.

It only reads. Tags a tag manager injects later do not show in a plain fetch, and the output says so where it matters. For a full GA4 and GTM plan built with your agent, the open-source skill [analytics-tracking-automation](https://github.com/jtrackingai/analytics-tracking-automation) goes further.

</details>

<details>
<summary><b>Use it as a library</b></summary>

```js
import { Project, rankAccounts } from "allbound-motion";

const p = new Project("allbound.config.json");
const slice = p.ask({ measure: "Revenue.amount", by: ["Account.industry"] }, "agent:weekly-report");
const steps = p.evolve({ commit: false });      // review, then commit: true
const list = rankAccounts(p.ontology, p.store, { days: 30, minSignals: 2 });
```

Concepts and file formats: [docs/concepts.md](docs/concepts.md).

</details>

<details>
<summary><b>What it is not</b></summary>

- Not a CRM, a sequencer or an ad tool. It reads exports and feeds the tools you already use.
- Not a model. It works without one; agents bring the language, the ontology brings the ground truth.
- Not magic mapping. When no column carries what is asked for, `evolve` says "needs data" and names the gap.

</details>

Full docs: [concepts](docs/concepts.md) · [MCP server](docs/mcp.md) · [memory](docs/memory.md) · [changelog](CHANGELOG.md)

## Want it built into your stack?

The engine is free and stays free. [Aiporate](https://www.aiporate.com/integration) connects it to your CRM and ad accounts, sets it up with your team, and hands it over. You own the result. [Book a live demo](https://www.aiporate.com/demo).

## Contribute

New export formats and column spellings help most: [open an issue](https://github.com/aiporator/allbound-motion/issues/new/choose) or read [CONTRIBUTING.md](CONTRIBUTING.md). If Allbound helps your team, a star helps others find it.

Apache-2.0. Built by [Aiporate](https://www.aiporate.com) in Barcelona.

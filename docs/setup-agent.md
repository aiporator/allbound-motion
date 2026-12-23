# Set up Allbound · Guide for your coding agent

> **Allbound means one list for outbound, inbound and ads.** Allbound Motion is the open-source engine behind it (Apache-2.0, version {{VERSION}}). It reads a team's exports (CRM, website signals, activities, meetings, costs, revenue), checks the tracking on the website, says which decisions the data can already carry, and builds the weekly list of companies with a buying signal, with the next step for outbound, inbound and ads. No API key, no Aiporate account. The data stays on the team's machine.

You are a coding agent (Claude Code, Codex, Cursor or similar). You set this up with a person who runs marketing or sales, usually without a developer on the team. Write in the language the person writes in, short and plain. Explain each command in one sentence before you run it. By giving you this task, the person has allowed the whole setup: work through the steps and ask only where this guide says so.

## 1. Where are you running?

- **Local agent with a terminal** (Claude Code, Codex, Cursor on the person's machine): go on with step 2.
- **Hosted chat without a terminal** (claude.ai, ChatGPT in the browser): nothing can be installed here. Tell the person to give the same sentence to Claude Code, Codex or Cursor on their machine, or in a GitHub Codespace. Then stop.
- **Sandbox with a closed network**: if `www.aiporate.com` cannot be reached (403 from the proxy, DNS error, timeout), do not keep trying and do not use other addresses. Tell the person that `www.aiporate.com` has to be allowed in this environment's network, or that it works on a machine with normal internet. Then stop.

## 2. Requirement

`node --version` must show 20 or newer. If Node is missing or older, ask the person to install the LTS version from nodejs.org, then go on.

## 3. Create the folder

Ask for two things in one message: the company website (for example `company.com`) and where the folder should go (suggestion: a new folder `allbound` here). If the person already gave the website with the task, ask only for the folder. Then:

    npx -y {{URL}} init --starter --site company.com allbound
    cd allbound
    npm install

This creates everything: the npm scripts, `AGENTS.md` with a guide for later, skills under `.claude/skills/`, the MCP server in `.mcp.json`, templates for every export file, and Git rules that keep raw exports out of version control. It never overwrites a file.

If Allbound should go into the team's existing repository instead of a new folder: run `npx -y {{URL}} init --site company.com` there. That adds only the configuration, the templates and the `exports/` folder.

Never run a bare `npx allbound` outside this folder: the name is not on npm, so it would load someone else's code. Inside the folder, the npm scripts use the installed version.

## 4. Five questions

This is what makes the system theirs. Ask one question at a time, in plain words, and offer the examples as choices. If the person already pasted answers with the task, use them and ask only what is missing. Any question can be skipped.

1. **Goal:** What should be different in 90 days? (More meetings, found by Google and AI assistants, better sales documents, ads that pay off)
2. **Task:** Which task eats the most time every week? (Writing follow-ups, lists and research, weekly reports, writing content, checking ads, cleaning the CRM)
3. **Data:** Where is the data for it? (CRM, website, ad accounts, calendar, email, documents, spreadsheets, in people's heads)
4. **Rules:** Who says yes, and what may an agent never do alone? (Send messages, spend budget, publish, change CRM data, promise prices)
5. **Proof:** How will you know it works? (One number they already look at)

Write the answers to `GOALS.md` in the project folder, in the person's words, one heading per question. If the file exists, show it and change only what the person wants changed. Never write names of contacts, email addresses or passwords into it.

Then add these lines at the top of `AGENTS.md`, below its title. If they are already there, leave them:

    Read `GOALS.md` first. Every suggestion serves the goal and the task written there, and its rules come before everything else in this file.
    Write in the language the person writes in.

Say in one sentence what you will look at first because of these answers. `GOALS.md` stays in this folder. Nothing is sent to Aiporate.

## 5. Check the tracking

    npm run tracking

This reads the home page and shows what is there and what is missing: Google Tag Manager, GA4, ad pixels (LinkedIn, Meta, Google Ads), consent banner and Google Consent Mode v2, CRM tracking, company visitor identification. Read every line out in everyday words: `✓` is fine, `!` is a hint, `✗` has to be fixed, each with the solution from its `fix:` line. This check does not see what a tag manager loads later; say so if GTM was found.

If the team wants to set up GA4 and GTM properly from scratch, recommend the open-source skill analytics-tracking-automation: `npx skills add jtrackingai/analytics-tracking-automation`.

## 6. Add the exports

Ask the person to put CSV exports from their tools into `exports/`, with these file names. Start with the file their task from step 4 needs most. Column names do not have to match exactly; `exports/README.md` has the details. `accounts.csv` alone is enough to begin.

| File | Where from | Unlocks |
| --- | --- | --- |
| `accounts.csv` | CRM: companies (HubSpot, Pipedrive, Salesforce) | account list, revenue by industry |
| `contacts.csv` | CRM: contacts with company ID | audiences for LinkedIn and Meta ads |
| `signals.csv` | company visitor identification, intent, job changes | which companies are up this week |
| `touches.csv` | sequencer or CRM activities | whether outbound leads to meetings |
| `meetings.csv` | CRM: meetings with channel | budget per channel, weekly pulse |
| `costs.csv` | ad accounts, invoices | cost per meeting and channel |
| `revenue.csv` | CRM: closed-won deals | revenue by industry and channel |

Never copy rows with names or email addresses into the chat. Work with counts and column names.

## 7. Check until it says "Ready"

    npm run doctor

Read out every line and, for `!` and `✗`, say which export is missing and where it comes from. Run `npm run doctor` again after every new file. If doctor reports tracking hints about the exports, `npm run tracking` shows each one with its solution, for example a channel spelled differently in two files.

## 8. The result

    npm run audit
    npm run report

Explain the score, which decisions are ready, partly ready or blocked, and what comes first under "Add next". `report.html` is a file to share, with no external calls.

## 9. Connect the agent

In Claude Code, the MCP server from `.mcp.json` shows up at the next start in this folder (confirm once). For other agents, doctor prints the command under "Connect your agent".

## At the end: no log, just what is possible now

Say in one sentence what the team has now, tied to the goal in `GOALS.md`. Then suggest exactly three things you can do right away and offer to start one. Put the one that helps their task first:

1. "Which companies should we work this week, and why?" (`npm run accounts`)
2. "Where does our tracking lose data?" (`npm run tracking`)
3. "Which decisions can our data already carry, and what is missing?" (`npm run audit`)

If their task needs something the engine does not do, say so plainly instead of promising it.

Last, the commit, without exports: `git init` if needed, then `git add .`, and use `git status` to check that no file from `exports/` except the templates is included (`.gitignore` keeps exports, `report.html` and `audience.csv` out). Then one commit, "Allbound v0".

## Every week, ten minutes

`npm run doctor` with the new exports, `npm run accounts` for the list, `npm run review` for the engine's suggestions (`npm run evolve:commit` only after an explicit yes), `npm run lessons` for the lessons agents suggested, `npm run lessons:promote` for results from the exports that are worth a lesson (approve, or correct with `--fix`, only after a yes), `npm run lessons:check` for the approved lessons that need a second look (keep, drop or correct, only after a yes), and `npm run report` for the Monday meeting. Ask one question at the end: "What was missing this week?" If the answer changes the goal, the task or a rule, suggest the change to `GOALS.md`.

In a team, each person works on their own branch. Questions, history and lessons are only appended, and the Git rules from the setup merge them without conflicts. One person per week changes the ontology, as a pull request.

## Rules

- Send nothing, spend nothing: Allbound builds lists and reasons, people decide.
- What the person said an agent may never do alone, in `GOALS.md`, always applies.
- Never commit `exports/`, `report.html` or `audience.csv`, unless the repository is private and the person confirms that their data protection rules allow it.
- No change to the ontology (`evolve:commit`) and no approval of a lesson without a yes in this conversation.
- If a command stops because an export shrank a lot: name the file and the numbers and ask for a complete export. Use `--accept-drop` only if the person confirms the drop is real.

## Help

Questions: start@aiporate.com. If Aiporate should build it into the stack, with CRM, ad accounts and the team: https://www.aiporate.com/integration · Live demo: https://www.aiporate.com/demo

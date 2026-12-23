---
name: allbound-setup
description: "Set up Allbound Motion on a team's own exports and check what is still missing. Use when someone wants to start with Allbound Motion, asks which data or exports they need, or when `allbound doctor` reports problems."
---

# Allbound setup

## Running the commands

- In a project made from the starter (`allbound-motion` is in its package.json): `npx allbound <command>` or the npm scripts (`npm run doctor`, `npm run tracking`, ...) use the installed copy.
- Anywhere else: `npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz <command>`.
- Never run a bare `npx allbound` outside such a project: that name is not on npm, so it would fetch whatever someone else publishes under it.

## Requirements

- Node 20 or newer (a GitHub Codespace has it).
- A folder or, better, a private Git repository.
- Exports as CSV or JSONL from the tools the team already uses. No API keys. Only `tracking --site` goes online, to read the team's own home page.

## Steps

1. If there is no `allbound.config.json`: in an empty folder, `allbound init --starter --site <their-domain>` lays out the whole starter (npm scripts, AGENTS.md, this skill, MCP config, README); in an existing repository, `allbound init --site <their-domain>` adds only the config, `exports/templates/` with the header row each file expects, empty files in `exports/` and the git rules that keep raw exports out of version control. Then `npm install` if a package.json came with it.
2. Run `allbound doctor` and read every line to the user, in their language.
3. For each line marked `✗` or `!`: name the export, the tool it usually comes from and the exact file name to save it as. `exports/README.md` lists them. Column names do not have to match; usual spellings are understood.
4. Run `allbound doctor` again after every new file, until it says `Ready`.
5. Then run `allbound audit`: explain the score, the decisions that are ready, partial or blocked, and the first item under "Add next".
6. `allbound tracking` (with `--site <domain>` if the config has no site): read the website findings (analytics, tag manager, ad platforms, consent banner, visitor identification) and the channel hygiene of the exports. Explain each `!` and `✗` with its fix. For a full GA4 and GTM plan, point to the open-source skill [analytics-tracking-automation](https://github.com/jtrackingai/analytics-tracking-automation).
7. Offer `allbound report --out report.html` for a one-file report to share.
8. Show the command doctor prints under "Connect your agent" so the team can ask questions in plain words.

## Rules

- Never paste rows of personal data into the chat. Work with counts and column names.
- Never commit files in `exports/` unless the repository is private and the user says their data protection rules allow it.
- Do not run `allbound evolve --commit` during setup; that is the weekly review.

## Out of scope

- The weekly loop of gaps and evolutions: `allbound-weekly`.
- The ranked account list and matched audiences: `allbound-accounts`.

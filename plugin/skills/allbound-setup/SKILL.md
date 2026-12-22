---
name: allbound-setup
description: "Set up Allbound Motion on a team's own exports and check what is still missing. Use when someone wants to start with Allbound Motion, asks which data or exports they need, or when `allbound doctor` reports problems."
---

# Allbound setup

## Running the commands

`allbound <command>` below always means:

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/cli.js" <command>
```

Run it in the team's project folder. The plugin brings the engine with it: do not install or download anything, and never run `npx allbound`, a name on npm that is not ours.

## Requirements

- Node 20 or newer (a GitHub Codespace has it).
- A folder or, better, a private Git repository.
- Exports as CSV or JSONL from the tools the team already uses. No API keys. Only `tracking --site` goes online, to read the team's own home page.

## Steps

1. If there is no `allbound.config.json`: `allbound init --site <their-domain>` adds the config, `exports/templates/` with the header row each file expects, empty files in `exports/` and the git rules that keep raw exports out of version control. It leaves existing files as they are.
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

# Allbound Motion

**Which accounts should we work this week, and why?**

Allbound Motion reads the exports your team already has (CRM, website signals, activities, meetings, costs, revenue) and turns them into one list for outbound, inbound and ads. Every account comes with its reason and the next step per channel. When your data cannot answer a question, Claude says exactly what is missing instead of guessing.

Made for B2B teams who want Claude to work from their own numbers. No account with us and no API key.

## Get started

You need Node 20 or newer. In Claude Code:

```
/plugin install allbound-motion --marketplace aiporator/allbound-motion
```

Then ask Claude:

1. *"Set up Allbound in this folder."* It creates a config and a template for each export.
2. Save your CRM accounts as `exports/accounts.csv`. Every further file unlocks more.
3. *"Which accounts should we work this week?"*

Good questions after that: *"Which channel booked the most meetings per euro?"*, *"What is missing before we can decide next month's budget?"*, *"Run the weekly review."*

## What is inside

| Skill | Use it to |
| --- | --- |
| `allbound-setup` | connect your exports and see what is still missing |
| `allbound-accounts` | get the ranked accounts, and a hashed audience file for LinkedIn or Meta |
| `allbound-weekly` | review what could not be answered and approve what the system learned |
| `allbound-factory` | turn one brief into a checked piece per channel, by your brand rules |

A local MCP server, `allbound`, gives Claude eight tools: `describe_ontology`, `query_slice`, `list_gaps`, `propose_updates`, `audit`, `rank_accounts`, `list_lessons` and `propose_lesson`. Two more, `recall_memory` and `reflect_memory`, appear only if you turn memory on, and `factory_next`, `factory_submit` and `factory_status` only if the folder has a `factory.json`.

## Agents propose, people approve

- No tool sends a message, changes a campaign or spends money.
- No tool can change the data model or approve a lesson. Claude saves drafts; a person approves them with a command.
- If an export suddenly shrinks, the tools stop and ask a person first.

## What it runs, reads, writes and sends

- **Runs** the Node program in this folder (`dist/`, readable JavaScript built from the TypeScript in the repository). It has no dependencies, downloads nothing and opens no port.
- **Reads** `allbound.config.json` and the export files it names. Exports can contain names and email addresses. What Claude asks for is shown to Claude, like any file you open with it.
- **Writes** to `.allbound/` in your project: the data model, a log of the questions asked, and lessons. `init` also creates the config, `exports/` and git rules that keep raw exports out of version control. Reports and audience files are written only where you ask; emails in audience files are SHA-256 hashed.
- **Sends nothing to Aiporate.** No telemetry. The program goes online in two cases only, both of your choosing:
  - `allbound tracking --site your-domain.com` fetches that home page to check its analytics tags.
  - If you add a `memory` server to the config, or set `HINDSIGHT_URL`, account outcomes, lessons and unanswered questions go to that server. Contact people are never included.

Delete `.allbound/`, `exports/` and `allbound.config.json` to remove everything it kept.

## Help

Questions and bugs: [GitHub issues](https://github.com/aiporator/allbound-motion/issues). Security reports: start@aiporate.com.

Built by [Aiporate](https://www.aiporate.com). Apache-2.0.

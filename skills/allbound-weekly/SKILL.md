---
name: allbound-weekly
description: "Run the weekly Allbound review: what agents could not answer, the proposed ontology changes with their evaluations, and the audit after. Use when someone asks for the weekly review, what changed, what the ontology is missing, or to evolve it."
---

# Allbound weekly review

## Running the commands

- In a project made from the starter (`allbound-motion` is in its package.json): `npx allbound <command>` or the npm scripts (`npm run doctor`, `npm run tracking`, ...) use the installed copy.
- Anywhere else: `npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz <command>`.
- Never run a bare `npx allbound` outside such a project: that name is not on npm, so it would fetch whatever someone else publishes under it.

## Requirements

- A project that passes `allbound doctor`.

## Steps

1. `allbound gaps`: list what keeps being asked and cannot be answered, most frequent first.
2. `allbound evolve`: a dry run. Explain each proposal and its evaluation (how many logged questions it answers, whether today's data satisfies a constraint). Mark proposals that only say "needs data" with the export that would close them.
3. Ask the user which proposals to accept. Only with an explicit yes run `allbound evolve --commit`.
4. Commit `.allbound/` with a message naming the new version, ideally as a pull request so a second person reviews it.
5. `allbound audit`: compare the score and the ready decisions with last week.
6. `allbound lessons promote`: a dry run of the outcomes in the exports clear enough for a lesson. On a yes, `allbound lessons promote --write` saves them as drafts.
7. `allbound lessons`: read out the drafts, each with its kind, source, confidence and evidence. Approve, reject, or correct each one only on a yes (`allbound lessons approve <id>`, `reject <id>`, or `reject <id> --fix "the right lesson"`), then commit `.allbound/lessons.jsonl`. Report the repeated corrections: when a person had to give the same correction twice, agents did not call `list_lessons` before that work. The number should fall to zero.
8. `allbound lessons check`: at most seven approved lessons that need a second look, because the exports no longer show them, two clash, two say the same, or nobody has looked for 90 days. Read out each one with its reason and ask: keep, drop or correct? Only on a yes run the command it prints (`lessons keep <id>`, `reject <id>`, `reject <id> --fix "..."`, `reject <id> --same-as <id>`). Never decide for the person, not even for the obvious ones.
9. If `allbound memory status` shows memory is on: `allbound memory sync`, then `allbound memory learnings --out LEARNINGS.md`. The sync also takes lessons that were dropped out of memory. Summarise what changed against last week's file and commit it with the rest. Suggest which of its lessons to keep with `allbound lessons add`; do not add one without a yes.
10. If doctor reported tracking findings, `allbound tracking` and name the one fix that unblocks the most (usually one channel spelled two ways, or spend without a meeting source).

## Rules

- Agents propose, people commit. Never commit an evolution without a yes in this conversation.
- The same for lessons: never approve a draft, add a lesson, or keep or drop one, without a yes.
- If a command stops because an export shrank, say which file and by how much and ask for a full re-export. Use `--accept-drop` only when the person confirms the drop is real.
- Keep it lean: a change no logged question needs is rejected by design; do not work around that.

## Out of scope

- First-time setup and missing exports: `allbound-setup`.
- Which accounts to work this week: `allbound-accounts`.

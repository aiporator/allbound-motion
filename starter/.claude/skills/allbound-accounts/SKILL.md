---
name: allbound-accounts
description: "Produce the Allbound list of accounts with stacked buying signals and the next step per channel, and export matched audiences for ads. Use when someone asks which accounts to work this week, who is in market, or for a LinkedIn or Meta matched audience."
---

# Allbound accounts

## Running the commands

- In a project made from the starter (`allbound-motion` is in its package.json): `npx allbound <command>` or the npm scripts (`npm run doctor`, `npm run tracking`, ...) use the installed copy.
- Anywhere else: `npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz <command>`.
- Never run a bare `npx allbound` outside such a project: that name is not on npm, so it would fetch whatever someone else publishes under it.

## Requirements

- A project that passes `allbound doctor`, with accounts, signals and touches.

## Steps

1. `allbound accounts --days 30 --min 2`: the ranked list. For each account give the score, the signals behind it and the next step for outbound, inbound and ads.
2. Point out accounts with stacked signals and no meeting yet; those are the first to work.
3. Call `list_lessons` with `topic` set to the work at hand (e.g. "outbound email fintech", "linkedin ads manufacturing") and apply the approved lessons that fit each account's segment and channel; say which one you applied. Rules the team wrote in its own files win over lessons. When your work shows something new with clear evidence, `propose_lesson` with `kind` (rule or playbook), `source` and a `confidence` from 0.5; below that, propose nothing. It stays a draft until a person approves it, so never present it as a rule.
4. If the `recall_memory` tool is there (memory on), recall each top account and its segment before suggesting the next step: what was tried, what got a meeting with similar accounts. Name the evidence; if there is none, say so.
5. For ads, `allbound audience --out audience.csv` writes the contacts of the ranked accounts as normalised SHA-256 emails, the format LinkedIn and Meta matched audiences accept.

## Rules

- Nothing here sends a message or spends money. Hand each channel its list and the reason; people decide.
- Do not print email addresses; the audience file is hashed for a reason.
- If a command stops because an export shrank, do not pass `--accept-drop` yourself: name the file and ask for a full re-export.

## Out of scope

- Setting up the exports: `allbound-setup`.
- Changing the ontology: `allbound-weekly`.

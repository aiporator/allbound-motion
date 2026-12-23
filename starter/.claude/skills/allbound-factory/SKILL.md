---
name: allbound-factory
description: "Run the content factory: one brief becomes one checked piece per channel (ad, email, post, product page), agents work station by station, drafts that break a brand rule or claim something without a source go back with the reason, a person approves. Use when someone wants content for several channels, wants brand rules enforced, or changed a price and needs every text corrected."
---

# Allbound content factory

You are the orchestrator. The engine decides who works on what and checks every draft; you start the agents and bring the finished pieces to a person.

## Running the commands

- In a project made from the starter (`allbound-motion` is in its package.json): `npx allbound <command>` uses the installed copy.
- Anywhere else: `npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz <command>`.
- Never run a bare `npx allbound` outside such a project: that name is not on npm, so it would fetch whatever someone else publishes under it.

## Requirements

- `factory.json` in the folder. If it is missing: `allbound factory init`, then fill it in with the user. No exports needed.

## First time: the brand file

Ask for what is missing in `factory.json`, one question at a time:

1. `brand.voice`: how the brand sounds, in two sentences.
2. `brand.facts`: prices, sizes, delivery times, results. Each with its source. Never invent one; a number that is in no fact is sent back.
3. `brand.never`: words the brand does not use. `cheap*` also catches "cheaper".
4. `channels`: which ones, what format, how long.

Leave the stations as they are until something is missing.

## Steps

1. Write the brief to a file with the user: what it is about, for whom, what the reader should do. `allbound factory add --q "title" --brief brief.md`. If it warns about a number, ask for the source and add it to `brand.facts`.
2. `factory_next` (MCP), or `allbound factory next`, gives one job with its role, rules and context. Do it, then `factory_submit`, or `allbound factory submit <job> --file draft.md`.
3. After the plan, all channels are open at once. If you can start subagents, start one per open job, four at most, and tell each: call `factory_next`, do that one job, submit it, take the next, stop when there is none. A subagent that wrote or edited a piece does not review it: give `review` jobs to a fresh one.
4. A `review` job is judging, not writing. Answer for every sentence as its `answer` says: `no claim`, `fact <id>` or `open: <reason>`. Name a fact only when it says the same as the sentence. "Contains oat extract" does not prove "soothes your skin". The engine refuses a review that skips a sentence.
5. A draft that comes back has `fix`. Change what it names and leave the rest. Never work around a rule, for example by writing a number as a word. An open claim is cut, softened to what the facts say, or proven: ask the person for the source and add it to `brand.facts`, never invent one.
6. When nothing is open, show the person every waiting piece in full (`allbound factory show <id>`) and every stuck one with its reasons. Show the sources `show` lists too. Ask for a yes or no per piece.
7. Yes: `allbound factory approve <id>` writes it to `content/`. No: `allbound factory back <id> --fix "their reason"`. If the reason holds for every piece, ask whether to add `--learn`. A piece stuck on an open claim: if the person now has a source, add it to `brand.facts` and `allbound factory back <id> --fix "source added" --station review`. If they want it out without one, read them the open claims first, then `approve <id> --anyway`.
8. End with `allbound factory status`: how many were right on the first try, and what sends drafts back most. If one rule keeps coming up, suggest a clearer fact, format or voice.

## When a price or a rule changes

1. Change it in `factory.json` with its new source.
2. `allbound factory recheck` lists the finished pieces that are wrong now. It finds wrong numbers, words, links and lengths, and claims whose fact was changed or removed.
3. On a yes, `allbound factory recheck --reopen` sends them back, to the reviewer when only a fact changed and otherwise to the editor, then continue at step 2 above. The old files stay until the new version is approved. Remind the person that what is already online has to be replaced by them.

## Rules

- Agents write, people approve. Never run `approve` (with or without `--anyway`), `drop` or `recheck --reopen` without a yes in this conversation.
- Nothing is published from here. Say so if someone expects it.
- Do not change `factory.json` to make a draft pass.

## Out of scope

- Which accounts to work this week: `allbound-accounts`.
- Writing to a named person: the factory makes content for a channel.

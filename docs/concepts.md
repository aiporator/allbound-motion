# Concepts

## Ontology

Plain JSON, one file per version.

| Part | Meaning | Example |
| --- | --- | --- |
| `entities` | Things with a key and typed fields | `Account { id, name, industry, owner }` |
| `relations` | `from.via` holds the key of a `to` row | `Meeting.account_id -> Account` |
| `mappings` | Which source column feeds which field | `Cost.amount <- finance_costs.amount_eur` |
| `constraints` | Rules the data must keep | `Cost.channel oneOf [email, events, ...]` |

`version` counts up by one per accepted change. `parent` points at the version it came from. `note` says what changed in one line.

## The starter (v0)

Seven entities every B2B motion shares: Account, Contact, Signal, Touch, Meeting, Cost, Revenue. `init` keeps only the starter fields your sources can actually fill. That is v0: grounded, small, honest about what is there.

## Queries

```json
{ "question": "Why did cost rise in Q2 by channel?",
  "measure": "Cost.amount", "op": "sum",
  "by": ["channel"],
  "where": [{ "field": "date", "gte": "2026-04-01" }, { "field": "date", "lt": "2026-07-01" }] }
```

- `measure` is `Entity.field`, or `Entity.*` with `op: "count"`.
- `by` is a field on the measured entity (`channel`) or one relation away (`Account.industry`).
- `where` filters the measured entity with `eq`, `gte`, `lt`.

The answer is a **slice**: the rows plus `touched`, the exact entities, fields and relations it used. If it can't answer, `missing` lists what is absent: an entity, a field, or a relation.

## Lessons

Two layers. An agent's lesson (`propose_lesson` over MCP) is a **draft**. A person approves or rejects it with `allbound lessons approve|reject <id>`, or adds one directly with `allbound lessons add --q "..."`. Agents read only **approved** lessons (`list_lessons`), and only approved lessons go to [memory](memory.md). All of it lives in `.allbound/lessons.jsonl`, one line per proposal or decision, so each approval is a diff in git. Proposing a rejected lesson again returns `rejected`.

Since 0.6 a memory that writes too eagerly is treated as the main risk: a stale "always do X" does more harm than no lesson. The design follows [PlugMem](https://arxiv.org/abs/2603.03296) (Yang et al., ICML 2026), adapted to GTM:

- **Kind.** A `rule` is a fact or convention to follow ("pricing replies name no number"). A `playbook` is a sequence or channel order that worked ("in fintech, a LinkedIn message before the email").
- **Source.** Where the lesson comes from: `correction` (a person corrected agent work), `outcome` (the exports show it), `repeated_miss` (a question the data kept failing), `explicit` (someone stated it). Only people record corrections.
- **Confidence.** 0.5 to 1. Below 0.5 an agent does not propose at all. An agent's own estimate is capped at 0.8; a person's lessons start at 0.9. Lines written before 0.6 read as `rule`, `explicit`, 0.9 from a person and 0.6 from an agent.
- **The promotion gate.** `allbound lessons promote` looks for the GTM version of a failure that turned into a success: in one segment, a channel that booked meetings (at least 2, and 20% of accounts touched) next to a channel that booked none, each with `--min` (default 5) accounts touched. Anything thinner proposes nothing. `--write` saves the candidates as drafts; an outcome that was drafted, approved or rejected once is never proposed again.
- **Corrections.** `allbound lessons reject <id> --fix "..."` retires a draft or a stale rule and keeps what is right instead, approved, with `source: correction`. `allbound lessons add --q "..." --correction` records a correction of agent work that was never a lesson, such as an email a person rewrote.
- **Recall in a budget.** `list_lessons` takes the work at hand as `topic` and serves matching lessons first, then the most certain, near-duplicates once, within `max_chars` (2,000 by default, about 500 tokens). `held_back` says how many approved lessons did not fit. `allbound lessons recall --topic "..."` shows a person exactly what an agent gets.
- **Precedence.** Rules a team wrote in its own files (`AGENTS.md`, brand guides, claims) win over lessons; between lessons, higher confidence wins. `list_lessons` says so in every answer.
- **The number that shows learning.** A *repeated correction* is one a person had to give although an approved lesson already said the same. `allbound lessons` and `doctor` count them; the count should fall to zero. When it does not, agents are not calling `list_lessons` before that kind of work. `doctor` also warns when two approved lessons may contradict each other.

- **A second look.** A lesson is approved once and then believed forever, unless someone looks again. `allbound lessons check` is the short weekly list, seven at most, most urgent first:
  1. *The exports no longer show it.* A lesson `lessons promote` took from the exports is counted again. It comes up when its channel stopped booking, or when the other one books at least half as often. One stray meeting is not enough. As long as the exports still show it, it never comes up for its age.
  2. *Two may contradict.*
  3. *Two say nearly the same.* `reject <id> --same-as <id>` retires one because the other stays. An agent that proposes it again is pointed to the one that stays.
  4. *Nobody has looked at it for 90 days* (`--days`).

  `allbound lessons keep <id>` says it is still right and starts the 90 days again; keeping both of a pair settles the pair. Nothing changes until a person decides, and no MCP tool does it. Lessons people wrote themselves cannot be checked against the exports, only by their age and against each other.

Similarity is plain word overlap, no model and no dependency: enough to catch the same rule given twice in close wording, not a paraphrase.

## The export guard

`.allbound/sources.json` keeps the row count per source from the last run that passed. It is git-ignored, because it follows the exports on that machine. When an export lost more than 10 rows and more than 75% of them since then, the commands and MCP tools that read exports stop and name the file. A drop that sharp is usually a filter or page limit left on, and read as it is it would rank the wrong accounts, shrink an ad audience and teach the ontology from a fraction of the data. Re-export the full file, or run the command once with `--accept-drop` if the drop is real. `doctor` reports it as a failing check. Growth never stops anything.

## Working as a team

One repository, many people and their agents. `init` sets two git rules so parallel work merges cleanly:

- `.allbound/*.jsonl merge=union` in `.gitattributes`. The trajectories, the history log and the lessons are append-only, so a merge keeps every line from both branches. Ten people asking questions and approving lessons on their own branches never hit a conflict there. For lessons, the newest decision per id wins.
- `.allbound/sources.json` in `.gitignore`: each machine's guard follows its own exports.

The ontology itself (`ontology.json`, `history/`) changes only through `evolve --commit`. Let one person own that step per week, as a pull request, like a database migration.

Exports stay on each machine and out of git, because they hold personal data. For a whole team on the same live data, with the CRM and ad accounts connected instead of exported, see [Integration as a service](../README.md#integration-as-a-service).

## Trajectories

Every `ask` (CLI, library or MCP) appends one line to `.allbound/trajectories.jsonl`: when, which version, who (`actor`), the query, and what was missing. This log is both the evolution signal and the test suite for every future change.

## Evolution

1. **Observe.** `gaps` re-checks every logged query against the current version and counts what is still missing. Two misses make a pattern (`--min` to change).
2. **Update.** For each gap, one change grounded in a real column:
   - `add_field`: the entity lacks the field, a source has a matching column.
   - `map_field`: the field exists, nothing feeds it yet.
   - `add_relation`: a join is missing, a source carries the key.
   - `needs_data`: nothing can fill it. Reported, not guessed.
3. **Evaluate.** The candidate is replayed against every logged query. A field or relation is accepted only if it answers more. A constraint is accepted only if today's data already satisfies it and nothing stops resolving.
4. **Commit.** `evolve --commit` writes the new version, the history file and a log line with the change and its evaluation.

Constraints follow use: money and counts that people query get `min: 0`; small vocabularies people group by (`channel`, `type`, `source`, `stage`) get pinned with `oneOf`, so a new value shows up as a decision to make instead of a silent typo.

## State folder

```
.allbound/
  ontology.json          current version
  history/v0000.json     every accepted version
  history.jsonl          change, reason, evaluation per version
  trajectories.jsonl     every query
```

Commit it. Review ontology changes like code.

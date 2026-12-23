# Memory (optional)

The ontology says what your data can answer. Memory keeps what happened and what it taught, so agents get better with every week of outcomes instead of starting from zero each run.

Allbound speaks to [Hindsight](https://github.com/hindsightai/hindsight) (MIT) over its HTTP API. No extra dependency; nothing is sent anywhere unless you configure it.

## Turn it on

1. Run a Hindsight server, on your own machine or infrastructure (it needs an LLM key for fact extraction; Claude, OpenAI, local models and others work):

   ```bash
   docker run -d --name hindsight -p 8888:8888 -p 9999:9999 \
     -e HINDSIGHT_API_LLM_PROVIDER=anthropic -e HINDSIGHT_API_LLM_API_KEY=$ANTHROPIC_API_KEY \
     -v hindsight-data:/home/hindsight/.pg0 images.hindsight.ai/hindsight:latest
   ```

2. Add to `allbound.config.json`:

   ```json
   "memory": { "url": "http://localhost:8888", "bank": "allbound" }
   ```

   `HINDSIGHT_URL`, `HINDSIGHT_BANK` and `HINDSIGHT_API_KEY` override it. Use one bank per company you run Allbound for; banks never see each other.

3. `allbound memory status`

Without an LLM key (`HINDSIGHT_API_LLM_PROVIDER=none`) Hindsight still stores and searches: `sync`, `recall` and the MCP tool `recall_memory` work. `reflect` and `learnings` need a model.

## What goes in

| Item | From | When |
| --- | --- | --- |
| One outcome fact per account that was worked: industry, size, signals, touches by channel with dates, meetings, closed revenue | your exports | `allbound memory sync` (re-running updates each account in place) |
| Every question an agent asked that the data could not answer | `.allbound/trajectories.jsonl` | live through MCP, and on sync |
| Approved lessons | you (`allbound lessons add --q "..."`), or an agent's draft (`propose_lesson`) once a person ran `allbound lessons approve <id>` | `allbound memory sync` |

Account and channel facts only. Contact names, titles and emails are never sent. For extra safety turn on Hindsight's Memory Defense on the bank, which redacts secrets and personal data before storage.

## What comes out

- MCP tools for agents, listed only when memory is on: `recall_memory`, `reflect_memory`. Lessons go through `propose_lesson`, which is always there and only drafts.
- `allbound memory recall --q "..."` and `allbound memory reflect --q "..."`.
- `allbound memory learnings --out LEARNINGS.md`: four standing questions (which touch orders lead to meetings and for whom, which signals come first, where touches went nowhere, what agents keep missing), answered from your own outcomes. Commit the file: the diff week over week shows what the system learned. A lesson worth keeping goes into your playbooks, where a person decided it.

## The weekly loop

```bash
allbound memory sync
allbound memory learnings --out LEARNINGS.md
git add LEARNINGS.md && git commit -m "Learnings, week of ..."
```

The same safety model as the ontology: agents read and draft lessons, people decide what becomes a rule. A draft never reaches memory, and a lesson a person drops leaves it: `allbound memory sync` deletes its document and every fact Hindsight drew from it. The lesson itself stays in `.allbound/lessons.jsonl`, marked rejected.

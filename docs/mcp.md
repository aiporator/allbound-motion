# MCP server

> This page covers the local server. The hosted one, for the plugin in `directory/`, is described in [its README](../directory/README.md).

`allbound mcp` speaks the Model Context Protocol over stdio, newline-delimited JSON-RPC 2.0, protocol version `2025-06-18`. No network port, no dependencies.

## Connect

Claude Code:

```bash
claude mcp add allbound -- npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz mcp --config /abs/path/allbound.config.json
```

Claude Desktop, Cursor and other clients:

```json
{
  "mcpServers": {
    "allbound": { "command": "npx", "args": ["-y", "https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz", "mcp", "--config", "/abs/path/allbound.config.json"] }
  }
}
```

## Tools

| Tool | Arguments | Writes? |
| --- | --- | --- |
| `describe_ontology` | none | no |
| `query_slice` | `measure`, `op?`, `by?`, `where?`, `question?` | appends one trajectory line |
| `list_gaps` | `min_count?` | no |
| `propose_updates` | none | no (dry run) |
| `audit` | `now?` | no |
| `rank_accounts` | `days?`, `min_signals?`, `now?`, `limit?` | no |
| `list_lessons` | `topic?`, `kind?`, `min_confidence?`, `max_chars?` | no. Approved lessons only, the ones matching `topic` first, within a size budget; drafts are counted |
| `propose_lesson` | `content`, `context?`, `kind?`, `source?`, `confidence?` | adds one draft to `.allbound/lessons.jsonl`. Below 0.5 confidence it refuses; corrections come only from people |
| `factory_next` | `agent?` | claims one content job for 30 minutes in `.allbound/factory.jsonl` |
| `factory_submit` | `job`, `text`, `agent?` | adds one draft with its check result, or one review, to the same log |
| `factory_status` | | nothing |
| `recall_memory` | `query`, `max_tokens?` | no (only with [memory](memory.md) on) |
| `reflect_memory` | `query` | no (only with memory on) |

`query_slice`, `propose_updates`, `audit` and `rank_accounts` return an error while an export looks partial (see [the export guard](concepts.md#the-export-guard)). A person decides with `allbound doctor`.

## The safety model

Agents can read, query and propose. They cannot commit. A person runs `allbound evolve --commit` and reviews the diff in `.allbound/`. That keeps the ontology a shared contract between sales, marketing and finance, not something an agent rewrites at 3 a.m.

Lessons work the same way. `propose_lesson` saves a draft; `list_lessons` serves only what a person approved with `allbound lessons approve <id>`. An agent cannot promote its own lesson into something other agents rely on, record a correction, or rate its own lesson above 0.8. Call `list_lessons` with `topic` set to the work at hand, right before it: that is when a lesson helps.

## A good first prompt

> Use the allbound tools. Describe the ontology, then tell me why cost rose in Q2 by channel. If you can't answer, say exactly what is missing.

Run it twice with different wording and `allbound gaps` will show the pattern; `allbound evolve` will propose the fix.

The three factory tools are listed only when the folder has a `factory.json`, and work without an `allbound.config.json`. There is no approve tool: `allbound factory approve <id>` is a person's command, and it is what writes a file.

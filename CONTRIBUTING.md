# Contributing

Thanks for helping. Allbound Motion stays small on purpose, so the bar for new
code is "a GTM team needed this and the tests show it works".

## Setup

```bash
npm install
npm test        # builds, then runs node:test
npm run demo    # the whole loop on the example data
```

Node 20 or newer. No runtime dependencies; please keep it that way. A new
source format, synonym or constraint rule is welcome. A new dependency needs
a reason in the pull request.

## Pull requests

- One change per pull request, with a test that fails without it.
- New column spellings go into `SYNONYMS` in `src/ontology.ts`, with the tool
  that produces them named in the PR description.
- Changes to the evolution rules (`src/evolve.ts`) must keep the two promises:
  agents cannot commit, and nothing is accepted without replaying the logged
  queries. The full list is in `AGENTS.md`.

## Working with an AI agent

Welcome. `AGENTS.md` tells your agent how this repository works. You open
the pull request, you have read every line of it, and you answer the
review questions yourself.

## Reporting bugs

Open an issue with the command you ran, what you expected and what happened.
Strip real customer data from anything you paste.

---
name: allbound-setup
description: "Show what a team can decide with the data it already has, and what to add first. Use when someone starts with Allbound Motion, asks how it works, or asks which data or exports they need."
---

# Start here

Allbound Motion helps a team react to its market. Four questions, one after the other:

1. Who fits us? (`allbound-icp`)
2. Who do we contact this week, and why? (`allbound-week`)
3. Which channel works? (`allbound-channels`)
4. What did we learn? (`allbound-lessons`)

## Steps

1. If the user has no files yet, call `show_example`. Explain the result in a few sentences and say that the companies are made up.
2. Ask which exports exist. Useful ones: accounts, signals (website visits, event guests, hires, funding), touches (emails, calls, ads), meetings, costs, revenue, and closed deals. CSV or a spreadsheet is fine.
3. Read only the header row of each file and call `check_exports` with the kind and the column names. Closed deals are not part of this check; use them for `allbound-icp`.
4. Tell the user, in their language and without jargon: what they can decide today, what they cannot, and the one export or column to add first.
5. Suggest the first question their data can answer, and go on with that skill if they agree.

## Rules

- Send column names only. No rows are needed for this check.
- The check looks at columns, not at whether the rows are complete. Say so.
- Do not guess what a column means when its name is unclear; ask.

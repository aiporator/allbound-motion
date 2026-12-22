---
name: allbound-setup
description: "Check which go-to-market decisions a team's exports can answer and what to add next. Use when someone starts with Allbound Motion, asks which data they need, or wants to know what their CRM, ads or meeting exports are good for."
---

# Allbound setup

## Steps

1. If the user has no files yet, call `show_example` and explain the result in two or three sentences. Say that the companies are made up.
2. Ask which exports exist. Useful ones: accounts, signals (website visits, hires, funding, intent), touches (emails, calls, ads), meetings, costs, revenue. CSV or a spreadsheet is fine.
3. Read only the header row of each file and call `check_exports` with the kind and the column names.
4. Tell the user, in their language, what they can decide today, what they cannot, and the one export or column to add first.
5. If accounts can be ranked, offer the list for this week. If costs and meetings are there, offer the channel comparison.

## Rules

- Send column names only. No rows are needed for this check.
- The check looks at columns, not at whether the rows are complete. Say so.
- Do not guess what a column means when its name is unclear; ask.

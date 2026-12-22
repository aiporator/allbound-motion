---
name: allbound-channels
description: "Compare marketing and sales channels by cost per meeting from a team's own costs and meetings. Use when someone asks which channel works, where the budget should go, or what a meeting costs."
---

# Which channel works

## Data rules

- Before the first call with real rows, tell the user what goes to the Allbound server at www.aiporate.com: channels, dates and amounts. Say that it is used for the calculation and not stored. Continue only after a yes.
- Never send names of people, email addresses or phone numbers.
- Read only the files the user names, and the notes in the `allbound` folder.

## Steps

1. Read `allbound/lessons.md` if it exists, for what the team already knows about its channels.
2. Find the costs (channel, date, amount) and the meetings (channel that created them, date).
3. Check that channels are spelled the same way in both files. If they are not, show the user the pairs you would merge and ask.
4. Check that all amounts use one currency. If not, ask before converting.
5. Call `compare_channels` with the last 90 days, or the period the user names.
6. Answer in this order: the channel with the cheapest meetings, every channel that spent money without a meeting, and one suggestion for the budget with its reason. Then show the full comparison.
7. If the result is worth keeping, offer to note it with `allbound-lessons`.

## Rules

- Mention when a channel has too few meetings to judge.
- Cost per meeting is not revenue. Say so before anyone cuts a channel.
- The user decides about budgets. Change nothing yourself.

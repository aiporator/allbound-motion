---
name: allbound-channels
description: "Compare marketing and sales channels by cost per meeting from a team's own costs and meetings. Use when someone asks which channel works, where the budget should go, or what a meeting costs."
---

# Allbound channels

## Data rules

- Before the first call with real rows, tell the user what goes to the Allbound server at www.aiporate.com: company names or ids, signal types, channels, dates and amounts. Say that it is used for the calculation and not stored. Continue only after a yes.
- Offer to replace company names with codes such as C001, and put the names back in your answer.
- Never send names of people, email addresses or phone numbers. For owners, use a role, a team or initials.
- Read only the files the user names.

## Steps

1. Find the costs (channel, date, amount) and the meetings (channel that created them, date).
2. Check that channels are spelled the same way in both files. If they are not, show the user the pairs you would merge and ask.
3. Check that all amounts use one currency. If not, ask before converting.
4. Call `compare_channels` with the last 90 days, or the period the user names.
5. Show the channels in the order returned. Name the cheapest one per meeting and every channel that spent money without a meeting.
6. Suggest one next step for the budget and give the reason. Mention when a channel has too few meetings to judge.

## Rules

- Cost per meeting is not revenue. Say so before anyone cuts a channel.
- The user decides about budgets. Change nothing yourself.

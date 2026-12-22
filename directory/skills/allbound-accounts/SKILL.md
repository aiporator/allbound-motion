---
name: allbound-accounts
description: "Rank the accounts to work this week from a team's own signals, with the reason and the next step for outbound, inbound and ads. Use when someone asks which accounts to work, who is in market, or whom to contact first."
---

# Allbound accounts

## Data rules

- Before the first call with real rows, tell the user what goes to the Allbound server at www.aiporate.com: company names or ids, signal types, channels, dates and amounts. Say that it is used for the calculation and not stored. Continue only after a yes.
- Offer to replace company names with codes such as C001, and put the names back in your answer.
- Never send names of people, email addresses or phone numbers. For owners, use a role, a team or initials.
- Read only the files the user names.

## Steps

1. Find the signals: one row per company, kind of signal and date. Add touches, meetings and owners if the user has them.
2. If the files link rows by an account id, look up the company name in the accounts file, or use the id.
3. Keep only what counts: signals and touches of the last 30 days, meetings of the last 60 days. Write dates as YYYY-MM-DD.
4. Call `rank_accounts`. Pass `today` only when the exports end earlier than today.
5. Show the accounts in the order returned: the reason, then the next step for outbound, inbound and ads. Put accounts without a meeting first in your summary; those are the ones to start with.
6. If the list is empty, say so and offer a longer period or a lower minimum.

## Rules

- Report scores and reasons as returned. Do not add signals that are not in the data.
- Nothing is sent to anyone. Offer drafts, and let the user decide.

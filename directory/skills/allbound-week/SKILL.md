---
name: allbound-week
description: "Make the plan for this week on one page: which companies to contact first and why, with the next step for outbound, inbound and ads. Use when someone asks what to do this week, which accounts to work, who is in market, or whom to contact after an event."
---

# The plan for this week

One page that says what to do. A manager can read it in two minutes without knowing the tool.

## Data rules

- Before the first call with real rows, tell the user what goes to the Allbound server at www.aiporate.com: company names or ids, signal types, channels and dates, and who owns an account if the user wants that shown. Say that it is used for the calculation and not stored. Continue only after a yes.
- Offer to replace company names with codes such as C001, and put the names back in your answer.
- For owners, use a role, a team or initials.
- Never send names of people, email addresses or phone numbers.
- Read only the files the user names, and the notes in the `allbound` folder.

## Steps

1. Read `allbound/icp.md` and `allbound/lessons.md` if they exist.
2. Find the signals: one row per company, kind of signal and date. Website visits, event guests, podcast guests, replies, hires and funding all count. Add touches, meetings and owners if the user has them.
3. If the files link rows by an account id, look up the company name in the accounts file, or use the id.
4. Leave out companies the profile says do not fit, and tell the user how many and why. If you cannot tell whether a company fits, keep it and say so.
5. Keep signals and touches of the last 30 days and meetings of the last 60 days. Write dates as YYYY-MM-DD.
6. Call `rank_accounts`. Pass `today` only when the exports end earlier than today.
7. Write the plan in the user's language with these four parts, and nothing else:
   - **Contact these first:** up to five companies without a meeting. For each: the reason in one sentence and the next step.
   - **Already talking:** companies with a meeting. Their owner leads.
   - **What we use from last time:** the approved lessons that shaped this plan. If there are none, leave this part out.
   - **What we cannot see yet:** the one missing piece of data that would help most.
8. Offer to save it as `allbound/week-YYYY-MM-DD.md`, or as a page or document to share.
9. Offer drafts for the first messages. At the end of the week, or when the user reports results, go on with `allbound-lessons`.

## Rules

- Report scores and reasons as returned. Do not add signals that are not in the data.
- If the list is empty, say so and offer a longer period or a lower minimum.
- Nothing is sent to anyone. The user decides.

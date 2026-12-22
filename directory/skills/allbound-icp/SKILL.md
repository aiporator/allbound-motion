---
name: allbound-icp
description: "Work out which kinds of company really become customers, from won and lost deals, and write it down as one profile for sales, marketing and ads. Use when someone asks who their ideal customer is, wants an ICP or target group, or wants to know whom not to sell to."
---

# Who fits us

The result is one short profile that every channel uses, so that sales, marketing and ads stop working with three different target groups.

## Data rules

- Before the first call with real rows, tell the user what goes to the Allbound server at www.aiporate.com: for each deal whether it was won, its amount if the user wants that, and traits of the company such as industry, size or first contact. No company names are needed. Say that it is used for the calculation and not stored. Continue only after a yes.
- Never send names of people, email addresses or phone numbers.
- Read only the files the user names, and the notes in the `allbound` folder.

## Steps

1. If `allbound/icp.md` exists, read it first. This is then an update, not a new start.
2. Ask for closed deals, won and lost, with traits of the company. Three to five traits are enough: industry, size, country, first contact, reason to buy.
3. Put the values into a few groups each, for example sizes 1-50, 51-200, 201-1000. Show the groups to the user before you use them.
4. Call `compare_segments`.
5. Write the profile in plain words, one page at most:
   - **Fits well:** only traits marked "clearly better", each with its numbers.
   - **Does not fit:** traits marked "clearly worse", each with its numbers.
   - **Not known yet:** where there are too few deals. Name what would settle it.
   - **When they buy:** the events that show a company needs this now. Take them from the user, and mark them as experience, not as data.
6. Ask the user to correct it. Save it as `allbound/icp.md` only after a yes, with the date and the number of deals behind it.

## Rules

- With fewer than 10 won or fewer than 10 lost deals, say that this is a first guess.
- Past deals show who bought so far. A new market can still be worth a test. Say so when the user wants to exclude a group.
- Do not use personal traits such as age, gender or origin.

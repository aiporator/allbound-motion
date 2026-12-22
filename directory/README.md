# Allbound Motion

**Which accounts should we work this week, and why?**

Give Claude the exports your team already has. Allbound Motion turns them into one list for outbound, inbound and ads: every account with its reason and the next step per channel. When your data cannot answer a question, Claude tells you exactly what is missing.

Made for B2B sales and marketing teams. Nothing to install on your computer, no account and no key.

## Try it

1. *"Show me an Allbound example."* It runs on made-up companies, so you see the result first.
2. *"Check which decisions our exports can answer."* Claude reads only the column names.
3. *"Which accounts should we work this week?"* Claude uses your signals, activities and meetings.
4. *"Which channel books meetings for the least money?"* Claude uses your costs and meetings.

## What is inside

| Skill | Use it to |
| --- | --- |
| allbound-setup | see which decisions your exports can answer and what to add next |
| allbound-accounts | get the ranked accounts with the reason and the next step |
| allbound-channels | compare channels by cost per meeting |

The skills use four tools on the Allbound server: check_exports, rank_accounts, compare_channels and show_example. All four only calculate. None sends a message, changes a campaign or spends money.

## Your data

- **What is sent:** column names for the check. For the list and the comparison: company names or ids, signal types, channels, dates and amounts, and who owns an account if you want that shown. Claude asks before it sends your first rows, and can replace company names with codes.
- **What is never needed:** names of people, email addresses and phone numbers. The server refuses values that hold an email address.
- **What happens to it:** the server at www.aiporate.com calculates the answer in memory and sends it back. It does not store or log your rows.

The [privacy policy](https://www.aiporate.com/privacy) covers the plugin. The [code of the server](https://github.com/aiporator/allbound-motion/blob/main/src/hosted.ts) is open.

## Prefer to keep everything on your computer?

The [full version](https://github.com/aiporator/allbound-motion) runs locally, sends nothing to Aiporate, and adds the weekly review, approved lessons and audience files.

## Help

If a tool says that rows are missing or a date is wrong, the message names the row to fix. One call takes up to 5,000 rows per list; send only the period you need. Questions and bugs: [GitHub issues](https://github.com/aiporator/allbound-motion/issues). Security reports: start@aiporate.com.

Built by [Aiporate](https://www.aiporate.com). Apache-2.0.

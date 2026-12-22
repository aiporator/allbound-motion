# Security

Allbound Motion reads files you point it at and writes only to its state
folder (`.allbound/` by default). The MCP server speaks over stdio only, opens
no network port, and its tools cannot change the ontology.

Your data stays where you run it, and nothing is ever sent to Aiporate. The
program goes online in two cases only: `allbound tracking --site <domain>`
fetches that home page, and if you configure a memory server (`memory.url` or
`HINDSIGHT_URL`), account outcomes, lessons and unanswered questions go to that
server, never contact people.

To report a vulnerability, email start@aiporate.com with "security" in the
subject. Please do not open a public issue for it. We reply within two working
days.

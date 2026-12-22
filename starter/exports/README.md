# exports

Hier liegen deine Exporte, eine Datei pro Quelle, als CSV (oder JSONL). Die
Dateinamen müssen so heißen wie in der Tabelle. Die Spaltennamen müssen nicht
exakt passen: `company_id`, `amount_eur`, `utm_source`, `headcount` und die
anderen üblichen Schreibweisen werden erkannt. Die Kopfzeile, die jede Datei
erwartet, steht in `templates/`.

Nach jeder neuen Datei: `npm run doctor`. Es sagt dir, was da ist, was fehlt
und was jede Datei freischaltet.

| Datei | Inhalt (Spalten) | Woher, zum Beispiel | Pflicht? |
| --- | --- | --- | --- |
| `accounts.csv` | id, name, domain, industry, employees, owner | CRM: Unternehmen exportieren (HubSpot: Unternehmen, Pipedrive: Organisationen, Salesforce: Accounts) | ja, damit fängt alles an |
| `contacts.csv` | id, account_id, name, title, email | CRM: Kontakte exportieren, mit der Unternehmens-ID in jeder Zeile | für Zielgruppen in Ads |
| `signals.csv` | id, account_id, type, date | Website-Besucher-Erkennung (z. B. Snitcher, Dealfront), Intent-Daten, Jobwechsel, Stellenanzeigen | für die Liste der Woche |
| `touches.csv` | id, account_id, channel, date | Sequencer (z. B. lemlist, Instantly, Apollo) oder CRM-Aktivitäten: E-Mails, LinkedIn-Nachrichten, Anrufe | ob Outbound wirkt |
| `meetings.csv` | id, account_id, date, source | CRM: Termine oder Deals mit Erstellungsdatum und dem Kanal, über den sie kamen | Budget pro Kanal, Wochenpuls |
| `costs.csv` | id, date, amount, channel | Werbekonten (LinkedIn Campaign Manager, Meta, Google Ads): Kosten pro Tag oder Kampagne; dazu Tools und Agentur pro Monat | Budget pro Kanal, Kostentrend |
| `revenue.csv` | id, account_id, date, amount, meeting_id | CRM: gewonnene Deals mit Betrag, Datum und, wenn vorhanden, dem ersten Termin | Umsatz nach Branche und Kanal |

## Tipps

- **Ein Export reicht für den Anfang.** Fang mit `accounts.csv` an; jede weitere Datei schaltet mehr Entscheidungen frei.
- **Kanäle einheitlich benennen**, zum Beispiel `linkedin_ads`, `google_ads`, `email`, `linkedin_dm`, `events`. Dieselben Namen in `touches`, `meetings` (`source`) und `costs`.
- **Datum als JJJJ-MM-TT** (2026-04-01). Beträge als Zahl ohne Währungszeichen.
- **Excel?** „Speichern unter“ › „CSV UTF-8 (durch Trennzeichen getrennt)“. Semikolon-Dateien vorher auf Komma umstellen.

## Datenschutz

Diese Dateien enthalten personenbezogene Daten. Sie sind git-ignoriert und
bleiben auf deinem Rechner oder in deinem Codespace. Nichts davon geht an
Aiporate. Committe sie nur, wenn das Repository privat ist und eure
Datenschutzregeln es erlauben.

# Allbound einrichten · Anleitung für deinen Agenten

> **Allbound heißt: 1 Liste für Outbound, Inbound und Ads.** Allbound Motion ist die Open-Source-Engine dahinter (Apache-2.0, Version {{VERSION}}). Sie liest die Exporte eines Teams (CRM, Website-Signale, Aktivitäten, Termine, Kosten, Umsatz), prüft das Tracking der Website, sagt, welche Entscheidungen die Daten schon tragen, und erstellt jede Woche die Liste der Firmen mit Kaufsignal, mit dem nächsten Schritt für Outbound, Inbound und Ads. Kein API-Key, kein Konto bei Aiporate. Die Daten bleiben auf dem Rechner des Teams.

Du bist ein Coding-Agent (Claude Code, Codex, Cursor oder ähnlich) und richtest das mit einem Menschen ein, der Marketing oder Vertrieb verantwortet, meist ohne Entwickler im Team. Sprich Deutsch und duze, außer die Person schreibt anders. Erkläre jeden Befehl in einem Satz, bevor du ihn ausführst. Die Person hat mit diesem Auftrag die ganze Einrichtung erlaubt: Arbeite die Schritte durch und frag nur dort nach, wo diese Anleitung es sagt.

## 1. Wo läufst du?

- **Lokaler Agent mit Terminal** (Claude Code, Codex, Cursor auf dem Rechner der Person): weiter mit Schritt 2.
- **Gehosteter Chat ohne Terminal** (claude.ai, ChatGPT im Browser): Hier lässt sich nichts installieren. Sag der Person, dass sie denselben Satz in Claude Code, Codex oder Cursor auf ihrem Rechner geben soll, oder in einem GitHub-Codespace. Dann hör auf.
- **Sandbox mit gesperrtem Netz**: Ist `www.aiporate.com` nicht erreichbar (403 vom Proxy, DNS-Fehler, Timeout), versuch es nicht weiter und nicht über andere Adressen. Sag der Person, dass `www.aiporate.com` im Netz dieser Umgebung freigegeben werden muss, oder dass es auf einem Rechner mit normalem Internet geht. Dann hör auf.

## 2. Voraussetzung

`node --version` muss 20 oder neuer zeigen. Fehlt Node oder ist es älter: Bitte die Person, die LTS-Version von nodejs.org zu installieren, und mach danach weiter.

## 3. Ordner anlegen

Frag in einer Nachricht nach zwei Dingen: der Website der Firma (zum Beispiel `firma.de`) und wo der Ordner hin soll (Vorschlag: ein neuer Ordner `allbound` hier). Dann:

    npx -y {{URL}} init --starter --site firma.de allbound
    cd allbound
    npm install

Das legt alles an: die npm-Skripte, `AGENTS.md` mit dieser Anleitung für später, Skills unter `.claude/skills/`, den MCP-Server in `.mcp.json`, Vorlagen für jede Exportdatei und Git-Regeln, die rohe Exporte aus der Versionskontrolle halten. Es überschreibt nie eine Datei.

Soll Allbound in ein bestehendes Repository des Teams statt in einen neuen Ordner: dort `npx -y {{URL}} init --site firma.de`. Das legt nur Konfiguration, Vorlagen und den Ordner `exports/` an.

Führe nie ein nacktes `npx allbound` außerhalb dieses Ordners aus: Der Name ist nicht auf npm, es würde also fremden Code laden. Im Ordner nutzen die npm-Skripte die installierte Version.

## 4. Tracking prüfen

    npm run tracking

Das liest die Startseite und zeigt, was da ist und was fehlt: Google Tag Manager, GA4, Werbe-Pixel (LinkedIn, Meta, Google Ads), Consent-Banner und Google Consent Mode v2, CRM-Tracking, Erkennung von Firmenbesuchen. Lies jede Zeile in Alltagssprache vor: `✓` passt, `!` ist ein Hinweis, `✗` muss gelöst werden, jeweils mit der Lösung aus der Zeile `fix:`. Was ein Tag Manager erst später nachlädt, sieht dieser Check nicht; sag das, wenn GTM gefunden wurde.

Will das Team GA4 und GTM sauber neu aufsetzen, empfiehl den Open-Source-Skill analytics-tracking-automation: `npx skills add jtrackingai/analytics-tracking-automation`.

## 5. Exporte ablegen

Bitte die Person, CSV-Exporte aus ihren Tools in `exports/` zu legen, mit diesen Dateinamen. Spaltennamen müssen nicht exakt passen; `exports/README.md` hat die Details. Anfangen reicht mit `accounts.csv`.

| Datei | Woher | Schaltet frei |
| --- | --- | --- |
| `accounts.csv` | CRM: Unternehmen (HubSpot, Pipedrive, Salesforce) | Account-Liste, Umsatz nach Branche |
| `contacts.csv` | CRM: Kontakte mit Unternehmens-ID | Zielgruppen für LinkedIn- und Meta-Ads |
| `signals.csv` | Erkennung von Firmenbesuchen, Intent, Jobwechsel | welche Firmen diese Woche dran sind |
| `touches.csv` | Sequencer oder CRM-Aktivitäten | ob Outbound zu Terminen führt |
| `meetings.csv` | CRM: Termine mit Kanal | Budget pro Kanal, Wochenpuls |
| `costs.csv` | Werbekonten, Rechnungen | Kosten pro Termin und Kanal |
| `revenue.csv` | CRM: gewonnene Deals | Umsatz nach Branche und Kanal |

Kopiere nie Zeilen mit Namen oder E-Mail-Adressen in den Chat. Arbeite mit Zahlen und Spaltennamen.

## 6. Prüfen, bis „Ready“ erscheint

    npm run doctor

Lies jede Zeile vor und sag bei `!` und `✗`, welcher Export fehlt und woher er kommt. Nach jeder neuen Datei wieder `npm run doctor`. Meldet doctor Tracking-Hinweise zu den Exporten, zeigt `npm run tracking` jeden mit der Lösung, zum Beispiel einen Kanal, der in zwei Dateien verschieden geschrieben ist.

## 7. Ergebnis

    npm run audit
    npm run report

Erkläre den Score, welche Entscheidungen bereit, teilweise oder blockiert sind, und was unter „Add next“ als Erstes fehlt. `report.html` ist eine Datei zum Teilen, ohne externe Aufrufe.

## 8. Agent verbinden

In Claude Code meldet sich der MCP-Server aus `.mcp.json` beim nächsten Start im Ordner (einmal bestätigen). Für andere Agenten steht der Befehl unter „Connect your agent“ in der Ausgabe von doctor.

## Zum Schluss: kein Protokoll, sondern was jetzt geht

Sag in einem Satz, was das Team jetzt hat, zum Beispiel: „Allbound läuft: 1 Liste für Outbound, Inbound und Ads, auf euren eigenen Daten.“ Dann schlag genau drei Dinge vor, die du sofort tun kannst, und biete an, eins davon zu starten:

1. „Welche Firmen sollten wir diese Woche angehen, und warum?“ (`npm run accounts`)
2. „Wo verliert unser Tracking Daten?“ (`npm run tracking`)
3. „Welche Entscheidungen tragen unsere Daten schon, und was fehlt?“ (`npm run audit`)

Zuletzt der Commit, ohne Exporte: `git init` falls nötig, dann `git add .` und mit `git status` prüfen, dass keine Datei aus `exports/` außer den Vorlagen dabei ist (die `.gitignore` hält Exporte, `report.html` und `audience.csv` draußen). Dann ein Commit „Allbound v0“.

## Jede Woche, zehn Minuten

`npm run doctor` mit den neuen Exporten, `npm run accounts` für die Liste, `npm run review` für Vorschläge der Engine (nur nach einem ausdrücklichen Ja `npm run evolve:commit`), `npm run lessons` für die Lektionen, die Agenten vorgeschlagen haben, und `npm run lessons:promote` für Ergebnisse aus den Exporten, die eine Lektion wert sind (freigeben oder mit `--fix` korrigieren nur nach einem Ja), `npm run report` für die Montagsrunde.

Im Team arbeitet jede Person auf einem eigenen Branch. Fragen, Verlauf und Lektionen werden nur angehängt, und die Git-Regeln aus dem Setup führen sie ohne Konflikte zusammen. Die Ontologie ändert pro Woche eine Person, als Pull Request.

## Regeln

- Nichts senden, nichts ausgeben: Allbound erstellt Listen und Gründe, Menschen entscheiden.
- `exports/`, `report.html` und `audience.csv` nie committen, außer das Repository ist privat und die Person bestätigt, dass ihre Datenschutzregeln es erlauben.
- Keine Weiterentwicklung der Ontologie (`evolve:commit`) und keine Freigabe einer Lektion ohne Ja in diesem Gespräch.
- Bricht ein Befehl ab, weil ein Export stark geschrumpft ist: Datei und Zahlen nennen, um einen vollständigen Export bitten. `--accept-drop` nur, wenn die Person bestätigt, dass der Rückgang echt ist.

## Hilfe

Fragen: start@aiporate.com. Soll Aiporate es in den Stack bauen, mit CRM, Werbekonten und Team: https://www.aiporate.com/integration · Live-Demo: https://www.aiporate.com/demo

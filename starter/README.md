# Allbound Motion · Starter

**Dein Allbound-System auf deinen eigenen Exporten.** Outbound, Inbound und Ads auf einer Liste, eine Definition von Lead und Deal, ein Bericht jeden Montag. Alles in diesem Repository, alles gehört dir.

Open Source (Apache-2.0). Kein API-Key, keine Schnittstellen, kein Konto bei uns. Deine Daten verlassen deinen Rechner oder deinen Codespace nicht; nur der Tracking-Check ruft deine eigene Startseite auf.

---

## 1. Was du brauchst

- [ ] Node 20 oder neuer auf deinem Rechner. Oder ein GitHub-Konto für einen Codespace.
- [ ] Etwa 15 Minuten.
- [ ] Exporte als CSV aus den Tools, die du schon hast. Mindestens die Unternehmen aus deinem CRM.
- [ ] Optional: Claude Code, Codex oder Cursor. Der Agent richtet alles mit dir ein und beantwortet danach Fragen in Klartext.

| Datei | Woher, zum Beispiel | Schaltet frei | Pflicht? |
| --- | --- | --- | --- |
| `accounts.csv` | CRM: Unternehmen (HubSpot, Pipedrive, Salesforce) | die Account-Liste, Umsatz nach Branche, Routing | ja |
| `contacts.csv` | CRM: Kontakte mit Unternehmens-ID | Zielgruppen für LinkedIn- und Meta-Ads | |
| `signals.csv` | Website-Besucher-Erkennung, Intent, Jobwechsel | welche Firmen diese Woche dran sind | |
| `touches.csv` | Sequencer oder CRM-Aktivitäten | ob Outbound zu Terminen führt | |
| `meetings.csv` | CRM: Termine oder Deals mit Kanal | Budget pro Kanal, Wochenpuls | |
| `costs.csv` | Werbekonten, Rechnungen für Tools und Agentur | Budget pro Kanal, Kostentrend | |
| `revenue.csv` | CRM: gewonnene Deals | Umsatz nach Branche und Kanal | |

Die genauen Spalten und Tipps stehen in [`exports/README.md`](exports/README.md). Spaltennamen müssen nicht exakt passen.

## 2. Einrichten in sechs Schritten

Am schnellsten: Sag deinem Agenten (Claude Code, Codex, Cursor) **„Richte Allbound ein: https://www.aiporate.com/setup.md“**. Er macht die Schritte unten mit dir.

1. **Ordner anlegen.** Im Terminal:
   ```bash
   npx -y https://www.aiporate.com/allbound/allbound-motion-0.11.0.tgz init --starter --site deine-domain.de mein-allbound
   cd mein-allbound && npm install
   ```
   Hast du diesen Ordner schon (als Kopie oder Vorlage)? Dann nur `npm install` und `npm run setup`.
2. **Tracking prüfen.** `npm run tracking` liest deine Startseite: Analytics, Tag Manager, Werbe-Pixel, Consent-Banner, Besucher-Erkennung. Jede Lücke kommt mit der Lösung.
3. **Exporte ablegen.** Zieh deine CSV-Dateien in den Ordner `exports/` und benenne sie wie in der Tabelle.
4. **Prüfen.** `npm run doctor`. Jede Zeile ist `✓` erledigt, `!` ein Hinweis oder `✗` zu lösen, immer mit der Lösung dazu. Wiederholen, bis **Ready** erscheint. Danach prüft `npm run tracking` auch, ob deine Kanäle in allen Exporten gleich heißen.
5. **Ergebnis ansehen.** `npm run report` schreibt `report.html`: dein Score, welche Entscheidungen deine Daten schon tragen, die Dashboards dazu und was als Nächstes fehlt.
6. **Agent verbinden.** Claude Code findet den MCP-Server über `.mcp.json` in diesem Ordner von selbst. Für andere Agenten steht der Befehl unter „Connect your agent“ in doctor. Dann fragen, zum Beispiel: *„Welche Firmen sollten wir diese Woche anschreiben, und warum?“*

Lieber im Browser? Leg den Ordner als **privates** GitHub-Repository an und öffne einen Codespace: Alles installiert sich selbst, am Ende läuft `npm run doctor`.

Zum Schluss den Stand sichern, ohne deine Exporte:

```bash
git add .allbound allbound.config.json && git commit -m "Allbound v0" && git push
```

## 3. Jede Woche, zehn Minuten

| Befehl | Was passiert |
| --- | --- |
| `npm run doctor` | neue Exporte prüfen |
| `npm run tracking` | Website-Tags und Kanal-Schreibweisen prüfen |
| `npm run accounts` | die Firmen mit gebündelten Kaufsignalen, mit dem nächsten Schritt für Outbound, Inbound und Ads |
| `npm run audience` | dieselben Firmen als gehashte Zielgruppe für LinkedIn und Meta (`audience.csv`) |
| `npm run review` | was nicht beantwortet werden konnte und welche Änderungen vorgeschlagen werden, jede mit Bewertung |
| `npm run evolve:commit` | angenommene Änderungen übernehmen; `.allbound/` dann als Pull Request committen |
| `npm run report` | der Bericht für die Runde am Montag |

Optional läuft der Bericht jeden Montag automatisch: siehe [`.github/workflows/weekly.yml`](.github/workflows/weekly.yml).

## 4. Oder: Claude Code richtet es mit dir ein

Öffne den Ordner in Claude Code (oder Codex, Cursor) und schreib: **„Richte Allbound für uns ein.“** Die Anleitung in [`AGENTS.md`](AGENTS.md) und die Skills in `.claude/skills/` führen durch doctor, Tracking, Exporte und Audit, erklären jeden Schritt und committen nie deine Exporte.

## Datenschutz

- Deine Exporte sind git-ignoriert und bleiben auf deinem Rechner oder in deinem Codespace. Nichts geht an Aiporate.
- Halte das Repository privat. Codespaces laufen in deinem GitHub-Konto.
- Zielgruppen werden nur als gehashte E-Mail-Adressen (SHA-256) exportiert.

## Hilfe und Integration

- Fragen zur Einrichtung: start@aiporate.com
- Die Engine, ihr Quellcode und die Doku: [www.aiporate.com/setup](https://www.aiporate.com/setup)
- Lieber fertig eingebaut, mit deinem CRM und deinen Werbekonten verbunden und mit deinem Team betrieben? Das ist die [Integration in vier Wochen](https://www.aiporate.com/integration). [Live-Demo buchen](https://www.aiporate.com/demo).

# Anleitung für Agenten (Claude Code, Codex, Cursor)

Dieses Repository ist das Allbound-System eines Teams, auf seinen eigenen
Exporten. Dein Job: das Team durch die Einrichtung führen und danach die
Woche mit ihm durchgehen. Sprich Deutsch (du), kurz und konkret. Die Leute
sind Marketing- und Vertriebsverantwortliche, keine Entwickler: erkläre jeden
Befehl in einem Satz, bevor du ihn ausführst.

## Einrichten

1. Prüfe, ob `node_modules/` da ist; sonst `npm install`.
2. Fehlt `exports/accounts.csv`, führe `npm run setup` aus (legt Konfiguration und leere Dateien an, überschreibt nichts).
3. Frag nach der Website der Firma, falls `allbound.config.json` noch kein `"site"` hat, und trag sie dort ein. Dann `npm run tracking`: Lies vor, was auf der Startseite gefunden wurde (Analytics, Tag Manager, Werbe-Pixel, Consent-Banner, Besucher-Erkennung) und was fehlt, jeweils mit der Lösung. Für einen kompletten GA4- und GTM-Plan gibt es den Open-Source-Skill analytics-tracking-automation: `npx skills add jtrackingai/analytics-tracking-automation`.
4. `npm run doctor`. Lies jede Zeile vor und übersetze sie:
   - `✓` ist erledigt.
   - `!` ist ein Hinweis: meist eine Datei nur mit Kopfzeile. Sag, welcher Export hineingehört und woher er kommt (Tabelle in `exports/README.md`).
   - `✗` muss gelöst werden, bevor es weitergeht. Die Zeile `fix:` sagt wie.
5. Bitte die Person, die Exporte in `exports/` zu legen (im Codespace per Drag-and-drop in den Dateibaum), und führe danach wieder `npm run doctor` aus. Wiederhole, bis „Ready“ erscheint.
6. `npm run audit`: Erkläre den Score, welche Entscheidungen bereit, teilweise oder blockiert sind, und was unter „Add next“ als Erstes fehlt.
7. `npm run report` schreibt `report.html`. Sag, wie man sie öffnet (im Codespace: Rechtsklick › „Show Preview“ oder herunterladen).
8. Claude Code verbindet den MCP-Server über `.mcp.json` von selbst (einmal bestätigen). Für andere Agenten zeig den Befehl unter „Connect your agent“ aus doctor.
9. Committe den Stand: `git add .allbound allbound.config.json .gitignore .gitattributes` und ein Commit wie „Allbound v0“. Niemals `exports/`.

## Im Team

Mehrere Leute und ihre Agenten arbeiten im selben Repository, jede Person auf einem eigenen Branch. Fragen, Verlauf und Lektionen werden nur angehängt; `.gitattributes` sorgt dafür, dass Git sie ohne Konflikte zusammenführt. Die Ontologie selbst (`evolve:commit`) ändert pro Woche eine Person, als Pull Request.

## Jede Woche

1. Neue Exporte ablegen lassen, `npm run doctor`. Meldet doctor Tracking-Hinweise: `npm run tracking` und den einen Fix nennen, der am meisten freischaltet.
2. `npm run accounts`: die Firmen mit gebündelten Kaufsignalen und der nächste Schritt pro Kanal. Firmen mit Signalen und ohne Termin zuerst nennen.
3. `npm run review`: was nicht beantwortet werden konnte und welche Änderungen die Ontologie vorschlägt, jede mit ihrer Bewertung. Frag, welche übernommen werden.
4. Nur nach einem ausdrücklichen Ja: `npm run evolve:commit`, dann `.allbound/` committen, am besten als Pull Request.
5. `npm run lessons`: die Entwürfe dieser Woche, jeweils mit Art (Regel oder Playbook), Quelle, Sicherheit und Beleg. `npm run lessons:promote` zeigt, welche Ergebnisse aus den Exporten eine Lektion wert sind; nur nach einem Ja mit `npx allbound lessons promote --write` als Entwürfe speichern. Freigeben (`npx allbound lessons approve <id>`), verwerfen (`reject <id>`) oder korrigieren (`reject <id> --fix "..."`), jeweils nur nach einem Ja. Agenten verlassen sich nur auf freigegebene. Nenne die Zahl der wiederholten Korrekturen: Sie soll auf null fallen.
6. `npm run lessons:check`: höchstens sieben freigegebene Lektionen, die einen zweiten Blick brauchen: Die Exporte zeigen es nicht mehr, zwei widersprechen sich, zwei sagen dasselbe, oder seit 90 Tagen hat niemand hingesehen. Lies jede mit ihrem Grund vor und frag: behalten, streichen oder korrigieren? Erst nach einem Ja den angezeigten Befehl ausführen (`npx allbound lessons keep <id>`, `reject <id>`, `reject <id> --fix "..."`).
7. `npm run report` und den Vergleich zur Vorwoche in drei Sätzen.

## Regeln

- Keine Zeilen mit personenbezogenen Daten in den Chat kopieren. Arbeite mit Zahlen und Spaltennamen.
- `exports/`, `report.html` und `audience.csv` nie committen, außer das Repository ist privat und die Person bestätigt, dass ihre Datenschutzregeln es erlauben.
- Nichts senden, nichts ausgeben: Allbound erstellt Listen und Gründe, Menschen entscheiden.
- Keine Weiterentwicklung der Ontologie (`evolve:commit`) und keine Lektion freigeben, behalten oder streichen ohne Ja in diesem Gespräch.
- Vor Arbeit an Outbound, Inbound oder Ads `list_lessons` mit `topic` aufrufen (z. B. „outbound email fintech“) und sagen, welche Lektion du anwendest. Regeln, die das Team selbst geschrieben hat, gehen vor.
- Korrigiert eine Person deine Arbeit, schlag vor, die Korrektur festzuhalten: `npx allbound lessons add --q "..." --correction`, nur nach einem Ja.
- Bricht ein Befehl ab, weil ein Export stark geschrumpft ist: Datei und Zahlen nennen, um einen vollständigen Export bitten. `--accept-drop` nur, wenn die Person bestätigt, dass der Rückgang echt ist.

## Hilfe

Kommt ihr nicht weiter, oder soll Aiporate es in den Stack bauen: start@aiporate.com oder https://www.aiporate.com/demo

Befehle immer über die npm-Skripte oder `npx allbound` in diesem Ordner ausführen, nie ein nacktes `npx allbound` woanders: Der Name ist nicht auf npm.

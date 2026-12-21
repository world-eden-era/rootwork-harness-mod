# Teil 1: Karten und Sitzungen

**Dateien:** `mod/core/cards/`, `mod/core/sessions/`, `tests/cards-*.test.mjs`, `tests/sessions-*.test.mjs`
**Fragen:** 4, 20, 21, 26, 32, 34 (letzter Punkt), 40, 42, 49

**Vorlagen** in `W/harness-core/karten/`: `github.mjs` (gh aufrufen), `github-felder.mjs` (Projekt, Felder, Statuswechsel), `ticket.mjs` und `card-model.mjs` (Kartentext lesen und bauen), `direkt-befehle.mjs` (anlegen, haken, spalte, bericht), `ready.mjs` (wer nach Ready zieht); dazu `W/harness-core/kontext/aktive-karte.mjs` (Karte aus Zweig oder Auftrag, als Rückfall). Die gemessene Abfrage für Karten in Arbeit steht in `messungen.md`.

1. `core/cards/github.mjs`: `gh` ohne Shell mit der Umgebung des geltenden Profils starten (`environment(ctx)` aus `core/profiles/index.mjs`, das baut Teil 3 gleichzeitig; dynamisch laden, ohne es die vorhandene Umgebung nehmen). Fehler als Satz für Menschen: nicht angemeldet, kein Recht, kein Netz, Grenze erreicht.
2. `core/cards/text.mjs`: Kartentext lesen und schreiben: Ticketformat von super-board mit Abschnitt „Auftrag“ davor (Frage 40), die Form aus Rootwork lesen, Checkliste als Schritte, genau eine Zeile abhaken, ohne den Rest zu ändern.
3. `core/cards/index.mjs`:
   - `listInWork(ctx)`: je Projekt mit Board, Form `Karte` aus `mod/types/index.d.ts`, Zustand aus dem Statuskommentar.
   - `readCard`, `createCard` (Zuständiger nach Einstellung; im Projekt mit Software-Weg ohne Zuständigen, weil super-board nur solche Karten nimmt, Frage 32), `comment`.
   - `tickStep`: frisch lesen, eine Zeile ändern, schreiben, zurücklesen, bis zu dreimal, unter `withLock` je Karte.
   - `setStatus`: ein Statuskommentar je Sitzung mit Kennung im Kommentar, bearbeiten statt neu; liegt er nicht unter den letzten 20, gezielt nachlesen.
   - `move`: Spaltennamen aus dem Board, `ready` und `readyAus` beachten.
   - `sendBack`: die Rückgabe durch Tester und Prüfer (Frage 42): Fehler an der Arbeit nach Ready, Fehler am Test nach QA, nur mit Befund, Runden zählen, nach `runden` nach Blocked.
   - `finish`: nach Done nur, wenn alle Punkte abgehakt sind und eine Prüfung an der Karte steht.
4. `core/sessions/index.mjs`: `startCard(ctx, { card, type })`, `current(ctx, session)`, `list(ctx)`; eine Datei je Sitzung unter `runtime/harness/sessions/`; `typeOf(...)` in der Reihenfolge der Frage 21.
5. `core/cards/board.mjs` (Bereich `karte`, Befehl `board`, nur für einen Menschen): ein vorhandenes Board mit dem Projekt verbinden oder ein neues mit den sieben Spalten anlegen und am Repo verknüpfen; hat das Projekt noch kein Repo auf GitHub, legt derselbe Befehl es an, immer privat (Frage 44); Vorlage `W/user-projects/rootwork/.claude/skills/super-board/references/onboard.md` ab „gh project create“.
6. `core/cards/commands.mjs` (Bereich `karte`: anlegen, zeigen, liste, beginnen, haken, notiz, bericht, spalte, ready, zurueck, abschliessen) und `core/sessions/commands.mjs` (Bereich `sitzung`: liste, aktiv); dazu die Hooks `core/sessions/session-start.mjs` und `session-end.mjs` (Sitzung merken, `benutzt` in den Einstellungen setzen, Einträge älter als `sitzungenTage` wegräumen).

**Fertig**, wenn jeder Befehl gegen ein Ersatz-`gh` läuft, zwei gleichzeitige Haken an derselben Karte beide stehen bleiben, ein Haken nach fremdem Zwischenschreiben wiederholt wird und eine Karte mit mehr als 20 Kommentaren ihren Statuskommentar findet. Miss einmal nur lesend am echten Board (in W: `node harness-core/accounts/accounts.mjs run --konto person -- gh api graphql …`), was das gezielte Nachlesen eines Kommentars kostet, und nenne Zeit und Einheiten im Bericht.

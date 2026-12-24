# Karte: Frontend-Prototyp des Harness-Plugins für Claude

**Weg:** einfach
**Status:** geht seit dem 24.12.2026 in Karte 1 auf GitHub weiter (https://github.com/world-eden-era/rootwork-harness-mod/issues/1, Schritte „Leiste und Fenster“ und „in der App ansehen“); hier wird nichts mehr abgehakt

**Problem:** Der Neubau des Harness als Plugin für Claude hat noch kein Gesicht: Die Backend-Sitzung auf dem anderen Rechner weiß nicht, welche Anzeigen und Knöpfe das Plugin hat und welcher Befehl hinter jedem Knopf laufen muss, und der Owner versteht das Backend nicht gut genug, um es ohne ein sichtbares Bild festzulegen.
**Intent:** Der Owner legt zuerst optisch fest, was das Plugin anzeigt und was jeder Knopf tut; das Backend wird danach genau dafür gebaut, nichts anderes und nichts, was niemand gefordert hat.
**Goal:** Mit dem Owner ist geklärt, was das Plugin anzeigt und was jeder Knopf tut; der Prototyp läuft als echter Mod in der Desktop-App mit Beispieldaten in der Form der echten Daten; im Repo liegt eine Liste, die jede Anzeige und jeden Knopf mit Text, Herkunft und Befehl beim Klick nennt, als Bauauftrag für das Backend.
**Scope:** Drin: die Klärung mit dem Owner Frage für Frage, der Mod mit Beispieldaten (zuerst die Desktop-Fassung ab 1440 Pixeln Breite), die Liste im Repo world-eden-era/rootwork-harness-mod. Nicht drin: ein Backend, Änderungen am alten Harness, an Rootwork und am main-Zweig von rootwork-mod, weitere Pushes nach dem ersten Push des neuen Repos (den Gesamtpush macht der Orchestrator), die Handy-Fassung.
**Auftrag:** „mein ziel ist die optische fertigstellung, unabhängig vom harness, aber dennoch erkunden wir die funktionen um zu wissen was funktional fehlt“ (Owner, 14.12.2026); „dadurch, dass ich das Backend nicht so gut verstehe, dachte ich, es wäre sinnvoller, mit dem Frontend anzufangen, damit ich da wenigstens optisch für mich die Funktion festgelegt habe.“ (Owner, 14.12.2026); „Ja, Frontend zuerst“ (Owner, 18.12.2026); „Neues Repo rootwork-harness-mod (Empfehlung)“ (Owner im Fenster zum Ort des Prototyps, 18.12.2026)

## Plan

- [ ] 1. Die Vorlagen und Entscheidungen lesen: die Dateien des alten Mods (`world-eden-era/rootwork-mod`, `mods/rootwork-mod/hooks/` und `AGENTS.md`) und die Entscheidungen 5, 7, 13, 16, 17, 19, 20, 23, 28, 29 und 33 des Neubaus; der Befund, welche Teile des alten Mods bleiben, steht in `docs/klaerung.md`.
- [ ] 2. Mit dem Owner klären, was das Plugin anzeigt und was jeder Knopf tut: eine Frage nach der anderen mit gültigen Optionen, Empfehlung und Grund; jede Antwort mit seinem Wortlaut in `docs/klaerung.md`; dazu die offene Frage, ob die Anzeige der Arbeitspakete ganz wegfällt.
- [ ] 3. Beispieldaten in der Form der echten Daten anlegen: Karten mit Plan (Issues von GitHub), Zugangs-Profile, die fünf Agententypen mit Modell und Aufwand, Arbeitsweg und Profile über die drei Ebenen Harness, Projekt und Sitzung, freier Arbeitsspeicher, Sitzungen mit ihren Kommentaren.
- [ ] 4. Den Mod bauen: das Gerüst aus dem alten Mod kopieren und die Importe der Arbeitspaketanzeige lösen, dann Leiste, Einstellungen, Live-Anzeige und Statuszeile nach der Klärung aus Schritt 2, zuerst die Desktop-Fassung ab 1440 Pixeln; die Karte der Live-Anzeige kurz plus Link (Owner 21.12.2026: „Ja, umbauen“); Öffnen in der App statt im Browser und direkt beim Projekt (Owner 21.12.2026: „lieber intern“, „es soll immer DIREKT das passende projekt geöffnet sein“).
- [ ] 5. Den Mod prüfen: `claude plugin validate`, `tsc -p`, `claude plugin test`, danach in der Desktop-App ansehen (Bildschirmfoto) und den Text der echten Oberfläche auf Wörter prüfen, die nicht aus dem Konzept, aus Rootwork oder von den Worten des Owners stammen.
- [ ] 6. Die Liste `docs/liste-anzeigen-und-knoepfe.md` schreiben: jede Anzeige und jeder Knopf mit dem Text, der dort steht, der Herkunft der Daten und dem Befehl, der beim Klick laufen muss, als Bauauftrag für das Backend.
- [ ] 7. Am Ende jeden Schritt und Problem, Intent, Goal und Scope mit Beleg prüfen, die Karte mit `abschliessen --pruefung-datei` schließen, lokal committen und dem Orchestrator berichten (Ort, Pfad der Liste, Stand der Karte, offene Fragen).

## Planprüfung vor Beginn

- Problem: Schritt 2 und Schritt 6 geben dem Owner das fehlende Bild und der Backend-Sitzung die Liste der Anzeigen, Knöpfe und Befehle, die ihr heute fehlt.
- Intent: Schritt 2 lässt den Owner zuerst optisch festlegen, Schritt 6 gibt genau diese Festlegung als Bauauftrag weiter, und Schritt 1 stützt jede Aussage auf Entscheidungen und Worte des Owners.
- Goal: Schritt 2 klärt mit dem Owner, Schritt 4 und Schritt 5 liefern den geprüften Mod mit Beispieldaten aus Schritt 3, Schritt 6 legt die Liste ins Repo.
- Scope: Kein Schritt baut ein Backend oder ändert alten Harness, Rootwork oder main von rootwork-mod; Schritt 7 meldet an den Orchestrator, statt selbst zu pushen, und Schritt 4 beginnt mit der Desktop-Fassung.

## Prüfung am Ende

Geprüft am 2026-12-21

- 1: erfüllt — `docs/klaerung.md` (Abschnitt „Befund zum alten Mod“) nennt, was vom alten Mod übernommen und was weggelassen ist
- 2: erfüllt — die Antworten des Owners stehen mit Wortlaut und Datum in `docs/klaerung.md`; die Arbeitspaketanzeige fällt weg (Antwort 1); die übrigen abgeleiteten Punkte hat der Owner am 21.12.2026 an den Rootwork-Harness Orchestrator abgegeben (`docs/uebergabe-orchestrator.md`)
- 3: erfüllt — `mod/hooks/beispieldaten.ts` und `mod/types/index.d.ts`; die Vererbung prüft `mod/tests/erbe.test.ts`
- 4: erfüllt — `mod/hooks/abschnitt-live.tsx` zeigt je Karte nur kurz plus Link und die Zahl der Kommentare; `claude plugin validate mod` bestanden mit Warnungen, `claude plugin test mod` 35 bestanden und 0 fehlgeschlagen, `tsc -p mod --noEmit` Ausgang 0 (alle am 21.12.2026 nach dem Umbau ausgeführt)
- 5: offen — validate, tsc und Tests sind erledigt; der Owner hat frühere Fassungen in der Desktop-App gesehen (zum Knopf „Mod“: „passt“), die umgebaute Karte noch nicht; die Sitzung kann das Seitenfenster nicht selbst ansehen
- 6: erfüllt — `docs/liste-anzeigen-und-knoepfe.md`, Abschnitt „Reiter Live“ auf kurz plus Link nachgezogen
- 7: offen — lokal committet und dem Orchestrator berichtet; die Karte schließt erst mit Schritt 5
- Problem: `docs/liste-anzeigen-und-knoepfe.md` nennt je Anzeige und Knopf Text, Herkunft und Befehl und markiert die Lücken
- Intent: der Owner hat die Oberfläche festgelegt, seine Worte stehen in `docs/klaerung.md`; was abgeleitet bleibt, entscheidet in seinem Auftrag der Orchestrator
- Goal: Klärung und Liste erfüllt; der Mod läuft mit Beispieldaten, die letzte Fassung hat der Owner in der App noch nicht gesehen
- Scope: kein Backend, alter Harness, Rootwork und main von rootwork-mod unberührt, kein weiterer Push

Offen: DEINE HANDLUNG: im Seitenfenster den Reiter „Live“ einmal ansehen (Link und Zahl der Kommentare an jeder Karte, kein „Mehr anzeigen“ mehr); ICH: danach Schritt 5 und 7 schließen und die Karte abschließen

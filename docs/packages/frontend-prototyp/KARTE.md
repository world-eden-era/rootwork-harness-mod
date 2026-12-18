# Karte: Frontend-Prototyp des Harness-Plugins für Claude

**Weg:** einfach
**Status:** offen

**Problem:** Der Neubau des Harness als Plugin für Claude hat noch kein Gesicht: Die Backend-Sitzung auf dem anderen Rechner weiß nicht, welche Anzeigen und Knöpfe das Plugin hat und welcher Befehl hinter jedem Knopf laufen muss, und der Owner versteht das Backend nicht gut genug, um es ohne ein sichtbares Bild festzulegen.
**Intent:** Der Owner legt zuerst optisch fest, was das Plugin anzeigt und was jeder Knopf tut; das Backend wird danach genau dafür gebaut, nichts anderes und nichts, was niemand gefordert hat.
**Goal:** Mit dem Owner ist geklärt, was das Plugin anzeigt und was jeder Knopf tut; der Prototyp läuft als echter Mod in der Desktop-App mit Beispieldaten in der Form der echten Daten; im Repo liegt eine Liste, die jede Anzeige und jeden Knopf mit Text, Herkunft und Befehl beim Klick nennt, als Bauauftrag für das Backend.
**Scope:** Drin: die Klärung mit dem Owner Frage für Frage, der Mod mit Beispieldaten (zuerst die Desktop-Fassung ab 1440 Pixeln Breite), die Liste im Repo world-eden-era/rootwork-harness-mod. Nicht drin: ein Backend, Änderungen am alten Harness, an Rootwork und am main-Zweig von rootwork-mod, weitere Pushes nach dem ersten Push des neuen Repos (den Gesamtpush macht der Orchestrator), die Handy-Fassung.
**Auftrag:** „mein ziel ist die optische fertigstellung, unabhängig vom harness, aber dennoch erkunden wir die funktionen um zu wissen was funktional fehlt“ (Owner, 14.12.2026); „dadurch, dass ich das Backend nicht so gut verstehe, dachte ich, es wäre sinnvoller, mit dem Frontend anzufangen, damit ich da wenigstens optisch für mich die Funktion festgelegt habe.“ (Owner, 14.12.2026); „Ja, Frontend zuerst“ (Owner, 18.12.2026); „Neues Repo rootwork-harness-mod (Empfehlung)“ (Owner im Fenster zum Ort des Prototyps, 18.12.2026)

## Plan

- [ ] 1. Die Vorlagen und Entscheidungen lesen: die Dateien des alten Mods (`world-eden-era/rootwork-mod`, `mods/rootwork-mod/hooks/` und `AGENTS.md`) und die Entscheidungen 5, 7, 13, 16, 17, 19, 20, 23, 28, 29 und 33 des Neubaus; der Befund, welche Teile des alten Mods bleiben, steht in `docs/klaerung.md`.
- [ ] 2. Mit dem Owner klären, was das Plugin anzeigt und was jeder Knopf tut: eine Frage nach der anderen mit gültigen Optionen, Empfehlung und Grund; jede Antwort mit seinem Wortlaut in `docs/klaerung.md`; dazu die offene Frage, ob die Anzeige der Arbeitspakete ganz wegfällt.
- [ ] 3. Beispieldaten in der Form der echten Daten anlegen: Karten mit Plan (Issues von GitHub), Zugangs-Profile, die fünf Agententypen mit Modell und Aufwand, Arbeitsweg und Profile über die drei Ebenen Harness, Projekt und Sitzung, freier Arbeitsspeicher, Sitzungen mit ihren Kommentaren.
- [ ] 4. Den Mod bauen: das Gerüst aus dem alten Mod kopieren und die Importe der Arbeitspaketanzeige lösen, dann Leiste, Einstellungen, Live-Anzeige und Statuszeile nach der Klärung aus Schritt 2, zuerst die Desktop-Fassung ab 1440 Pixeln.
- [ ] 5. Den Mod prüfen: `claude plugin validate`, `tsc -p`, `claude plugin test`, danach in der Desktop-App ansehen (Bildschirmfoto) und den Text der echten Oberfläche auf Wörter prüfen, die nicht aus dem Konzept, aus Rootwork oder von den Worten des Owners stammen.
- [ ] 6. Die Liste `docs/liste-anzeigen-und-knoepfe.md` schreiben: jede Anzeige und jeder Knopf mit dem Text, der dort steht, der Herkunft der Daten und dem Befehl, der beim Klick laufen muss, als Bauauftrag für das Backend.
- [ ] 7. Am Ende jeden Schritt und Problem, Intent, Goal und Scope mit Beleg prüfen, die Karte mit `abschliessen --pruefung-datei` schließen, lokal committen und dem Orchestrator berichten (Ort, Pfad der Liste, Stand der Karte, offene Fragen).

## Planprüfung vor Beginn

- Problem: Schritt 2 und Schritt 6 geben dem Owner das fehlende Bild und der Backend-Sitzung die Liste der Anzeigen, Knöpfe und Befehle, die ihr heute fehlt.
- Intent: Schritt 2 lässt den Owner zuerst optisch festlegen, Schritt 6 gibt genau diese Festlegung als Bauauftrag weiter, und Schritt 1 stützt jede Aussage auf Entscheidungen und Worte des Owners.
- Goal: Schritt 2 klärt mit dem Owner, Schritt 4 und Schritt 5 liefern den geprüften Mod mit Beispieldaten aus Schritt 3, Schritt 6 legt die Liste ins Repo.
- Scope: Kein Schritt baut ein Backend oder ändert alten Harness, Rootwork oder main von rootwork-mod; Schritt 7 meldet an den Orchestrator, statt selbst zu pushen, und Schritt 4 beginnt mit der Desktop-Fassung.

## Prüfung am Ende

Geprüft am 2026-12-18

- 1: erfüllt — `docs/klaerung.md` (Abschnitt „Befund zum alten Mod“ und „Quellen“) nennt die gelesenen Vorlagen und was übernommen oder weggelassen ist; Commit `bd6ef8f`
- 2: offen — fünf Fragen sind mit dem Owner geklärt und mit Wortlaut und Datum in `docs/klaerung.md` (Abschnitt „Antworten des Owners“); die neun abgeleiteten Punkte im Abschnitt „Offene Fragen“ derselben Datei (Aufklappen der Karte, Sperren, Aktualisieren samt Widerspruch zur Entscheidung vom 14.10.2026, Roadmap, Projekt importieren, Hinweise, Ready-Regel, lokale Modelle, Aufklappzustand) hat der Owner noch nicht entschieden
- 3: erfüllt — `mod/hooks/beispieldaten.ts` und `mod/types/index.d.ts` (Karten mit Plan und Kommentaren, drei Profile, fünf Agententypen, Werte über drei Ebenen, Arbeitsspeicher, Sitzungen); Test `mod/tests/erbe.test.ts` prüft die Vererbung der Beispielwerte
- 4: erfüllt — `claude plugin validate mod` → „Validation passed with warnings“ (nur: kein Autor im Manifest), `claude plugin test mod` → „21 pass, 0 fail“; Dateien `mod/hooks/register.tsx`, `mod/hooks/fenster.tsx`, `mod/hooks/abschnitt-einstellungen.tsx`, `mod/hooks/abschnitt-profile.tsx`; der Mod ist als Verweis im Ordner dev-mods dieser Sitzung (Unterordner rootwork-harness-mod im Benutzerordner von Claude) eingehängt; nach dem Laden durch die App: `tsc -p mod --noEmit` mit dem tsc aus dem Projekt rootwork → Ausgang 0, keine Meldung; die Typprüfung von `claude plugin validate` fand vorher einen Typfehler in `mod/hooks/beispieldaten.ts`, der behoben ist
- 5: offen — validate und test sind grün, und `mod/tests/fenster.test.tsx` prüft den Text des Fensters auf verbotene Wörter (Test grün); die App hat den Mod nach dem Zugende geladen und meldet keinen Ladefehler; es fehlt das Ansehen in der Desktop-App mit Bildschirmfoto, denn das Aussehen sieht nur der Owner
- 6: erfüllt — `docs/liste-anzeigen-und-knoepfe.md` (elf Abschnitte: Leiste, Statuszeile, Fenster, Live, Rechner, Hinweise, Einstellungen, Zugangs-Profile, Harness, Fragen an das Backend, was fehlt); die genannten Befehle der Werkbank (Programme measure.mjs, update-cli.mjs, accounts.mjs, importer cli.mjs, repo-status.js und weitere) wurden am 18.12.2026 als vorhandene Dateien geprüft
- 7: offen — Commit `bd6ef8f` und Bericht an die Elternsitzung sind erledigt; die Karte schließt erst, wenn Schritt 2 und 5 erledigt sind
- Problem: Die Backend-Sitzung bekommt die Liste, die ihr fehlte: `docs/liste-anzeigen-und-knoepfe.md` nennt je Anzeige und Knopf Text, Herkunft und Befehl und markiert jede Lücke ausdrücklich; das Bild für den Owner fehlt noch, bis er den Mod in der Desktop-App sieht
- Intent: Der Owner legt zuerst optisch fest: `docs/klaerung.md` hält seine fünf Entscheidungen mit Wortlaut fest, und `docs/liste-anzeigen-und-knoepfe.md` gibt genau diese als Bauauftrag weiter; was nur abgeleitet ist, steht als „abgeleitet“ gekennzeichnet in der Klärung
- Goal: Teil drei (Liste im Repo) erfüllt: `docs/liste-anzeigen-und-knoepfe.md`; Teil zwei (Mod mit Beispieldaten) gebaut und geprüft, `claude plugin test mod` → „21 pass“, aber noch nicht in der Desktop-App gesehen; Teil eins (mit dem Owner geklärt) zu fünf Fragen erfüllt, neun Punkte offen (`docs/klaerung.md`)
- Scope: Der Weg blieb im Rahmen: kein Backend (`mod/hooks/beispieldaten.ts` hält nur Beispielwerte, `mod/hooks/register.tsx` startet keinen Prozess), alter Harness, Rootwork und main von rootwork-mod unberührt, genau ein Push (Commit `ef3cd06`, der erste Stand des neuen Repos) und der jetzige Commit `bd6ef8f` liegt nur lokal
Offen: DEINE HANDLUNG: den Mod in der Desktop-App freischalten (die App fragt am Ende des Zuges „Turn on the mods Claude writes in this session?“) und den Prototyp ansehen; DEINE ENTSCHEIDUNG: die neun offenen Punkte in `docs/klaerung.md`, Empfehlung: alle wie eingebaut lassen, nur bei „Aktualisierung“ die Wahl „Automatisch“ streichen, weil der Harness kein stilles Selbst-Update kennt; ICH: nach deinem Ansehen und deinen Antworten den Prototyp anpassen, den Schritt 2 und 5 schließen und die Karte abschließen (geht jetzt nicht, weil ich nicht sehen kann, was du in der App siehst)

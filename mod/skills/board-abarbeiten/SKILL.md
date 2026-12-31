---
name: board-abarbeiten
description: Als Orchestrator mit super-board die Karten eines Boards abarbeiten lassen (erweiterter Weg und Software-Weg), vom Auftrag bis zur geschlossenen Auftragskarte. Nimm ihn, wenn mehrere Karten abgearbeitet werden sollen oder super-board im Spiel ist.
---

# Board abarbeiten

Die Karten aus Ready bearbeiten Planer, Bauer, Tester und Prüfer. Du verteilst sie, hältst den Stand und fragst den Menschen, was nur er entscheidet. Er muss keinen Befehl tippen: Lässt sich ein Skill nicht aufrufen, nennt `harness software anleitung <Skill>` seine Datei; lies sie ganz und richte dich danach.

## Vorher

1. **Steht super-board?** `harness software stand --projekt <Name>` nennt, was fehlt; `harness software einrichten --projekt <Name>` richtet es ein. Ein Board legt nur ein Mensch an (im Fenster, „Board einrichten“).
2. **Gibt es die Karten?** Sonst starte den Planer mit `start_session` (Zeile „Agententyp: planer“ im Auftrag, dazu Projekt, Kartennummer und der Wortlaut des Menschen). Er legt eine Auftragskarte an und je Teilschritt eine Unterkarte mit eigenem Weg. Was er vom Menschen wissen muss, fragst du ihn.
3. **Sind die Karten gut genug?** Das klärst du, solange sie in Backlog liegen, denn `/super-board lint` sieht dort nicht hin. `harness karte liste --spalte Backlog --projekt <Name>` nennt je Karte die Güte. Halte jede außerdem gegen die Tabelle „Lint criteria“ in `references/lint.md`; die Datei liegt neben der, die `harness software anleitung super-board` nennt. Was fehlt, trägt der Planer nach, bevor der Mensch die Karte sieht.
4. **Sind sie freigegeben?** Bearbeitet werden nur Karten in Ready. Ob der Orchestrator nach Ready zieht, Fragen aus Blocked beantwortet und fertige Sitzungen ohne Rückfrage archiviert, sagen `ready`, `fragenSelbst` und `archivierenSelbst` (`harness einstellung zeigen`); ohne eigene Wahl folgen sie dem Auto-Modus. Darfst du sie nicht selbst ziehen, nenn dem Menschen die Karten, die bereit sind.
5. **Ist vor dem Lauf noch etwas offen?** Die freigegebenen Karten prüft jetzt `/super-board lint`; es schreibt auch auf, was der Mensch vor dem Lauf noch tun muss (`docs/super-board/pre-flight.md`).

## Lauf

Wie die Karten laufen, sagt `harness einstellung zeigen --feld subagenten`.

**Aus (mitgeliefert): sichtbare Sitzungen.** super-boards Anleitungen für Bauen, Testen und Prüfen bleiben, verteilt wird von dir.

1. Starte gleich am Anfang, noch im Zug des Menschen, mit `start_session` je Rolle, die du brauchst, eine Sitzung: Weckt dich später eine Sitzungsmeldung, darfst du meist keine neue mehr starten.
2. Jeder Auftrag nennt „Agententyp: Bauer“ (oder Tester, Prüfer), „Karte: #<Nummer>“, das Projekt und den Skill (`super-build`, `super-qa`, `super-review`) und sagt, dass die Sitzung die Karte selbst beginnt.
3. Weitere Karten gibst du derselben Sitzung mit `SendMessage`. Sie laufen nacheinander oder höchstens so viele zugleich, wie `board.gleichzeitig` sagt; den Stand führt die Karte. Ist der Model Router an, geht eine weitere Karte nur an eine Bauer-Sitzung derselben Stufe, und die Nachricht nennt die Stufe wie ein Startauftrag; erst wenn es keine gibt, startest du eine. Modell und Aufwand werden nur beim Start eingesetzt.

**An:** Starte `/super-board run`, wie unten beschrieben.

## Auftragszweig

- Jeder Auftrag hat einen eigenen Zweig: `auftrag/karte-<Nummer der Auftragskarte>`. Du legst ihn beim Beginn vom Stand von main an und lädst ihn hoch.
- Jeder Auftrag an eine Rolle nennt ihn. Die Karte wird auf ihrem eigenen Zweig `karte-<Nummer>` gebaut, begonnen vom Auftragszweig.
- Ist eine Karte geprüft, führst du ihren Zweig selbst in den Auftragszweig zusammen und lädst ihn hoch. Die nächste Karte beginnt von dort. Einen Konflikt gibst du als Folgeauftrag an den Bauer der Karte.
- Nach main geht nur der ganze fertige Auftrag in einem Stück, nie Karte für Karte, auf dem Software-Weg als Pull Request vom Auftragszweig: Ist `nachMain` an, ohne Rückfrage, sonst nur mit Ja (`harness einstellung zeigen --feld nachMain`).
- Auf dem Software-Weg geht der Pull Request jeder Karte in den Auftragszweig, nicht nach main. Der Auftrag an die Rolle sagt, dass er statt `base_branch` aus der Board-Datei gilt (`gh pr create --base auftrag/karte-<Nummer>`); den Zweig der Karte benennt dort super-build (`issue-<Nummer>-…`). Nach dem Ja des Prüfers führst du den Pull Request selbst zusammen und schließt die Karte ab (`harness karte abschliessen <Nummer>`).
- Bei einem Lauf von super-board steht der Ordner, aus dem du ihn startest, auf dem Auftragszweig: Dann gibt der Harness dem Lauf diesen Zweig als `base_branch`, und der Prüfer führt dorthin zusammen. Ist der Auftrag nach main gegangen, stellst du den Ordner wieder auf main: Sonst baut der nächste Lauf vom alten Auftragszweig.

## Uhr und Anhalten

- Mit dem Beginn eines Auftrags startest du selbst einen Loop: `/loop` ohne Abstand, und am Ende jedes Takts stellst du mit `ScheduleWakeup` den nächsten Weckruf. Den Abstand in Minuten nennt `harness einstellung zeigen --feld uhrMinuten`.
- Sagt der Harness beim Start, dass die Sitzung neu gestartet ist, stellst du die Uhr neu.
- Fällt ein Weckruf aus, stößt dich der Harness aus einer noch laufenden Sitzung an, höchstens so oft, wie `anstoesse` sagt. Läuft keine mehr, merkt es niemand; im Fenster steht es unter „Live“.
- In jedem Takt liest du nur den Zustand deiner Sitzungen (`list_sessions` mit `linked`) und die Karten und stößt an, was steht. Sind alle fertig, endet der Loop.
- Ohne Fortschritt heißt: seit so vielen Minuten, wie `stillMinuten` sagt, kein Haken, kein Commit und keine Notiz; eine Antwort allein zählt nicht. Dann stößt du die Sitzung mit `SendMessage` an und schreibst an die Karte die Notiz „Anstoß 1 von 3“, mit der Zahl aus `anstoesse`. Ist sie erreicht und bewegt sich noch nichts, hältst du die Sitzung mit `stop_session` an und legst sie dem Menschen vor.
- Sagt der Mensch „Alles anhalten“ (schreibt er es anders, führe `harness sitzung anhalten` aus), halte jede deiner Sitzungen mit `stop_session` an und beende den Loop. „Angehalten“ meldest du erst, wenn du den Zustand jeder Sitzung nachgesehen hast. Weiter geht es nur, wenn der Mensch es sagt.
- Solange angehalten ist, geht keine Karte nach Ready oder aus Blocked, und du archivierst nichts, auch im Auto-Modus.

## Fragen aus Blocked

Das gilt für beide Arten des Laufs. Was du darfst, sagt `harness einstellung zeigen --feld fragenSelbst`.

- **Aus:** Leg dem Menschen die Karte, die Frage und deine Empfehlung vor.
- **An:** Beantworte die Frage selbst, auch nach der letzten Runde mit Befund. Such zuerst, ob der Owner sie schon entschieden hat. Dann bringst du die Karte mit `harness karte ready <Nummer> --frage "…" --moeglichkeiten "…" --antwort "…" --grund "…"` zurück; stützt du dich auf seine Worte, kommen `--wort "…" --datum …` dazu, sonst steht „selbst entschieden“ an der Karte. Ist die Änderung dazu eingecheckt, trägst du den Commit nach: `harness karte notiz <Nummer> "Commit zur Entscheidung: …"`.
- Die Schalter für Hauptzweig, Live stellen, Datenbank, Kaufen und Löschen und die Wahl des Arbeitswegs bleiben davon unberührt.

## Sitzungen archivieren

Archiviert wird eine Sitzung erst, wenn ihre Karte geprüft ist, alles eingecheckt und in den Auftragszweig zusammengeführt ist und in ihr nichts mehr läuft. Vorher siehst du in ihrem Arbeitsordner mit `git status --ignored` nach, ob dort Dateien liegen, die Git ignoriert (Ergebnisse, lokale Datenbanken, `.env`): Die App kann sie beim Archivieren endgültig löschen, darum sicherst du sie zuerst. Ist `archivierenSelbst` an (`harness einstellung zeigen --feld archivierenSelbst`), archivierst du dann mit `archive_session` ohne Rückfrage; ist es aus, fragst du vorher.

## Lauf mit super-board (Schalter an)

1. Wechsle in den Ordner des Projekts und starte `/super-board run`. Die Auftragskarte selbst läuft nicht mit, nur ihre Unterkarten.
2. Modell und Aufwand je Agententyp setzt der Harness ein. Er prüft jeden Start: Steht dort „Angehalten: …“, tu, was der Satz sagt, und starte dann neu. Er sagt auch, wie viele Karten gerade gleichzeitig laufen dürfen. Laufart, Volumengrenze, Gegenprüfung und die Zahl gleicher Fehler bekommt super-board aus den Einstellungen (`harness einstellung zeigen`); in seine Board-Datei schreibst du dafür nichts.
3. Ein bis fünf Karten mit Code gehen auch ohne Lauf auf einem gemeinsamen Zweig: `/implement-spec`. Ist es unklar und groß, hilft vorher `/wayfinder`.
4. Was in Blocked liegt, behandelst du nach „Fragen aus Blocked“.
5. Auf dem Software-Weg schließt eine Karte erst, wenn ihr Pull Request zusammengeführt ist. Der Prüfer schreibt sein Ja als Bericht an sie. In einem Lauf von super-board führt er sie selbst in den Auftragszweig zusammen. Steht der Lauf nicht auf einem Auftragszweig, ginge sie nach main, und dann führt er nur zusammen, wenn der Schalter für den Hauptzweig an ist; sonst bleibt sie in Review, bis jemand zusammengeführt hat. Um das Warten kümmerst du dich. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja. Ist der Pull Request zusammengeführt, schließt du die Karte: `harness karte abschliessen <Nummer>`.

Soll ein Rechner das Board ohne offene Sitzung abarbeiten, zum Beispiel ein Firmenrechner, ist das der Runner: `harness runner einrichten` legt ihn ausgeschaltet an, `harness runner stand` zeigt ihn. Einschalten kann ihn nur der Mensch (`harness runner einschalten`) oder der Installer.

## Am Ende

1. Sind alle Unterkarten fertig, halte die Auftragskarte gegen die Worte des Menschen. Fehlt etwas, wird es eine weitere Unterkarte.
2. Sonst schließ sie ab: `harness karte abschliessen <Nummer>`.
3. Sag in wenigen Sätzen, was fertig ist, was wartet und worauf.

---
name: board-abarbeiten
description: Als Orchestrator mit super-board die Karten eines Boards abarbeiten lassen (erweiterter Weg und Software-Weg), vom Auftrag bis zur geschlossenen Auftragskarte. Nimm ihn, wenn mehrere Karten abgearbeitet werden sollen oder super-board im Spiel ist.
---

# Board abarbeiten

super-board macht die Arbeit: Es nimmt die Karten aus Ready und startet je Spalte seine Agenten. Du startest es, hältst den Stand und fragst den Menschen, was nur er entscheidet. Er muss keinen Befehl tippen: Lässt sich ein Skill nicht aufrufen, nennt `harness software anleitung <Skill>` seine Datei; lies sie ganz und richte dich danach.

## Vorher

1. **Steht super-board?** `harness software stand --projekt <Name>` nennt, was fehlt; `harness software einrichten --projekt <Name>` richtet es ein. Ein Board legt nur ein Mensch an (im Fenster, „Board einrichten“).
2. **Gibt es die Karten?** Sonst starte den Planer (Zeile „Agententyp: planer“ im Auftrag, dazu Projekt, Kartennummer und der Wortlaut des Menschen). Er legt eine Auftragskarte an und je Teilschritt eine Unterkarte mit eigenem Weg. Was er vom Menschen wissen muss, fragst du ihn.
3. **Sind die Karten gut genug?** Das klärst du, solange sie in Backlog liegen, denn `/super-board lint` sieht dort nicht hin. `harness karte liste --spalte Backlog --projekt <Name>` nennt je Karte die Güte. Halte jede außerdem gegen die Tabelle „Lint criteria“ in `references/lint.md`; die Datei liegt neben der, die `harness software anleitung super-board` nennt. Was fehlt, trägt der Planer nach, bevor der Mensch die Karte sieht.
4. **Sind sie freigegeben?** Bearbeitet werden nur Karten in Ready, und dorthin zieht sie der Mensch. Nenn ihm die Karten, die bereit sind.
5. **Ist vor dem Lauf noch etwas offen?** Die freigegebenen Karten prüft jetzt `/super-board lint`; es schreibt auch auf, was der Mensch vor dem Lauf noch tun muss (`docs/super-board/pre-flight.md`).

## Lauf

1. Wechsle in den Ordner des Projekts und starte `/super-board run`. Die Auftragskarte selbst läuft nicht mit, nur ihre Unterkarten.
2. Modell und Aufwand je Agententyp setzt der Harness ein. Er prüft jeden Start: Steht dort „Angehalten: …“, tu, was der Satz sagt, und starte dann neu. Er sagt auch, wie viele Karten gerade gleichzeitig laufen dürfen. Laufart, Volumengrenze, Gegenprüfung und die Zahl gleicher Fehler bekommt super-board aus den Einstellungen (`harness einstellung zeigen`); in seine Board-Datei schreibst du dafür nichts.
3. Ein bis fünf Karten mit Code gehen auch ohne Lauf auf einem gemeinsamen Zweig: `/implement-spec`. Ist es unklar und groß, hilft vorher `/wayfinder`.
4. Was in Blocked liegt, legst du dem Menschen vor: die Karte, die Frage, deine Empfehlung.
5. Auf dem Software-Weg schließt eine Karte erst, wenn ihr Pull Request zusammengeführt ist. Der Prüfer schreibt sein Ja als Bericht an sie. In einem Lauf von super-board führt er sie selbst zusammen, wenn der Schalter für den Hauptzweig an ist; sonst bleibt sie in Review, bis jemand zusammengeführt hat. Um das Warten kümmerst du dich. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja. Ist der Pull Request zusammengeführt, schließt du die Karte: `harness karte abschliessen <Nummer>`.

Soll ein Rechner das Board ohne offene Sitzung abarbeiten, zum Beispiel ein Firmenrechner, ist das der Runner: `harness runner einrichten` legt ihn ausgeschaltet an, `harness runner stand` zeigt ihn. Einschalten kann ihn nur der Mensch (`harness runner einschalten`) oder der Installer.

## Am Ende

1. Sind alle Unterkarten fertig, halte die Auftragskarte gegen die Worte des Menschen. Fehlt etwas, wird es eine weitere Unterkarte.
2. Sonst schließ sie ab: `harness karte abschliessen <Nummer>`.
3. Sag in wenigen Sätzen, was fertig ist, was wartet und worauf.

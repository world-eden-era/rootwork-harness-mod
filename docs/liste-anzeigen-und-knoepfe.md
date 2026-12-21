# Liste der Anzeigen und Knöpfe: was das Fenster zeigt und was beim Klick läuft

**Wofür:** Je Anzeige die Quelle, je Knopf und Feld der Befehl. Die Wörter stehen in `mod/hooks/woerter.ts`, die Form der Daten in `mod/types/index.d.ts`, Beispieldaten nur in `mod/tests/beispiel.ts`.

## 1. So kommt alles in das Fenster

- **Befehle:** Der Mod startet `node <Plugin>/core/cli.mjs <bereich> <befehl> --sitzung <Kennung> --json` mit `ROOTWORK_HARNESS_FENSTER=1` (`mod/hooks/harness.ts`); er gilt damit als Mensch.
- **Lesen:** `fenster lokal` (ohne Netz, beim Start, nach jeder Antwort und nach jeder Änderung; mit `--mit-import` nur im Reiter „Harness“) `fenster karten` (beim Öffnen, nach eigener Änderung und im Takt `live.taktSekunden`, solange das Fenster offen ist) und `fenster board --projekt <Projekt>` samt, auf dem Software-Weg, `fenster zweige --projekt <Projekt>` (nur wenn der Abschnitt „Board“ zu sehen ist).
- **Warten:** Beim Zeichnen wird nie gelesen. Der alte Stand bleibt stehen, bis der neue da ist.
- **Rückmeldung:** Der Satz des Befehls steht oben im Fenster, auch bei einem Fehler. Antwortet ein Befehl nicht (`fristen.befehlSek`, für lange `fristen.langSek`, für das Einrichten von super-board `fristen.softwareSek`; mehr als zehn Minuten lässt die App keinen Aufruf laufen), schreibt das Fenster den Satz selbst.
- **Fehlende Teile:** Fehlt dem Harness ein Bereich, nennt ihn ein Satz oben; der Rest steht trotzdem da. Läuft noch der alte Harness, sagt das Fenster es und nennt den Befehl zum Umstellen, so wie er im eigenen Terminal läuft (`umstellen`).

## 2. Leiste über dem Eingabefeld und Statuszeile

| Anzeige oder Knopf | Quelle (`fenster lokal`, wenn nicht anders genannt) | Beim Klick |
| --- | --- | --- |
| Name, Version | `fassung.installiert` | nichts |
| Sitzungstyp | `sitzungen`, die eigene (`agententyp`) | nichts |
| Arbeitsweg | geltender Wert für die Sitzung (Sitzung, Projekt, Harness) | nichts |
| Modell und Aufwand | was die Sitzung wirklich benutzt hat (`turn.step`); vor der ersten Antwort das Eingestellte | nichts |
| Karte | `karte`; der Titel auch aus `fenster karten` | nichts |
| Warnzeichen | `hinweise` und `speicher` unter `untergrenzeGb` | öffnet das Fenster |
| Knopf „Mod“ | | öffnet das Fenster frisch; ging es nicht, sagt eine Meldung warum |
| Statuszeile unten | `repo` (Name, Zweig, ungesichert) | nichts |

Derselbe Haken an `turn.step` setzt Modell und Aufwand der eigenen Sitzung ein, wenn für die Ebene „Sitzung“ etwas eingestellt ist oder `modellEinsetzen` auf „alle“ steht; „aus“ setzt nie etwas ein.

## 3. Kopfstreifen (drei Kacheln)

| Anzeige oder Knopf | Quelle | Beim Klick |
| --- | --- | --- |
| Arbeitsspeicher | `speicher`, `werte.untergrenzeGb` | Wahl „Untergrenze“: `einstellung setzen --feld untergrenzeGb --wert <2 bis 4> --ebene harness` |
| Harness, Version | `fassung` (neue Fassung oder Fehlergrund) | „Aktualisieren“: `aktualisierung jetzt` |
| Hinweise, Repo und Zweig | `hinweise`, `repo` | „Jetzt sichern“: `repo sichern`, der Auftragstext geht an die Sitzung (nichts wird hochgeladen) |
| | | „Ordner zeigen“ (nur bei Fremdmaterial): `fenster ordner`, öffnet den Ordner im Dateimanager, löscht nichts |

## 4. Reiter „Live“

| Anzeige oder Knopf | Quelle | Beim Klick |
| --- | --- | --- |
| Karte in Arbeit: Nummer, Titel, Plan als Kästchen, Zahl der Kommentare, Agententyp, Weg, Projekt | `fenster karten` | nichts |
| „keine Meldung seit …“ | `zuletzt` der Karte älter als `live.stillMinuten` | nichts |
| „Karte in Rootwork öffnen“ oder „Karte in der Roadmap öffnen“ (nie beide) | verbunden ist Rootwork, wenn das geltende Profil des Projekts den Zugang Rootwork mit Adresse hat | öffnet in der Claude-App (Abschnitt 8) |

## 5. Reiter „Einstellungen“

Jede Wahl läuft als `einstellung setzen --feld <Feld> --wert <Wert> --ebene <harness|projekt|sitzung>` (mit `--projekt` oder `--sitzung`); „von oben“ ist `--von-oben`.

| Abschnitt | Felder | Ebene |
| --- | --- | --- |
| Allgemein | `arbeitsweg`, `profil`, `hinweise.dateien`, `hinweise.minuten`, `anmeldungWarnTage` | die ersten zwei je Ebene, die Zahlen nur Harness |
| Zugänge im Profil | Zustand je Zugang; „Anmelden“: `konto login` | je Ebene |
| Board | `ready`, `readyAus`, `zweigeHochladen`; `board.zustaendige`, `board.gleichzeitig`, `board.runden` | die ersten drei je Ebene, die übrigen nur Harness |
| Agententypen | `agenten.<typ>.modell`, `agenten.<typ>.aufwand` | je Ebene; ein gesperrtes oder fehlendes Modell ändert nichts und sagt warum |
| Sperren | `sperren.<name>` mit „Aus“, „Hinweis“, „Sperre“; wer eine der vier abschwächt, drückt ein zweites Mal | nur Harness |

Solange das Projekt kein Board hat, steht im Abschnitt „Board“ dazu die Zeile mit dem Knopf „Board einrichten“: `karte board --projekt <Projekt>`. Ein Repo legt der Harness nie an; fehlt es, sagt das der Befehl.

Gilt für das Projekt der Software-Weg, steht bei „Zweig je Karte hochladen“, ob beim Hochladen von selbst Prüfläufe auf GitHub starten (`fenster zweige`, aus `software stand`).

Wird für ein Projekt oder eine Sitzung der Software-Weg gewählt, läuft danach `software einrichten --projekt <Projekt>`.

## 6. Reiter „Profile“

| Knopf oder Feld | Befehl |
| --- | --- |
| „Neues Profil“ | `profil anlegen <Name>` |
| „Umbenennen“ | `profil umbenennen <id> <Name>` |
| „Löschen“, „Ja, löschen“ | `profil loeschen <id>` (nicht, solange es irgendwo gilt) |
| „Ändern“: Konto, Adresse, Zugang hinzufügen, „Entfernen“ | `profil dienst <id> <Dienst> [--konto K \| --adresse URL \| --entfernen]` |
| „Anmelden“ | `konto login <Dienst> --konto <Konto>` (ohne Konto `--profil <id>`); was zu tun ist, steht oben |

Die Zugänge zur Wahl, ihre Konten und die nicht wählbaren mit Grund liefert `fenster lokal` (`zugaenge`, `nichtWaehlbar`). Nie steht ein Schlüssel oder Token im Fenster.

## 7. Reiter „Harness“

| Knopf oder Feld | Befehl |
| --- | --- |
| Schalter „Automatisch aktualisieren“ | `einstellung setzen --feld aktualisierung --wert <…> --ebene harness` |
| „Aktualisieren“ | `aktualisierung jetzt` |
| „In Rootwork öffnen“ oder „Roadmap öffnen“ | Abschnitt 8, beim Projekt der Sitzung (Adresse der Roadmap: `roadmap stand`, von Rootwork: Profil) |
| Importieren, „Vorschau“ | `import vorschau --projekt <Name>` oder `--pfad <Pfad>`; legt nichts an |
| „Importieren“ | `import ausfuehren …`; Karten ohne Phase gibt der Mod der Sitzung zum Einsortieren (`import stand`, `import einsortieren`) |
| „Weitermachen“, nur nach einem unterbrochenen Import | noch einmal `import ausfuehren …`; nichts wird doppelt angelegt |
| Knopf im Ergebnis | öffnet das importierte Projekt |

## 8. Öffnen in der App, direkt beim Projekt

Owner 21.12.2026: „lieber intern“, „es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“. Darum sind es Knöpfe (`mod/hooks/oeffnen.ts`); ein Link öffnet immer im Browser außerhalb der App.

| Fall | Was beim Klick passiert |
| --- | --- |
| Ohne Rootwork | Der Mod schreibt `{ projekt, karte?, am }` in `data/users/<Kennung>/projektwahl` der Roadmap-Seite und öffnet sie in der Artefakt-Ansicht; die Seite wählt das Projekt (`PROJEKT_WAHL` in `roadmap-vorlage/sammeln.mjs`) |
| Karte mit Rootwork | `<Rootwork>#/projects?karte=<id>` im Browser-Fenster der App |
| Projekt mit Rootwork | `<Rootwork>#/projects?projekt=<Name>` im Browser-Fenster der App |

Nach dem Öffnen schließt der Mod sein Fenster und holt die Ansicht nach vorne; der Knopf „Mod“ bringt es zurück. Schlägt das Öffnen fehl, bleibt das Fenster stehen.

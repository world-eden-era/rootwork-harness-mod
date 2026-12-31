# Liste der Anzeigen und Knöpfe: was das Fenster zeigt und was beim Klick läuft

**Wofür:** Je Anzeige die Quelle, je Knopf und Feld der Befehl. Die Wörter stehen in `mod/hooks/woerter.ts`, die Form der Daten in `mod/types/index.d.ts`, Beispieldaten nur in `mod/tests/beispiel.ts`.

## 1. So kommt alles in das Fenster

- **Befehle:** Der Mod startet `node <Plugin>/core/cli.mjs <bereich> <befehl> --sitzung <Kennung> --json` mit `ROOTWORK_HARNESS_FENSTER=1` (`mod/hooks/harness.ts`); er gilt damit als Mensch.
- **Lesen:** `fenster lokal` (ohne Netz, beim Start, nach jeder Antwort und nach jeder Änderung; mit `--mit-import` nur im Reiter „Harness“) `fenster karten` (beim Öffnen, nach eigener Änderung und im Takt `live.taktSekunden`, solange das Fenster offen ist) und `fenster board --projekt <Projekt>` samt, auf dem Software-Weg, `fenster zweige --projekt <Projekt>` (nur wenn der Abschnitt „Board“ zu sehen ist).
- **Warten:** Beim Zeichnen wird nie gelesen. Der alte Stand bleibt stehen, bis der neue da ist.
- **Rückmeldung:** Der Satz des Befehls steht oben im Fenster, auch bei einem Fehler. Antwortet ein Befehl nicht (`fristen.befehlSek`, für lange `fristen.langSek`, für das Einrichten von super-board `fristen.softwareSek`; mehr als zehn Minuten lässt die App keinen Aufruf laufen), schreibt das Fenster den Satz selbst.
- **Fehlende Teile:** Fehlt dem Harness ein Bereich, nennt ihn ein Satz oben; der Rest steht trotzdem da. Läuft noch der alte Harness, sagt das Fenster es und nennt den Befehl zum Umstellen, so wie er im eigenen Terminal läuft (`umstellen`).

## 2. Leiste über dem Eingabefeld

Zwei flache Zeilen, rechts ausgerichtet: oben „Harness“, Hinweis und „Mod“, darunter der Rest. Sie brechen nie um; die Knöpfe haben auf der Desktop-App keinen eigenen Rahmen. Wird es eng, fallen oben Version und Name weg, unten Modell und Weg; erst danach kürzen sich Hinweis und Karte, und nur um ganze Wörter; bliebe so nur eine Nummer stehen, steht das erste Wort angefangen da. „Mod“ und der Sitzungstyp bleiben immer stehen.

| Platz | Anzeige oder Knopf | Quelle (`fenster lokal`, wenn nicht anders genannt) | Beim Klick |
| --- | --- | --- | --- |
| oben | „Harness“, Version klein daneben | `fassung.installiert` | nichts |
| oben | Hinweis mit seinem Grund; passen nicht alle, die wichtigsten und die Zahl der übrigen; nur, wenn es einen gibt | `hinweise`, `pruefung`, `speicher` unter `untergrenzeGb` | öffnet das Fenster dort, wo er im Wortlaut steht |
| oben, ganz rechts | Knopf „Mod“ | | öffnet das Fenster; ging es nicht, sagt eine Meldung warum |
| darunter | Sitzungstyp | `sitzungen`, die eigene (`agententyp`) | nichts |
| darunter | Arbeitsweg | das Etikett der Karte, sonst der geltende Wert (Sitzung, Projekt, Harness) | nichts |
| darunter | Modell und Aufwand | was die Sitzung wirklich benutzt hat (`turn.step`); vor der ersten Antwort nur, was der Harness wirklich einsetzt | nichts |
| darunter | Karte mit Nummer und Titel, ohne Zeichen und Art davor („🐛 [fix]“), nur wenn es eine gibt | `karte`; der Titel auch aus `fenster karten` | öffnet die Karte (Abschnitt 9) |
| am selben Platz | Hat die Sitzung selbst keine, aber ihre Agenten: deren Karte; bei mehreren „6 Karten“ | `kartenDerSitzung` | öffnet die eine Karte; bei mehreren das Fenster auf „Live“ |

Lässt sich der Stand nicht lesen, steht unten der Grund und oben der Knopf „Neu laden“. Derselbe Haken an `turn.step` setzt Modell und Aufwand der eigenen Sitzung ein, wenn für die Ebene „Sitzung“ etwas eingestellt ist oder `modellEinsetzen` auf „alle“ steht; „aus“ setzt nie etwas ein.

## 3. Kopf des Fensters, immer sichtbar

| Anzeige | Quelle | Knopf |
| --- | --- | --- |
| Arbeitsspeicher, frei | `speicher` | „Mindestens … GB“: führt zur Untergrenze in den Einstellungen |
| Harness, Version, „Aktuell, Stand …“ oder „Neu: …“ | `fassung` | „Aktualisieren“: `aktualisierung jetzt` |
| Repo und Zweig | `repo` | „Jetzt sichern“: `repo sichern`, der Auftrag geht an die Sitzung (nichts wird hochgeladen) |
| Art der Sitzung | `start.art` | „Ändern“: stellt die Startfrage noch einmal |

**Startfrage** (oben im Fenster, solange sie nicht beantwortet ist): „Was für eine Sitzung?“ mit „Neues Projekt“, „Bestehendes Projekt“, „Recherche“ und „Direkt“, dazu das Projekt oder der Name des neuen. „Übernehmen“: `sitzung art <neu|bestehend|recherche|direkt> [--projekt <Name>]`. Claude fragt dasselbe im Chat und trägt die Antwort mit demselben Befehl ein.

**Hinweise** (gelber Abschnitt darunter, nur wenn es welche gibt): jeder einmal im Wortlaut mit dem, was dagegen hilft.

| Hinweis | Knopf |
| --- | --- |
| Ungesicherte Arbeit | „Jetzt sichern“ |
| Fremdes im Benutzerordner | „Ordner öffnen“: `fenster ordner`, löscht nichts; „So lassen“: `repo so-lassen`, dann meldet er erst wieder, was dazukommt |
| Fehler der Selbstprüfung | „Ansehen“: Reiter „Harness“ |
| Alter Harness läuft noch, zu wenig Arbeitsspeicher | keiner; der Satz nennt den Befehl oder die Folge |

## 4. Reiter „Live“

| Anzeige oder Knopf | Quelle | Beim Klick |
| --- | --- | --- |
| Was der Sitzung zu ihrer Karte fehlt | `karte`, `hinweise` | „Karte öffnen“ |
| „Karten dieser Sitzung“: woran ihre Agenten arbeiten oder gearbeitet haben, soweit es unten nicht schon als Karte in Arbeit steht | `kartenDerSitzung` | „Öffnen“ (Abschnitt 9) |
| Je Projekt ein Block mit seinem Namen und der Zahl seiner Karten in Arbeit. Das Projekt der Sitzung ist oben angeheftet, auch ohne Karte in Arbeit, und beginnt aufgeklappt | `fenster karten`; das Projekt der Sitzung: `karte.projekt`, sonst `start.projekt`, sonst `projekt` | klappt das Projekt auf oder zu; gilt, bis die Sitzung endet |
| „Weitere Projekte“ mit ihrer Zahl und der ihrer Karten: eine Karte für alle anderen, nach Namen, zugeklappt; auch darin beginnt jedes Projekt zugeklappt. Hat die Sitzung kein Projekt, heißt sie „Projekte“ und beginnt aufgeklappt | `fenster karten` | klappt sie auf oder zu; gilt, bis die Sitzung endet |
| Karten in Arbeit eines aufgeklappten Projekts, nach Spalte: Nummer, Titel, wer arbeitet, Weg, Plan als Kästchen, Zahl der Kommentare | `fenster karten` | nichts |
| Lässt sich eine Karte oder ein ganzes Projekt nicht lesen: oben der Grund, und stehen bleibt, was vorher da war; ist vom Projekt der Sitzung keine Karte da, steht „nicht gelesen“ an seinem Kopf | `meldungen` und `unlesbar` aus `fenster karten` | nichts |
| „keine Meldung seit …“ | `zuletzt` der Karte älter als `stillMinuten` | nichts |
| „weitere zeigen“, je Projekt ab mehr als `live.hoechstens` Karten, ebenso bei mehr Projekten | `fenster karten` | zeigt mehr |
| Suche, ab insgesamt mehr als `live.hoechstens` Karten; klappt jedes Projekt mit Treffern auf | `fenster karten` | sucht über alle Projekte |
| „In Rootwork öffnen“ oder „In Roadmap öffnen“ (nie beide) | nach Rootwork, wenn das geltende Profil des Projekts den Zugang Rootwork mit Adresse hat und sein Board dort angebunden ist (`kartenInRootwork`) | Abschnitt 9 |

## 5. Reiter „Einstellungen“

Jede Wahl läuft als `einstellung setzen --feld <Feld> --wert <Wert> --ebene <harness|projekt|sitzung>` (mit `--projekt` oder `--sitzung`); „von oben“ ist `--von-oben`. Neben jedem Wert steht, woher er kommt.

| Abschnitt | Felder | Ebene |
| --- | --- | --- |
| Allgemein | `arbeitsweg`, `profil`; `hinweise.dateien`, `hinweise.minuten`, `anmeldungWarnTage`, `untergrenzeGb` | die ersten zwei je Ebene, die Zahlen nur Harness |
| Zugänge im Profil | Zustand je Zugang; „Anmelden“: `konto login` | je Ebene |
| Board | `ready`, `readyAus`, `zweigeHochladen`, `kartenInRootwork`; `board.zustaendige`, `board.gleichzeitig`, `board.runden` | die ersten vier je Ebene, die übrigen nur Harness |
| Agententypen | `agenten.<typ>.modell`, `agenten.<typ>.aufwand`, beim Bauer dazu `leicht` und `schwer`; `modellEinsetzen` | je Ebene, `modellEinsetzen` nur Harness; ein gesperrtes oder fehlendes Modell ändert nichts und sagt warum |
| Sperren | `sperren.<name>` mit „Aus“, „Hinweis“, „Sperre“; wer eine der vier abschwächt, die nach außen schützen, drückt ein zweites Mal | nur Harness |

- Solange das Projekt kein Board hat, steht im Abschnitt „Board“ der Knopf „Board einrichten“: `karte board --projekt <Projekt>`. Ein Repo legt der Harness nie an; fehlt es, sagt das der Befehl.
- Wird für ein Projekt oder eine Sitzung der erweiterte Weg oder der Software-Weg gewählt, läuft danach `software einrichten --projekt <Projekt>`.
- Auf dem Software-Weg steht bei „Zweige ohne Rückfrage hochladen“, ob beim Hochladen von selbst Prüfläufe auf GitHub starten (`fenster zweige`, aus `software stand`).
- Ist noch kein Projekt eingetragen, steht hier „Projekt eintragen“: `projekt eintragen --projekt <Name> [--ordner <Pfad>]`.

## 6. Reiter „Profile“

| Knopf oder Feld | Befehl |
| --- | --- |
| „Neues Profil“ | `profil anlegen <Name>` |
| „Umbenennen“ | `profil umbenennen <id> <Name>` |
| „Löschen“, „Ja, löschen“ | `profil loeschen <id>` (nicht, solange es irgendwo gilt) |
| „Ändern“: Konto, Adresse, „Zugang hinzufügen“, „Entfernen“ | `profil dienst <id> <Dienst> [--konto K \| --adresse URL \| --entfernen]` |
| „Anmelden“ | `konto login <Dienst> --konto <Konto>` (ohne Konto `--profil <id>`), danach `konto warten <Dienst>`; scheitert es, bleibt der Grund am Zugang stehen |
| „Vorhandene Anmeldungen“, „Profil daraus anlegen“ | `profil anlegen` und je Dienst `profil dienst` |
| „Weiteres Konto“, „Anlegen und anmelden“ | `konto login <Dienst> --neues-konto "<Name>" [--profil <id>]` |

Die Zugänge zur Wahl, ihre Konten und die nicht wählbaren mit Grund liefert `fenster lokal` (`zugaenge`, `nichtWaehlbar`). Nie steht ein Schlüssel oder Token im Fenster.

## 7. Reiter „Harness“

| Knopf oder Feld | Befehl |
| --- | --- |
| Selbstprüfung: je Punkt Fehler (rot) oder Hinweis (gelb) mit nächstem Schritt; „Jetzt prüfen“ | `rechner pruefen`; ist der nächste Schritt ein Befehl des Harness, führt ihn der Knopf aus, fehlt ihm eine Angabe, steht ihr Feld da |
| Schalter „Automatisch aktualisieren“ | `einstellung setzen --feld aktualisierung --wert <…> --ebene harness` |
| „In Rootwork öffnen“ oder „In Roadmap öffnen“ | Abschnitt 9, beim Projekt der Sitzung |
| Geteilte Roadmap, nur wenn ihre Adresse eingestellt ist | öffnet `roadmap.adresse`; nur sie braucht eine Anmeldung |
| „Projekt eintragen“ | `projekt eintragen` |

## 8. Importieren (Reiter „Harness“)

| Knopf oder Feld | Befehl |
| --- | --- |
| „Vorschau“ | `import vorschau --projekt <Name>` oder `--pfad <Pfad>`; legt nichts an |
| „Importieren“ | `import ausfuehren …` mit genau der Quelle der Vorschau; Karten ohne Phase gibt der Mod der Sitzung zum Einsortieren (`import stand`, `import einsortieren`), wenn das Projekt Projektphasen hat |
| „Weitermachen“, nur nach einem unterbrochenen Import | noch einmal `import ausfuehren --projekt <Name>`; die offene Quelle hat sich der Harness gemerkt, nichts wird doppelt angelegt. Auch nach dem Schließen des Fensters steht das Projekt weiter zur Wahl |
| Knopf im Ergebnis | öffnet das importierte Projekt |

## 9. Öffnen in der App, direkt beim Projekt

Owner 21.12.2026: „lieber intern“, „es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“; 24.12.2026: „Warum müssen wir uns dafür anmelden?“. Darum sind es Knöpfe (`mod/hooks/oeffnen.ts`), und alles geht im Browser-Fenster der App auf; ein Link öffnet immer im Browser außerhalb.

| Fall | Was beim Klick passiert |
| --- | --- |
| Ohne Rootwork | `roadmap zeigen [--projekt <Name>] [--karte <Nummer>]` schreibt die Ansicht frisch als Datei auf diesen Rechner; sie geht beim Projekt und bei der Karte auf und braucht keine Anmeldung |
| Karte mit Rootwork | `<Rootwork>#/projects?karte=<id>` |
| Projekt mit Rootwork | `<Rootwork>#/projects?projekt=<Name>` |

Nach dem Öffnen schließt der Mod sein Fenster und holt die Seite nach vorne; der Knopf „Mod“ bringt es zurück. Schlägt das Öffnen fehl, bleibt das Fenster stehen, und der Satz steht direkt unter dem gedrückten Knopf (`mod/hooks/oeffnung.tsx`); solange die Ansicht entsteht, steht dort, dass sie lädt. Gibt es den Knopf dann nicht mehr (die Karte ist fertig, oder ein anderer Reiter ist vorne), steht die Antwort oben im Fenster. Klickt der Mensch währenddessen auf eine andere Karte, geht die auf.

Die App lässt je Sitzung neun Reiter im Browser-Fenster zu. Sind alle belegt, fragt der Mod unter dem Knopf, welcher zugehen soll, und öffnet danach die Karte. Von selbst schließt er nie einen. Aus der Leiste über dem Eingabefeld geht dafür das Fenster auf, und die Frage steht ganz oben.

Ob ein Projekt schon importiert ist, spielt beim Öffnen keine Rolle: Was auf GitHub steht, kommt von dort. Die Projektdatei ergänzt nur, was GitHub nicht kennt. „Noch nicht importiert“ steht nur an einem Projekt, von dem auf GitHub noch keine Karte liegt.

## 10. Lange Listen

Mit hundert Projekten, Profilen, Sitzungen oder Meldungen bleibt jeder Reiter kurz (`mod/hooks/lange-listen.tsx`, geprüft in `mod/tests/skala.test.ts`):

| Wo | Was gilt |
| --- | --- |
| Listen | die ersten Einträge, darunter „… gezeigt“ und „weitere zeigen“ |
| Wahlfelder mit mehr als 60 Möglichkeiten | darüber eine Suche; das Gewählte steht immer da. Die App nimmt höchstens 64, vorher blieb das Fenster dann leer |
| Profile | zugeklappt, bis auf das geltende und das, an dem gerade etwas geändert wird; fehlt darin eine Anmeldung, steht das schon am zugeklappten Kopf |
| Karten von GitHub | höchstens acht Abfragen zugleich; das eigene Projekt bei jedem Takt, die anderen einmal je Takt für alle Fenster zusammen, ab zwölf Projekten seltener (fünf Sekunden je Projekt). Schreibt der Harness an einem Projekt, liest das nächste Fenster es neu; war ein Projekt nicht zu lesen, ist es nach einem Takt wieder dran, und ist der Grund bei einem behoben, werden alle mit demselben gleich gelesen |
| Texte der Roadmap | nur die, die sich auf GitHub geändert haben |

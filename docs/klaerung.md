# Klärung mit dem Owner: was das Plugin anzeigt und was jeder Knopf tut

Jede Antwort steht mit dem Wortlaut des Owners und dem Datum. Was die Sitzung daraus ableitet, ist als „abgeleitet“ gekennzeichnet und nicht sein Wort. Die Fragen stellte die Sitzung eine nach der anderen, jede mit Optionen, Empfehlung und Grund. Was noch nicht mit dem Owner geklärt ist, steht unten im Abschnitt „Offene Fragen“, jede mit der Empfehlung der Sitzung; der Owner sieht den Prototyp in der Desktop-App und entscheidet dort.

Vorlagen und Quellen: die Entscheidungen des Neubaus (`docs/packages/neubau-funktionsliste/entscheidungen.md` in der Werkbank, Punkte 5, 7, 13, 14, 16, 17, 19, 20, 22, 23, 25, 27, 28, 29, 33) und der alte Mod (`world-eden-era/rootwork-mod`, `mods/rootwork-mod/hooks/`).

## Befund zum alten Mod (gelesen, Stand main vom 09.12.2026)

- Leiste über dem Eingabefeld: „Rootwork Harness“, darunter klein und grau die Version, daneben ein Knopf, der das Seitenfenster öffnet. Owner 08.12.2026: „Mehr möchte ich da nicht.“ (`hooks/leiste.tsx`)
- Seitenfenster mit zwei aufklappbaren Abschnitten: „Arbeitspakete“ (Tabelle mit Zustand, Plan und Prüfpunkten als Kästchen, ein laufendes Paket blinkt blau) und „Einstellungen“ (Arbeitsweg, je wählbarem Prozess Anbieter, Modell und Stufe). (`hooks/fenster.tsx`, `hooks/abschnitte.ts`)
- Die Anzeige der Arbeitspakete hängt an den Dateien von Unlazy (`hooks/quelle.ts`, Ordner `.unlazy`); Unlazy kommt nicht in den Neubau (Entscheidung 27; Owner 17.12.2026: „Okay, wir lassen unlazy komplett raus.“).
- Übernommen in den Prototyp: Leiste, Gerüst der aufklappbaren Abschnitte, Kästchen mit Farben, Takt des Blinkens, Wörter-Datei. Nicht übernommen: alles, was an Unlazy hängt (`quelle.ts`, `abfrage.ts`, `wache.ts`, `beobachter.ts`, `arbeitspakete.tsx`, `paketinhalt.ts`, `positionen.ts`).

## Antworten des Owners

### 1. Was die Live-Anzeige zeigt (18.12.2026)

Frage: Was soll die Live-Anzeige im Neubau zeigen? Optionen: Karten in Arbeit mit Plan (Empfehlung) · Sitzungen mit Agententyp · Nur ein Punkt in der Leiste.

Antwort des Owners: „Karten in Arbeit mit Plan (Empfehlung)“

Gilt damit: Eine Liste der Karten, an denen gerade gearbeitet wird. Je Karte Titel, Weg, der Agententyp, der gerade daran arbeitet, und der Plan als Kästchen (grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen). Die Anzeige der Arbeitspakete des alten Mods fällt damit weg; die Karte tritt an die Stelle des Pakets (abgeleitet aus Entscheidung 27 und dem Beschluss zum Kartenmodell: das Issue ist die Karte samt Plan).

### 2. Wo der freie Arbeitsspeicher steht (18.12.2026)

Vorgeschichte: Der Owner hat die Anzeige des freien Arbeitsspeichers behalten (16.12.2026: das alte Dashboard „prüft, wie viel RAM uns so frei ist“, damit große Prozesse „nicht den kompletten Rechner zum Abschmieren bringen“; Entscheidung 7: nur die RAM-Prüfung bleibt).

Frage: Wo soll der Mod den freien Arbeitsspeicher zeigen? Optionen: Abschnitt „Rechner“ im Seitenfenster (Empfehlung) · In der Statuszeile · Nur als Warnung, wenn zu wenig frei ist.

Antwort des Owners: „Abschnitt „Rechner“ im Seitenfenster (Empfehlung)“

Gilt damit: Ein Abschnitt „Rechner“ mit freiem und gesamtem Arbeitsspeicher, einem Zustand (genug frei grün, zu wenig frei rot) und der Untergrenze. Dass die Untergrenze von 2 bis 4 GB wählbar ist und 4 GB die Vorgabe, ist die alte Einstellung des Harness (`overrides.freeRamFloorGb`, abgeleitet).

### 3. Wie die drei Ebenen aussehen (18.12.2026)

Vorgeschichte: Arbeitsweg, Zugangs-Profil und Modell samt Aufwand je Agententyp gelten auf drei Ebenen, Harness, Projekt, Sitzung (Entscheidung 16, 19, 29). Owner 17.12.2026: „Es wird immer aus der darüber Ebene gelesen und es ist trotzdem alles variabel für mich.“

Frage: Wie sollen die drei Ebenen im schmalen Seitenfenster aussehen? Optionen: Umschalter oben (Empfehlung) · Drei Abschnitte untereinander · Tabelle mit drei Spalten.

Antwort des Owners: „Umschalter oben (Empfehlung)“

Gilt damit: Oben „Gilt für: Harness | Projekt | Sitzung“, darunter jede Einstellung genau einmal für die gewählte Ebene. Ein leeres Feld heißt „von oben: …“ und zeigt klein und grau, was gilt und woher (abgeleitet aus der Erbregel).

### 4. Welches Projekt und welche Sitzung (18.12.2026)

Frage: Auf „Projekt“ und „Sitzung“ fehlt noch: Welches Projekt und welche Sitzung stellst du dort ein? Optionen: Wahlfeld mit Liste · Immer die, in der das Fenster offen ist.

Antwort des Owners: „A, aber mit B als Vorauswahl selbstverständlich! (befolgt doch erst so die erbregel oder nicht?) aufpassen claude!!! erster logik fehler glaube ich“

Gilt damit: Ein Wahlfeld mit der Liste, vorbelegt mit dem Projekt und der Sitzung des offenen Fensters. Die Sitzung des Wahlfeldes gehört zu ihrem Projekt, und die Erbkette läuft Sitzung, Projekt, Harness. Abgeleitet, nicht sein Wort: Das Wahlfeld „Sitzung“ zeigt eine flache Liste aller Sitzungen mit dem Projekt dahinter („Name · Projekt“); wer eine Sitzung wählt, wählt damit auch deren Projekt.

### 5. Was der Mod mit Zugangs-Profilen tun kann (18.12.2026)

Vorgeschichte: Ein Zugangs-Profil bündelt GitHub, Supabase, Claude und APIs (Owner 16.12.2026: „ein Profil … mit den GitHub und Superbase und Zugang und Claude und APIs“) und gilt je Ebene.

Frage: Was soll der Mod mit Zugangs-Profilen tun können? Optionen: Wählen, ansehen, Anmelden-Knopf · Nur wählen · Auch anlegen und löschen.

Antwort des Owners: „A+B oder? volle einstellunge oder nicht? nochmal als regel für dich: es dürfen doch keine einstellungen im code verschwinden dachte ich das ist doch deine feste regel oder nicht? wie soll ich den harness sonst bedienen“

Gilt damit: Die volle Verwaltung. Ein Profil wählen (je Ebene, in den Einstellungen), ansehen (je Dienst Konto und Zustand, nie ein Schlüssel oder Wert), anmelden (der Knopf startet den Anmeldeweg des Harness, zustimmen tut der Mensch im Browser), anlegen, ändern (je Dienst das Konto), umbenennen und löschen. Abgeleitet: Ein Profil, das auf einer Ebene noch gewählt ist, lässt sich nicht löschen; der Mod sagt, wo es noch gilt.

### 6. Aktualisierung automatisch (18.12.2026)

Vorgeschichte: Der Prototyp hat neben dem Knopf „Aktualisieren“ ein Wahlfeld „Aktualisierung: Automatisch | Nur auf Knopfdruck“. Die Sitzung wies darauf hin, dass der Harness heute kein stilles Selbst-Update kennt (Entscheidung F vom 14.10.2026, Kopf von `harness-core/self-update/update-cli.mjs`), und empfahl, „Automatisch“ zu streichen.

Antwort des Owners: „nein das bleibt auf jeden fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“ (Sprachdiktat; die Sitzung liest „<ls“ als „als“)

Gilt damit: Das Wahlfeld bleibt mit beiden Werten. Wer „Automatisch“ als Einstellung wählt, hat das Wort selbst gegeben; das Update ist dann nicht still. Abgeleitet, nicht sein Wort: Die Vorgabe bleibt „Nur auf Knopfdruck“ (Standardwert sicher, Regel „Alles einstellbar“ der Werkbank). Folge fürs Backend: Die Regel im Kopf von `update-cli.mjs`, nachgezogen werde erst auf das ausdrückliche Wort des Owners im Chat, gilt für die Einstellung „Automatisch“ nicht mehr; die Einstellung selbst ist das Wort.

### 7. Aufbau und Aussehen des Fensters (18.12.2026)

Vorgeschichte: Der Owner sah den ersten Prototyp in der Desktop-App. Er war funktional richtig, aber der Aufbau aus sechs aufklappbaren Abschnitten war „mainly Text mit so komischen Aufklappdingern“. Die Sitzung legte zwei Aufbauten vor: Reiter und Kopfstreifen (Empfehlung) oder alles untereinander als Karten.

Antwort des Owners (Wortlaut, 18.12.2026): „ist die Mod grafisch, also rein funktional, sieht es alles richtig aus. Nur grafisch gesehen ist das noch ganz furchtbar und unübersichtlich. Das ist halt mainly Text mit so komischen Aufklappdingern. Kriegt man das nicht in so ein richtig modernes Design? … Irgendwie sieht das grafisch hier alles sehr beschränkt aus. Und unübersichtlich.“ Gewählt im Fenster: „Reiter und Kopfstreifen (Empfehlung)“.

Gilt damit: Oben ein Kopfstreifen mit drei Kacheln (Arbeitsspeicher mit Zustand, Version mit Hinweis auf eine neuere, Hinweise mit Zahl und Repo), darunter vier Reiter: Live, Einstellungen, Profile, Harness. Es ist immer nur ein Reiter sichtbar, die Wahl bleibt in der Sitzung. Jede Einheit (Karte der Live-Anzeige, Karte eines Agententyps, Profil, Sperren, Arbeitsspeicher, Version, Automatik) steht in einem Rahmen mit abgerundeter Linie; die Warnungen stehen als Rahmen in der Farbe der Warnung unter dem Kopfstreifen. Die Abschnitte „Rechner“ und „Hinweise“ gibt es nicht mehr als eigene Abschnitte: der freie Arbeitsspeicher steht als Kachel oben, die Untergrenze (2 bis 4 GB, wählbar, Entscheidung zu „Rechner“ oben) als Rahmen im Reiter Einstellungen auf der Ebene Harness, die Hinweise als Kachel und als Warnrahmen. Der Schalter „Automatisch aktualisieren“ steht im Reiter Harness mit den Werten An und Aus (Entscheidung 6; „An“ ist der alte Wert „Automatisch“, „Aus“ der alte Wert „Nur auf Knopfdruck“).

Grenze, gemessen an den Typen des Mods: Die Oberfläche kennt Rahmen (Linienart, Farbe), Hintergrundfarbe, Abstände, Spalten und Schriftstärken, aber nur Farben aus dem Thema der App und keine eigene Schrift. Wie „modern“ das aussieht, entscheidet das Thema der App; ob die abgerundete Linie in der Desktop-App so gezeichnet wird, sieht nur der Owner dort (ungeprüft).

### 8. Rückmeldungen nach dem Ansehen der neuen Fassung (19.12.2026)

Vorgeschichte: Der Owner sah die Fassung mit Kopfstreifen und Reitern in der Desktop-App.

Antwort des Owners, erste Nachricht (Wortlaut, Sprachdiktat): „Ja, sieht auf jeden Fall wesentlich besser aus. Das Einzige, was mir nicht gefällt, sind diese komischen kleinen Aufklapppfeile. Ansonsten ist das erstmal okay, würde ich sagen. Das passt. Bis auf die Einstellungen, da würde ich sogar fast meinen, dass die Karten von den Agententypen, also allgemein diese Kartentypen von den Agenten jedenfalls, wenn genug Platz ist, könnten die nebeneinander stacken. Die ziehen sich aktuell irgendwie alle nur lang. Also so mit der Responsivität, so das könntest du nochmal prüfen, so wie die sich verschieben und sowas. Und auch nicht nur Karte auf GitHub öffnen, sondern auch gerne, falls das möglich ist, auf jeden Fall Karte auf rootwork öffnen oder wenn rootwork nicht verbunden ist, Karte auf Roadmap öffnen, weil auf GitHub arbeiten wir normalerweise nie, weißt du, eigentlich öffnen wir es ja in der Harness Roadmap oder wenn rootwork verbunden ist, halt in rootwork. Weil Unterschied zwischen Harness Roadmap und rootwork gibt es ja nicht. Deshalb ist das entweder oder, soweit ich mich jedenfalls erinnern kann. Das musst du nochmal prüfen.“

Antwort des Owners, zweite Nachricht (Wortlaut, Sprachdiktat; „Versal“ ist Vercel): „Zudem kann ich bei den Profilen auch keine Zugänge noch hinzufügen. Ist das gewollt? Also, was weiß ich jetzt zum Beispiel Canva oder Versal, wenn ich Lust habe, oder da gibt es ja zig Sachen, oder nicht? So Zugänge. Wie machen wir das denn? Die fehlen da ja auch noch alle. Wären ja dann auch in so einem Dropdown müssen die ja und bla bla bla. Und Projekte importieren würde ich mal gerne dann sehen, was passiert. Und warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht. Hatte ich ja gerade kritisiert, dass das bei dem anderen nicht auftaucht.“

Gilt damit, nach seinen Worten:

1. **Kein Zeiger mehr.** Die kleinen Pfeile vor dem Namen einer Karte der Live-Anzeige sind weg.
2. **Karten nebeneinander, wenn Platz ist.** Die Karten der Agententypen stehen nebeneinander, solange der Platz reicht, sonst untereinander; wie das Fenster seine Blöcke aufteilt, steht unter Antwort 9.
3. **Karte öffnen: Rootwork oder Roadmap, nie GitHub.** Geprüft an Entscheidung 8 („Anzeige ohne Rootwork als Artefakt, mit Rootwork in Rootwork; keine Kopie in der Projektdatei“) und an seinem Wort vom 18.12.2026 („wenn Rootwork vorhanden ist, halt da die Roadmaps bauen und so und am Stand halten und ansonsten das über die Harness Roadmap machen“): Es ist ein Entweder-oder, seine Erinnerung stimmt.
4. **Zugänge in einem Profil sind offen.** Auf „Ist das gewollt?“: Nein. Die vier festen Dienste GitHub, Supabase, Claude und APIs hatte die Sitzung aus seinem Beispiel vom 16.12.2026 fest eingebaut; das war eine Abkürzung und verstößt gegen „alles einstellbar“ (Regel der Werkbank, Owner 04.11.2026: „Keine Abkürzung, Claude. Niemals.“). Ein Profil nimmt jetzt jeden Zugang aus einem Katalog dazu (Auswahlfeld „Zugang hinzufügen“) und entfernt ihn wieder.
5. **Projekt importieren ist zu sehen.** Ein Ablauf in drei Schritten: Projekt wählen, Vorschau, bestätigen und Ergebnis (Empfehlung der früheren offenen Frage 4).
6. **Roadmap öffnen steht nicht mehr neben „Projekt importieren“.** Der Platz war falsch; nach der Regel „falscher Ort heißt verschieben, nie löschen“ steht der Link jetzt in einer eigenen Karte „Roadmap“, mit demselben Entweder-oder wie die Karte der Live-Anzeige.

Abgeleitet, nicht sein Wort (und darum unten als offene Frage): die Beschriftung der Knöpfe („Mehr anzeigen“, „Weniger anzeigen“, „Karte in Rootwork öffnen“, „Karte in der Roadmap öffnen“, „In Rootwork öffnen“, „Roadmap öffnen“), dass „Rootwork verbunden“ am Zugang Rootwork im geltenden Zugangs-Profil erkannt wird, der Ort der Karte „Roadmap“ im Reiter Harness, die Mindestbreiten der Karten und der Katalog der Zugänge.

### 9. Das Raster: wie das Fenster seine Blöcke aufteilt (19.12.2026)

Vorgeschichte: Der Owner sah die Fassung, in der die Karten der Agententypen in einer Reihe standen, die die Fläche umbrechen sollte.

Antwort des Owners (Wortlaut, Sprachdiktat): „Ja, genau. Und kannst du das Prinzip vielleicht mal so auf alle Sachen ein bisschen irgendwie anwenden? Also so zum Beispiel bei Sachen wie dem Arbeitsweg, bei so schmalen Sachen, das alleine zu stellen nach links, das ist totaler Schwachsinn. So, aber in so einem riesen Fenster wie Sperren, so eine lange Liste, vielleicht nochmal da drinne, das in eigene grau hinterlegte Felder nochmal zu legen, Löschschutz, Zugangswächter, Sperre. Sowas macht Sinn. So, kannst du bitte nochmal nach diesen Regeln das ganze Ding hier überarbeiten? Ich finde wirklich, dass das ja immer noch nicht gut aufgeteilt ist und ich weiß nicht, was irgendwie dein Problem ist, warum dir das so schwer fällt, ehrlich gesagt. Du hast doch sonst auch kein Problem, übersichtliche UIs und UXs zu bauen.“

Gilt damit, nach seinen Worten: Das Prinzip „nebeneinander, wenn Platz ist“ gilt für das ganze Fenster, nicht nur für die Agententypen. Ein schmaler Block steht nie allein links in einer ganzen Zeile, wenn daneben noch einer Platz hat. Eine lange Liste liegt in einer Karte, und darin steht jeder Eintrag als eigenes graues Feld.

Wie der Mod es umsetzt (das Raster, `mod/hooks/raster.tsx`; die Zahlen stehen in `mod/hooks/stil.ts`):

1. Das Fenster kennt seine Breite in Zellen (`bodyColumns`). Der Mod rechnet daraus selbst, wie viele Blöcke nebeneinander stehen und wie breit jeder ist, und verlässt sich nicht darauf, dass die Fläche Reihen von selbst umbricht.
2. Jeder Block nennt eine Mindestbreite. Die Zahl der Spalten ist, wie viele davon mit einer Zelle Lücke in die Breite passen, mindestens eine.
3. Die Blöcke verteilen sich gleichmäßig auf die nötigen Zeilen (fünf Blöcke bei drei Spalten stehen als drei und zwei, nie als drei, eins und eins), und jede Zeile füllt ihre ganze Breite, auch ein einzelner Block der letzten Zeile.
4. Ein Block darf eine ganze Zeile verlangen: jedes Profil (die Karten der Live-Anzeige klappen seit dem 21.12.2026 nicht mehr auf).
5. Zwei Arten von Blöcken: Eine **Karte** hat einen Rahmen und einen Titel (Kachel im Kopfstreifen, Karte der Live-Anzeige, Profil, Karte „Allgemein“, „Zugänge im Profil“, „Agententypen“, „Sperren“, „Aktualisierung“, „Roadmap“, „Projekt importieren“). Ein **Feld** liegt in einer Karte, ist grau hinterlegt und hat keinen Rahmen: eine Einstellung (Arbeitsweg, Zugangs-Profil, Untergrenze des Arbeitsspeichers), ein Zugang, ein Agententyp, eine Sperre, ein Eintrag der Vorschau beim Importieren.
6. Schmale Einzelwerte wohnen zusammen: Arbeitsweg, Zugangs-Profil und Untergrenze des Arbeitsspeichers stehen als drei Felder in einer Karte „Allgemein“ nebeneinander.

Mindestbreiten (Zellen): Kachel 22, Feld 30, Karte der Live-Anzeige 44, Umschalter der Ebene mit dem Wahlfeld daneben 36. Bei 100 Zellen Fensterbreite ergibt das: Kopfstreifen drei Kacheln in einer Zeile; „Allgemein“ drei Felder in einer Zeile; Agententypen und Sperren je drei und zwei Felder; Live zwei und zwei Karten; Zugänge eines Profils drei und drei. Bei 60 Zellen stehen die Felder untereinander, bei 140 Zellen die Felder der Agententypen und Sperren als drei und zwei mit breiteren Feldern.

Abgeleitet, nicht sein Wort (und darum unten als offene Frage): die Titel der Karten „Allgemein“, „Zugänge im Profil“ und „Aktualisierung“; dass jedes Profil eine Karte über die ganze Breite ist und seine Zugänge darin Felder sind; dass die Zugänge des geltenden Profils in den Einstellungen eine eigene Karte sind; die Mindestbreiten; das durchscheinende Grau der Felder.

### 10. Abstand, Knöpfe in den Kacheln und die Leiste über dem Chat (19.12.2026)

Antwort des Owners (Wortlaut, Sprachdiktat), auf die Frage, ob er die Fassung nach dem Raster angesehen hat: „Ja, ist nicht gut, mein Freund. Schrift ist sehr an den Rand geklatscht von den Karten. Also oben und unten auf jeden Fall. Das muss ein bisschen breiter. Ansonsten schon mal besser. Grundsätzlich passt das aber soweit. Du kannst weiterhin selbst an der Responsivität noch arbeiten und an der Qualität des Designs, was vielleicht Symbole, Funktionen von auf Sachen raufklicken betrifft. Zum Beispiel oben Hinweise, verstehe ich nicht, ne? Da steht zwar Hinweise, aber ja, super, was soll ich damit anfangen? Auch beim Arbeitsspeicher oben sollte man direkt die Grenze belegen können, das macht keinen Sinn. Ansonsten auch bei Harness oben sollte man direkt aktualisieren können. Also eigentlich oben bei den 3 Sachen jeweils noch ein Action-Button dazu, ne? Bei Hinweise, Harness und Arbeitsspeicher. Und genau, dann glaube ich, hatten wir auch nochmal gesprochen, was in die Topper über dem Chat soll, oder? Da hatte ich schon Sachen für festgelegt eigentlich, die fehlen auch noch. Meiner Meinung nach sollte da immer der Sitzungstyp stehen. Ja, was empfiehlst du da noch, was da Sinnvolles stehen könnte?“

Während der Arbeit dazu: „Also ich rede von diesen neuen grauen Karten übrigens, ne? Nicht von diesen komischen anderen Kacheln mit den Umrissen, die du da vorher gezogen hast.“

Gilt damit, nach seinen Worten:

1. Abstand: Die grauen Felder haben oben und unten Abstand und seitlich mehr; gemeint sind die grauen Felder, nicht die Kacheln mit Umriss. Im Mod: zwei Zellen seitlich, eine oben und unten (`FELD_BOX` in `mod/hooks/stil.ts`). Die Rahmen mit Umriss sind seit Antwort 11 graue Karten.
2. Die drei Kacheln oben haben je einen Knopf unten: Arbeitsspeicher das Wahlfeld „Untergrenze“, Harness „Aktualisieren“ (nur wenn es eine neuere Version gibt), Hinweise „Jetzt sichern“ (nur bei ungesicherter Arbeit). Die Kachel „Hinweise“ nennt außerdem je Grund eine Zeile („3 Dateien nicht gesichert“, „2 Funde im Benutzerordner“), nicht nur die Zahl.
3. Die Leiste über dem Chat zeigt immer den Sitzungstyp.

Was er mit „Sachen festgelegt“ meint, habe ich nicht gefunden: In den Entscheidungen des Neubaus und in den Protokollen der anderen Sitzungen steht für die Leiste nur, was der Owner am 08.12.2026 gesagt hat (Name, Version, Knopf zum Fenster: „Mehr möchte ich da nicht.“). Die Leiste ist darum nach seiner Frage „was empfiehlst du da noch“ mit Empfehlungen gebaut (Offene Frage 15); nennt er die Dinge, die er festgelegt hatte, ersetzt das die Empfehlung.

### 11. Graue Karten im Claude-Grau, Symbole statt Zeichen und der Knopf zum Fenster (19.12.2026)

Antwort des Owners (Wortlaut, Sprachdiktat), auf die Frage, ob die Kacheln mit Umriss auch graue Karten werden („ja, grau machen, oder nein, so lassen?“), mit zwei Bildschirmfotos (die Nutzungs-Einstellungen der App und seine Leiste über dem Chat): „Ja, genau, mit den offiziellen, auch mit richtig schön mit diesem gleichen Claude-Grau halt auch, ne? So wie da im Screenshot. Dass das richtig schön Sinn macht. Das soll halt so aussehen eigentlich, das ist ja eine Mod hier nur ausschließlich für Claude, dass das halt auch wirklich zu dem originalen Claude-Design passt. Das soll ja nicht die bekannte Arbeitsoberfläche von Nutzern hier jetzt unbedingt kaputt machen. Weißt du, das Auge muss sich ja nicht dann an was Neues gewöhnen. Warum? Was ich allerdings noch ein bisschen komisch finde, also auch von der Anordnung, ist das über dem Chat. Viel Schrift, keine Symboliken. Ja, allgemein, das auch in der Mod allgemein, also ganz wenig mit Symbolik oder ganz komisch selbstgemalter Symbolik gearbeitet wird, das ist allgemein komisch. Es gibt doch zu allen Sachen offizielle Symbole auch. Kann man das nicht auch einarbeiten?“

Während der Arbeit dazu: „Auch zum Beispiel dieser Button da zum Öffnen, der ist komplett deplatziert und erklärt überhaupt nichts, weil das nämlich auch nicht der im neuen Fenster öffnen Knopf ist. So, es gibt ja für so Buttons auch klare Sprache, die jeder kennt. Kannst doch nicht hier irgendwelche random Dinger reinnehmen.“

Gilt damit, nach seinen Worten:

1. Alle Rahmen mit Umriss sind graue Karten ohne Umriss: die Kacheln im Kopfstreifen, die Karten der Live-Anzeige, die Profile, die Karten der Einstellungen und des Reiters Harness, die Karte zum Importieren; die Warnung ist dieselbe Fläche in Gelb. Die Felder liegen heller auf der Karte (`KARTE_BOX`, `WARN_KARTE_BOX` und `FELD_BOX` in `mod/hooks/stil.ts`).
2. Das Grau ist das der App. Gemessen an seinen Bildschirmfotos (dunkles Thema, Pixel gelesen): Fläche #1f1f1f, Leiste #242424, Knopf #444444, gewählte Zeile der Einstellungen #3b3b3b, Nebentext #9e9e9e, Gelb der Anzeige „Dein Verbrauch“ #fbb315, Blau des Schalters #2379d9. Der Mod nimmt ein durchscheinendes Grau, weil das Thema nur Schriftfarben kennt: #808080 mit 12 Prozent für die Karte (auf #242424 etwa #2f2f2f) und 32 Prozent für das Feld darauf (etwa #494949).
3. Symbole sind die Linien-Symbole aus Lucide, derselben Bibliothek, die Rootwork schon benutzt (`lucide-react`, Lizenz ISC; `mod/hooks/symbole-daten.ts` trägt die Lizenz), nicht selbst gemalt und nicht aus dem Zeichensatz. Die Desktop-App zeichnet sie als Bild; das Terminal zeichnet keine Bilder und zeigt wie vorher Text.
4. Die Leiste hat vor jedem Wert das Symbol seiner Art (Sitzungstyp, Arbeitsweg, Modell, Karte, Hinweise); die kleinen grauen Zeilen darunter entfallen auf der Desktop-App.
5. Der Knopf zum Fenster heißt „Fenster öffnen“ und trägt das Symbol der Seitenleiste. Das Zeichen ⬈ steht nirgends mehr: Es sah aus wie „in neuem Fenster öffnen“, öffnet aber die Seitenleiste des Mods.

Abgeleitet, nicht sein Wort (und darum unten als offene Fragen 19 bis 22): welches Symbol zu welcher Angabe gehört; die festen Strichfarben der Symbole; dass die Beschriftungen der Leiste ganz entfallen; dass die Reiter und die Aktionsknöpfe nur das Wort tragen.

Danach, auf die Frage, ob er die neue Fassung in der App angesehen hat: „Ja, gesehen“, und gleich darauf seine Rückmeldung dazu (Antwort 12). Die abgeleiteten Punkte unten sind weiter nicht entschieden.

### 12. Der Knopf zum Fenster tut nichts, und im Fenster fehlen die Symbole (19.12.2026)

Rückmeldung des Owners nach dem Ansehen (Wortlaut, Sprachdiktat): „Allerdings, was ich gesehen habe, diese coole Symbolik, so wie du die in diesem Fenster jetzt über dem Chat eingebaut hast, also erstmal funktioniert der Fenster-Öffnen-Knopf da jetzt nicht mehr, aber diese coole Symbolik fehlt rechts in der Mod, diese Zeichensprache.“

Was ich im Code und in den Typen der App gelesen habe (in der App selbst habe ich es nicht gesehen, die Ursache ist darum nicht gemessen, sondern gelesen):
- Das Fenster hat eine kleine Form, die die Desktop-App zeigt, wenn es verkleinert ist (`placement: "widget"`). Dort zeichnete der Mod nur einen Satz, „4 Karten in Arbeit“, ohne ein Symbol. Das passt zu „fehlt rechts in der Mod“.
- Ein zweites `$.ui.open` auf eine schon offene Kennung ändert nur den Titel („an open id retitles“, Typen der App). Ein Knopf „Fenster öffnen“, der ein schon offenes oder verkleinertes Fenster öffnen soll, tut dann sichtbar nichts. Das passt zu „funktioniert nicht mehr“.
- Der Knopf trug das Symbol in sich (eine Karte aus Box und Symbol im Knopf). Ob die App das Drücken auf so einen Knopf versagt, konnte ich nicht prüfen; vorsorglich habe ich es geändert.

Geändert:
1. Der Knopf schließt ein schon offenes Fenster und öffnet es frisch; er sitzt dann wie beim ersten Mal und zeichnet sich neu. Lässt es sich nicht öffnen, steht eine kurze Meldung mit dem Grund da, nie ein stummer Knopf.
2. Das Symbol steht neben dem Knopf, nicht in ihm: der Knopf trägt nur sein Wort. Gilt für „Fenster öffnen“, das Warnzeichen der Leiste und „Schließen“ der Rückmeldung.
3. Die kleine Form des Fensters trägt dieselben Symbole wie das große: Karten in Arbeit, freier Arbeitsspeicher (rot, wenn zu wenig frei) und die Zahl der Hinweise. Auf dem Terminal bleibt es die eine Zeile.
4. Unter dem Satz „Prototyp mit Beispieldaten“ steht eine kleine graue Messzeile: auf welcher Fläche und in welchem Sitz die App das Fenster zeichnet und wie breit es ist. Sie fällt weg, sobald klar ist, was die App tut.

Abgeleitet, nicht sein Wort (unten als offene Fragen 23 bis 26): dass ein offenes Fenster geschlossen und neu geöffnet wird; dass das Symbol neben dem Knopf steht; der Inhalt der kleinen Form; die Messzeile.

## Offene Fragen

Was der Mod über die Antworten oben hinaus zeigt, ist abgeleitet und noch nicht mit dem Owner geklärt. Jede Frage steht mit der Empfehlung der Sitzung und dem Grund; im Prototyp ist die Empfehlung eingebaut, damit der Owner etwas sieht, an dem er sie ändern kann.

1. **Karte aufklappen. Entschieden (21.12.2026), nicht mehr offen.** Die Karte der Live-Anzeige klappt nicht auf: Sie steht kurz da, mit dem Link, der sie in Rootwork oder in der Roadmap öffnet (nicht auf GitHub), und der Zahl der Kommentare (Owner: „Ja, umbauen“).
2. **Sperren.** Fünf Sperren (Löschschutz, Zugangsdaten-Wächter, Datenschutz-Wächter, Freigabe-Sperre, Arbeitsweg-Sperre), jede mit den Stufen Aus, Hinweis und Sperre; sie stehen nur auf der Ebene Harness, weil kein Beschluss sie über die Ebenen staffelt. Empfehlung: so lassen. Grund: Alles einstellbar, keine Abkürzung (Regel der Werkbank); Entscheidung 29 sagt „Hart bleibt, was nach außen geht“: Der Owner entscheidet, ob die Stufe „Aus“ für Löschschutz und Freigabe-Sperre überhaupt wählbar sein soll.
3. **Roadmap öffnen.** Eine eigene Karte „Roadmap“ im Reiter Harness: Sie sagt, wo Karten und Phasen stehen („Karten und Phasen stehen in Rootwork (wee-rootwork).“ oder „Rootwork ist nicht verbunden. Karten und Phasen zeigt die Roadmap des Harness.“), und hat genau einen Link: „In Rootwork öffnen“ oder „Roadmap öffnen“ (https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw), nie beide. Empfehlung: so lassen. Grund: Owner 15.12.2026: das Plugin soll „diese Roadmap-Seite anzeigt“; Owner 19.12.2026: der Platz neben „Projekt importieren“ war unverständlich. Offen: ob die Seite im Fenster eingebettet oder im Browser geöffnet wird; ob der Reiter Harness der richtige Ort für die Karte ist (abgeleitet).
4. **Projekt importieren.** Gebaut ist der Ablauf, den die Sitzung vorgeschlagen hatte („zuerst die Vorschau, dann das Ja“): ein Wahlfeld mit den Projekten, die der Harness noch nicht kennt; die Vorschau mit Ziel (Rootwork oder Roadmap), den Projektphasen, je Karte Phase (oder „ohne Phase, kommt unter …“), Planpunkten und Zustand (neu, schon vorhanden, Fehler mit Grund) und der Zusammenfassung; „Importieren“ und „Abbrechen“; das Ergebnis mit dem Ziel, den einsortierten und den übersprungenen Karten. Der Prototyp legt nichts an und sagt das. Entscheidung 22 (Import-Skill für Projekte) und die Vorschau des alten Importers (`node harness-core/importer/cli.mjs vorschau <Pfad>`) sind die Vorlage. Offen: Woher die Liste der Projekte kommt (der alte Importer nimmt Pfade, keine Liste) und ob es zusätzlich eine Ordnerwahl gibt. Empfehlung: die Liste kommt aus den Ordnern der Werkbank, die ein Repo sind und noch nicht im Harness stehen; eine Ordnerwahl für den Rest.
5. **Hinweise.** Eine Kachel im Kopfstreifen (Zahl, Repo, Zweig) und darunter ein Warnrahmen mit der Warnung bei ungesicherter Arbeit (nur das eigene Repo) und der Warnung vor Fremdmaterial im Benutzerordner (Entscheidung 33); der Rahmen steht nur, solange es etwas zu warnen gibt. Empfehlung: so lassen. Grund: Statuszeile unten zeigt bereits Repo, Zweig und Stand; die Warnungen brauchen Platz zum Lesen.
6. **Ready-Regel und Spalten der Karten.** Die Einstellung, aus welchen Spalten eine Karte nach Ready gezogen werden darf (`karten.ready`, Owner 14.10.2026: „muss wählbar sein und erklärt.“), steht im Prototyp noch nirgends. Empfehlung: ein Abschnitt „Karten“ in den Einstellungen. Ob außer der Ready-Regel weitere Einstellungen des alten Harness im Prototyp fehlen, hat die Sitzung nicht untersucht (ungeprüft); der Owner sagt es, wenn er den Prototyp sieht, und die Backend-Sitzung gleicht die Liste mit `harness-core/process-models/registry.mjs` und den Einstellungen des alten Harness ab.
7. **Lokale Modelle.** Neben den drei Claude-Modellen steht „Lokal (Ollama)“ ohne Aufwand. Grund: Der Anbieter Ollama bleibt als Einstellung offen (Owner 09.11.2026: „Das muss grundsätzlich offen bleiben“). Offen: welche lokalen Modelle zur Wahl stehen.
8. **Welcher Reiter zuerst.** Reiter öffnen beim ersten Aufruf auf „Live“, die Karten der Live-Anzeige klappen nicht auf (Punkt 1). Empfehlung: so lassen, die Wahl bleibt in der Sitzung erhalten.
9. **Wann Rootwork als verbunden gilt.** Der Mod liest es aus dem Zugangs-Profil, das für das Projekt der Karte gilt (mit Vererbung): hat es den Zugang „Rootwork“ mit einem Konto, das nicht fehlt, ist Rootwork verbunden. Grund: Das Register des Harness führt „rootwork (Lese- und Verbindungstoken)“ als Zugang, und jede Instanz heißt `<name>-rootwork`; so kann ein Projekt in einer anderen Instanz liegen als ein anderes. Im Beispiel nimmt das Projekt rootwork das Profil „Firma“ mit Rootwork, die anderen erben „Privat“ ohne Rootwork; so sind beide Fälle zu sehen. Empfehlung: so lassen. Offen: ob Rootwork je Projekt verbunden sein kann oder nur für den ganzen Harness.
10. **Der Katalog der Zugänge.** Ein Profil nimmt Zugänge aus einer Liste (Auswahlfeld „Zugang hinzufügen“); im Beispiel stehen zehn (GitHub, Supabase, Claude, APIs, Vercel, Rootwork, Google Workspace, Canva, Stripe, Netlify). Im Harness ist die Liste das Register `harness-core/accounts/register.json` (am 19.12.2026 gemessen: 21 Zugänge von Kommandozeilen); dazu kommen Verbindungen ohne Kommandozeile wie Canva. Empfehlung: Ein neuer Zugang ist ein neuer Eintrag im Register des Harness, nicht im Mod, weil nur das Register weiß, wie man sich bei ihm anmeldet; der Mod bietet an, was das Register kennt. Offen: ob der Mod zusätzlich einen Zugang eigener Art mit einem Namen anlegen können soll.
11. **Nebeneinander und untereinander.** Das Raster (Antwort 9) rechnet die Spalten aus der Breite des Fensters; die Mindestbreiten stehen an einer Stelle (`MIN_BREITE` in `mod/hooks/stil.ts`): Kachel 22, Feld 30, Karte der Live-Anzeige 44, Umschalter 36 Zellen. Empfehlung: so lassen und nach dem Ansehen in der App die Zahlen anpassen. Ungeprüft: ob die Zellen, die das Fenster als Breite nennt, in der Desktop-App so breit gezeichnet werden wie die Breite eines Blocks; der Test sieht nur den gezeichneten Baum (Breite je Platz, Zeilen, Summe), nicht das Bild. Der Mod zieht deshalb zwei Zellen von der Fensterbreite ab, damit keine Zeile über den Rand läuft.
12. **Das graue Feld.** Karten und Felder sind mit einem durchscheinenden Grau hinterlegt (`KARTE_GRUND` und `FELD_GRUND` in `mod/hooks/stil.ts`; Messung und Werte in Antwort 11), weil das Thema der App keinen Hintergrund kennt (alle Schlüssel sind Schriftfarben); das Grau liegt über hellem wie dunklem Grund. Empfehlung: so lassen. Ungeprüft: ob die Fläche der App den Wert mit Durchsicht zeichnet; zeichnet sie ihn nicht, fehlt das Grau, und die Felder stehen trotzdem richtig. Der Owner sagt, wenn ein festes Grau oder ein Rahmen besser aussieht.
13. **Titel und Aufteilung der Karten.** „Allgemein“ (Arbeitsweg, Zugangs-Profil, Untergrenze), „Zugänge im Profil „Privat““ (die Zugänge des geltenden Profils als Felder), „Agententypen“, „Sperren“, „Aktualisierung“ (Version mit Knopf und der Schalter „Automatisch aktualisieren“), „Roadmap“, „Projekt importieren“; jedes Profil im Reiter Profile eine Karte über die ganze Breite. Die Wörter sind übliche deutsche Software-Wörter und abgeleitet. Empfehlung: so lassen.

14. **Die Untergrenze steht an zwei Stellen.** Sie ist jetzt in der Kachel „Arbeitsspeicher“ wählbar (Owner 19.12.2026) und weiter als Feld in den Einstellungen; beide schreiben denselben Wert. Empfehlung: nur in der Kachel lassen und das Feld in den Einstellungen streichen, weil jede Option genau einmal einstellbar sein soll (Owner 30.09.2026). Ich habe nichts gestrichen, weil Entfernen nur auf dein Wort geschieht.
15. **Die Leiste über dem Chat.** Name mit Version, Sitzungstyp, Arbeitsweg, Modell mit Aufwand, Karte, ein Warnzeichen („! 2 Hinweise · Arbeitsspeicher knapp“, nur solange es etwas zu warnen gibt) und der Knopf zum Fenster; auf der Desktop-App steht vor jedem Wert das Symbol seiner Art, auf dem Terminal der Wert mit einer kleinen grauen Zeile darunter; der Knopf zum Fenster heißt „Fenster öffnen“ und trägt das Symbol der Seitenleiste. Empfehlung: so lassen. Grund: Sitzungstyp, Arbeitsweg und Modell sagen, wie diese Sitzung gerade arbeitet (der Arbeitsweg ist eine Sperre, und ein falsches Modell fällt sonst erst spät auf); die Karte sagt, woran; das Warnzeichen bringt Arbeitsspeicher und ungesicherte Arbeit ins Blickfeld, ohne dass das Fenster offen ist. Abgeleitet: „Sitzungstyp“ heißt hier der Agententyp der Sitzung (Orchestrator, Planer, Bauer, Prüfer, Tester; Entscheidungen 17 und 20), weil es für Sitzungen keinen anderen Typ gibt, der dokumentiert ist.
16. **Ecken der grauen Karten.** Die Karten sind graue Flächen mit eckigen Ecken; Claude zeichnet seine Karten mit runden Ecken. Die Box des Mods kennt abgerundete Ecken nur beim Umriss, nicht bei einer gefüllten Fläche (die Typen der Plugin-Schnittstelle gelesen, kein Wert für einen Radius gefunden). Empfehlung: so lassen. Ungeprüft: ob die App eine Fläche mit Durchsicht zeichnet und wie sie die Ecken setzt; das sieht nur der Owner.
17. **Hinweise: nur ein Knopf.** „Jetzt sichern“ gibt es nur für die ungesicherte Arbeit. Für das Fremdmaterial im Benutzerordner gibt es keinen Knopf, weil Altbestand nur mit dem ausdrücklichen Wort des Owners entfernt wird. Empfehlung: so lassen.
18. **Abstand.** Zwei Zellen seitlich und eine oben und unten im grauen Feld. Ungeprüft in der App: Wie hoch eine Zelle dort gezeichnet wird; ist es zu viel oder zu wenig, ändert sich eine Zahl an einer Stelle (`FELD_BOX` und `KARTE_BOX` in `mod/hooks/stil.ts`; die Karten haben denselben Abstand).
19. **Welches Symbol wofür.** Sitzungstyp: Roboter. Arbeitsweg: Weg. Modell: Prozessor. Karte und Roadmap: Kanban. Hinweis: Warndreieck. Fenster öffnen: Seitenleiste. Arbeitsspeicher: Speicherstick. Harness: Paket. Zugänge: Schlüssel. Einstellungen: Zahnrad. Sperren: Schild. Aktualisieren und Importieren: Pfeil nach unten. Zustände: Haken im Kreis, Kreuz im Kreis, Uhr mit Ausrufezeichen. Schließen: Kreuz. Empfehlung: so lassen. Ungeprüft: ob Lucide dasselbe ist wie der Symbolsatz der App selbst; die App nennt ihren Satz nicht, der Stil (Linien mit runden Enden) passt zu den Bildschirmfotos. Entscheidung des Owners, wenn ein Symbol nicht zur Sache passt.
20. **Strichfarben der Symbole.** Ein Symbol ist ein Bild und kann die Schriftfarbe der App nicht erben; ob die Einstellung `theme` dem entspricht, was die App zeigt, ist nicht geprüft. Darum stehen die Farben fest (`SYMBOL` in `mod/hooks/stil.ts`): Grau #9e9e9e (das Grau der Nebentexte, gemessen), Gelb #fbb315 (gemessen), Grün #4caf6e und Rot #e5534b (gewählt, nicht gemessen). Auf einem hellen Thema ist das Grau blass. Empfehlung: so lassen und nach dem Ansehen ändern.
21. **Beschriftungen der Leiste.** Auf der Desktop-App entfallen die kleinen grauen Zeilen („Sitzungstyp“, „Arbeitsweg“, „Modell und Aufwand“, „Karte“); der Name der Art steht nur noch als Text für Hilfsprogramme am Symbol. Gefahr: „Bauer“ mit einem Roboter davor sagt nicht von selbst, dass es der Sitzungstyp ist. Empfehlung: so lassen und prüfen, ob es sich ohne Zeile versteht; sonst kommt die Zeile zurück oder ein Hinweis beim Daraufzeigen.
22. **Knöpfe ohne Symbol.** Die Reiter und die Aktionsknöpfe („Aktualisieren“, „Jetzt sichern“, „Anmelden“, „Entfernen“) tragen nur das Wort. Grund: Ein Knopf mit Symbol und Wort ist für die Desktop-App eine Karte mit Inhalt, und ob sie dann die Fläche eines Knopfes behält, ist ungemessen. Der Knopf zum Fenster und der Knopf „Schließen“ tragen ein Symbol, weil der Owner sie so verlangt hat. Empfehlung: so lassen, bis der Owner die Fassung gesehen hat.
23. **Ein offenes Fenster wird beim Knopf geschlossen und neu geöffnet.** Alternative: der Knopf schaltet um (offen: „Fenster schließen“, zu: „Fenster öffnen“). Grund fürs Schließen und Öffnen: Der Knopf tut immer genau das, was sein Wort sagt, und ein zweites Öffnen ändert in der App nur den Titel. Preis: Das Fenster flackert kurz, wenn es schon offen ist. Empfehlung: so lassen.
24. **Das Symbol steht neben dem Knopf, nicht in ihm.** Grund: Ein Knopf, der nur sein Wort trägt, ist die Art, die sicher gedrückt werden kann; bei einem Knopf mit Symbol im Inneren konnte ich in der App nichts prüfen. Preis: Das Symbol allein ist nicht anklickbar, nur das Wort. Empfehlung: so lassen, bis jemand in der App gedrückt hat; trägt auch der Knopf mit Symbol, geht es zurück (eine Stelle: `leiste.tsx`, `fenster.tsx`).
25. **Inhalt der kleinen Form.** Karten in Arbeit, freier Arbeitsspeicher, Zahl der Hinweise; ohne Knopf, weil Klicks sie dort nicht unbedingt erreichen (Typen der App). Alternative: nur die Karten. Empfehlung: so lassen.
26. **Die Messzeile im Fenster.** Entfernt am 19.12.2026, nachdem der Owner „passt“ gesagt hat; sie war nur zur Prüfung da.

Danach, zum Knopf (19.12.2026, Wortlaut): „Der Fenster-Öffnen-Knopf ist falsch rum, er zeigt in die falsche Richtung. Er soll in die andere Richtung zeigen, rechts an den Rand und links daneben dann die Schriftfenster öffnen mit dem Button, bitte. Zudem muss, will ich eigentlich auch nicht, dass da Fenster öffnen steht. Das ist ein bisschen unaussagend, nichtsaussagend. Vielleicht sollten wir da einfach Mod reinschreiben.“ Umgesetzt: Der Knopf heißt „Mod“, steht ganz rechts in der Leiste, das Wort links, das Symbol rechts daneben mit dem Pfeil nach rechts (Lucide „panel-right-close“). Als Pfeilrichtung gelesen: nach rechts, zum Rand; ungeprüft in der App.

Danach (19.12.2026, Wortlaut): „Kann das Symbol bitte in den Mod-Button mit rein?“ Umgesetzt: Auf der Desktop-App liegen das Wort „Mod“ und das Symbol im selben Knopf; ein Knopf mit Symbol im Inneren ist die Art, bei der der Knopf vorher nicht reagierte (Antwort 12, Frage 24). Reagiert er wieder nicht, trägt der Knopf wieder nur das Wort.

Danach (19.12.2026): auf die Frage, ob der Knopf jetzt reagiert und richtig sitzt: „passt“. Die Messzeile ist entfernt.

Danach, zur Karte in der Live-Anzeige (21.12.2026): auf den Vorschlag „kurz plus Link“ statt Aufklappen (Wortlaut): „Ja, umbauen“. Ersetzt den offenen Punkt 1. Gebaut am 21.12.2026: Je Karte Titel, wer arbeitet, Weg, Projekt, Plan als Kästchen mit „3 von 6“, der Link nach Rootwork oder in die Roadmap und die Zahl der Kommentare; „Mehr anzeigen“, die Planschritte im Wortlaut und die Kommentartexte sind aus dem Mod entfernt (in der Desktop-App hat der Owner diese Fassung noch nicht gesehen).

Danach (21.12.2026, Wortlaut): „ja aber der öffnet den artefakt im browser extern nicht intern, lieber intern“ und „und es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“. Gebaut: Knöpfe statt Links, sie öffnen in der App beim Projekt; was wie geht und was in Rootwork noch fehlt, steht in `docs/liste-anzeigen-und-knoepfe.md`, Abschnitt „Öffnen in der App“.

Danach (21.12.2026): Die offenen Punkte entscheidet der Rootwork-Harness Orchestrator; Wortlaut und Auftrag stehen in `docs/uebergabe-orchestrator.md`.

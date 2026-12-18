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

## Offene Fragen

Was der Mod über die Antworten oben hinaus zeigt, ist abgeleitet und noch nicht mit dem Owner geklärt. Jede Frage steht mit der Empfehlung der Sitzung und dem Grund; im Prototyp ist die Empfehlung eingebaut, damit der Owner etwas sieht, an dem er sie ändern kann.

1. **Karte aufklappen.** Eine Karte der Live-Anzeige klappt auf und zeigt den Plan mit dem Wortlaut jedes Schritts, die Kommentare der Sitzungen an der Karte und einen Link auf die Karte bei GitHub. Empfehlung: so lassen. Grund: Die Sitzungen teilen sich alles als Kommentar der Sitzung an der Karte (Entscheidung 13); ohne Aufklappen wären sie nirgends sichtbar.
2. **Sperren.** Fünf Sperren (Löschschutz, Zugangsdaten-Wächter, Datenschutz-Wächter, Freigabe-Sperre, Arbeitsweg-Sperre), jede mit den Stufen Aus, Hinweis und Sperre; sie stehen nur auf der Ebene Harness, weil kein Beschluss sie über die Ebenen staffelt. Empfehlung: so lassen. Grund: Alles einstellbar, keine Abkürzung (Regel der Werkbank); Entscheidung 29 sagt „Hart bleibt, was nach außen geht“: Der Owner entscheidet, ob die Stufe „Aus“ für Löschschutz und Freigabe-Sperre überhaupt wählbar sein soll.
3. **Roadmap öffnen.** Ein Link auf die Roadmap-Seite des Harness (https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw). Empfehlung: so lassen. Grund: Owner 15.12.2026: das Plugin soll „diese Roadmap-Seite anzeigt“. Offen: ob die Seite im Fenster eingebettet oder im Browser geöffnet wird.
4. **Projekt importieren.** Ein Knopf, der ein Projekt mit Roadmap, Karten und Plänen einliest (Entscheidung 22). Offen: Der Prototyp hat keine Ordnerwahl; der Importer braucht einen Pfad. Empfehlung: Ordnerwahl vor dem Knopf, zuerst die Vorschau, dann das Ja.
5. **Hinweise.** Eine Kachel im Kopfstreifen (Zahl, Repo, Zweig) und darunter ein Warnrahmen mit der Warnung bei ungesicherter Arbeit (nur das eigene Repo) und der Warnung vor Fremdmaterial im Benutzerordner (Entscheidung 33); der Rahmen steht nur, solange es etwas zu warnen gibt. Empfehlung: so lassen. Grund: Statuszeile unten zeigt bereits Repo, Zweig und Stand; die Warnungen brauchen Platz zum Lesen.
6. **Ready-Regel und Spalten der Karten.** Die Einstellung, aus welchen Spalten eine Karte nach Ready gezogen werden darf (`karten.ready`, Owner 14.10.2026: „muss wählbar sein und erklärt.“), steht im Prototyp noch nirgends. Empfehlung: ein Abschnitt „Karten“ in den Einstellungen. Ob außer der Ready-Regel weitere Einstellungen des alten Harness im Prototyp fehlen, hat die Sitzung nicht untersucht (ungeprüft); der Owner sagt es, wenn er den Prototyp sieht, und die Backend-Sitzung gleicht die Liste mit `harness-core/process-models/registry.mjs` und den Einstellungen des alten Harness ab.
7. **Lokale Modelle.** Neben den drei Claude-Modellen steht „Lokal (Ollama)“ ohne Aufwand. Grund: Der Anbieter Ollama bleibt als Einstellung offen (Owner 09.11.2026: „Das muss grundsätzlich offen bleiben“). Offen: welche lokalen Modelle zur Wahl stehen.
8. **Aufgeklappt oder zu.** Reiter öffnen beim ersten Aufruf auf „Live“, die Karten der Live-Anzeige stehen zu. Empfehlung: so lassen, die Wahl bleibt in der Sitzung erhalten.

# Liste der Anzeigen und Knöpfe: Bauauftrag für das Backend

**Wofür:** Der Prototyp (`mod/`) zeigt alles mit Beispieldaten und tut bei keinem Knopf etwas am echten Harness. Diese Liste nennt für jede Anzeige und jeden Knopf, was dort steht, woher es kommen muss und welcher Befehl beim Klick laufen muss. Die Backend-Sitzung baut genau das, nichts anderes (Owner 14.12.2026: „mein ziel ist die optische fertigstellung, unabhängig vom harness, aber dennoch erkunden wir die funktionen um zu wissen was funktional fehlt“).

**So lesen:** Die Texte stehen so da, wie sie der Prototyp zeigt (`mod/hooks/woerter.ts`, dort steht jedes Wort einmal). „Befehl“ ist ein Befehl des alten Harness, den die Sitzung in der Werkbank gesehen hat (Pfad und Unterbefehl aus dem Kopf der Datei oder aus den Regeln der Werkbank gelesen, nicht ausgeführt, außer wo „gemessen“ steht; die Datei gab es jeweils, geprüft am 18.12.2026). „Lücke“ heißt: Ich habe keinen Befehl gefunden; das Backend muss ihn bauen, vorher in Harness, Rootwork, super-board und Konzept suchen (Regel der Werkbank „Nichts Neues erfinden“). „Geklärt“ heißt: Der Owner hat es im Auswahlfenster gewählt; „abgeleitet“ steht in `docs/klaerung.md` unter „Offene Fragen“.

**Daten in der Form der echten Daten:** `mod/types/index.d.ts` (Typen von Karte, Profil, Agententyp, Ebene, Werte) und `mod/hooks/beispieldaten.ts` (die Beispielwerte). Das Backend liefert dieselben Formen; der Mod ändert sich dann nur an den Stellen, die `beispieldaten.ts` importieren.

## 1. Leiste über dem Eingabefeld

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Name | „Rootwork Harness“ | fest | nichts | geklärt (Owner 08.12.2026: „Mehr möchte ich da nicht.“) |
| Version, klein grau | zum Beispiel „0.2.0-beispiel“ | installierte Version des Harness: `node harness-core/self-update/update-cli.mjs status` (Stand und letzte Prüfung, ohne Netz) und `node checks/installed-harness.mjs` | nichts | geklärt |
| Knopf ⬈ (ohne Wort, nur das Zeichen) | ⬈ | Mod-eigen | öffnet das Seitenfenster (`$.ui.open` mit der Kennung `rootwork-harness-mod`), derselbe Weg wie der Befehl `/rootwork-harness` | geklärt |

## 2. Statuszeile unten

| Anzeige | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Repo, Zweig, Sicherungsstand | „rootwork-harness-mod · main · 3 ungesichert“ oder „… · gesichert“ | Repo, Zweig und Zahl der ungesicherten Dateien des Repos der Sitzung: Vorbild `.claude/statusline.js` und `.claude/repo-status.js`; der Mod setzt sie mit `$.ui.status(text)` beim Sitzungsbeginn und muss sie danach erneuern (Lücke: kein Takt im Prototyp) | nichts | Entscheidung 33 (Helfer bleiben) |

## 3. Seitenfenster, Kopf

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Satz oben | „Prototyp mit Beispieldaten. Nichts hier ändert den echten Harness.“ | nur im Prototyp | nichts; fällt im echten Mod weg | Prototyp |
| Rückmeldung zu einem Knopf, mit Knopf ✕ | zum Beispiel „Im Prototyp ohne Wirkung: hier würde der Harness auf die neueste Version gebracht.“ | im echten Mod: das Ergebnis des Befehls (Erfolg oder Fehler in einem Satz, Ausgang 0, 1, 2 oder 3 der Harness-Befehle) | ✕ schließt die Rückmeldung | abgeleitet: Das Backend liefert je Befehl einen Satz |
| Kopfstreifen: drei Kacheln nebeneinander, immer sichtbar | Arbeitsspeicher („3,6 GB frei · von 31,7 GB · ✘ zu wenig frei“, Zustand grün oder rot nach der Untergrenze), Harness (Version und „Neu: …“ oder „✓ aktuell“), Hinweise („2 Hinweise“ oder „Alles in Ordnung“, darunter Repo und Zweig) | Arbeitsspeicher: wie Abschnitt 5; Version: wie Abschnitt 9; Hinweise: wie Abschnitt 6 | nichts | geklärt (Owner 18.12.2026: „Reiter und Kopfstreifen“) |
| Warnrahmen unter dem Kopfstreifen | die Warnungen im Wortlaut, nur solange es welche gibt | wie Abschnitt 6 | nichts | geklärt |
| Reiter: vier Knöpfe nebeneinander, der gewählte hervorgehoben (Hauptknopf), die übrigen zurückhaltend | „Live“, „Einstellungen“, „Profile“, „Harness“; ohne Zahlen | Mod-eigen; der gewählte Reiter steht in `$.state` (Wert `reiter`) | zeigt den Reiter; immer ist genau einer sichtbar, der Kopfstreifen bleibt | geklärt (Owner 18.12.2026: „Reiter und Kopfstreifen“) |
| Kleine Form | „4 Karten in Arbeit“ | Zahl der Karten in Arbeit | nichts | abgeleitet |

Jede Einheit der Reiter (Karte der Live-Anzeige, Karte eines Agententyps, Profil, Sperren, Arbeitsspeicher, Version, Automatik) steht in einem Rahmen mit abgerundeter Linie. Die folgenden Abschnitte 4 bis 9 heißen weiter so, weil sie die Anzeigen nach Thema ordnen; ein Abschnitt ist nicht mehr zwingend ein aufklappbarer Teil, sondern: 4 = Reiter „Live“, 5 = Kachel im Kopfstreifen plus Rahmen „Arbeitsspeicher“ im Reiter „Einstellungen“ (nur Ebene Harness), 6 = Kachel und Warnrahmen, 7 = Reiter „Einstellungen“, 8 = Reiter „Profile“, 9 = Reiter „Harness“.

## 4. Reiter „Live“

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Karte, Kopfzeile | „▸ #66 Import: Partner-Termine“ | Issues des Projekts auf GitHub (die Karte samt Plan, Beschluss zum Kartenmodell). **Lücke:** Es gibt im Harness keinen Befehl, der „Karten in Arbeit“ samt Plan als Liste liefert (`harness-core/karten/cli.mjs` legt Karten an und ändert sie: `karte anlegen`, `karte haken`, `karte spalte`, `karte bericht`). Zu prüfen: die Aktion `karten_liste` des Hilfsprogramms (in den Regeln der Werkbank erwähnt, für Rootwork-Karten, nicht für GitHub-Issues geprüft) | klappt die Karte auf oder zu | geklärt (Owner 18.12.2026: „Karten in Arbeit mit Plan (Empfehlung)“) |
| Zeile klein grau | „Bauer arbeitet · Allgemeiner Weg · rootwork“ oder „Die Sitzung arbeitet selbst · Direkter Weg · rootwork-harness-mod“ | Agententyp, der gerade an der Karte arbeitet (**Lücke:** Zuordnung Karte zu Sitzung zu Agententyp; die Sitzungen kommen aus der Sitzungsliste der App, Entscheidung vom 18.12.2026), Weg der Karte, Projekt | nichts | geklärt (Zeile), Herkunft offen |
| Kästchen, ein ■ je Schritt | grün erledigt, blau blinkend läuft, rot fehlgeschlagen, grau offen | Plan der Karte als Checkliste. **Lücke, wichtig:** Eine Checkliste auf GitHub kennt nur „abgehakt“ und „offen“. „läuft“ und „fehlgeschlagen“ brauchen eine zweite Quelle (zum Beispiel ein Zustand je Schritt im Issue oder die laufende Sitzung); das Backend legt fest, welche | nichts | geklärt (Farben nach den Regeln des Owners) |
| „3 von 6“ | „2 von 5“ | erledigte Schritte von allen | nichts | geklärt |
| Aufgeklappt: „Plan“ | der Wortlaut jedes Schritts mit seinem Kästchen | Checkliste des Issues | nichts | abgeleitet |
| Aufgeklappt: „Kommentare der Sitzungen“ | „Fundraising Board · vor 25 Min“, darunter der Text | Kommentare am Issue, je Kommentar Sitzung und Zeit (Entscheidung 13); die Zeit als „vor 25 Min“ aus dem Zeitstempel | nichts | abgeleitet |
| Aufgeklappt: Link | „Karte auf GitHub öffnen“ | Adresse des Issues | öffnet die Karte im Browser | abgeleitet |
| Blinken | Wechsel Blau und Grau im Takt von 1000 ms, solange ein Schritt läuft | Takt im Mod (`$.clock.every`, hört auf, wenn nichts läuft) | nichts | geklärt (Darstellungsregel des Owners) |
| Leer | „Gerade arbeitet niemand an einer Karte.“ | keine Karte in Arbeit | nichts | abgeleitet |

## 5. Arbeitsspeicher (Kachel im Kopfstreifen, Rahmen im Reiter „Einstellungen“)

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Freier Arbeitsspeicher (Kachel) | „Arbeitsspeicher“, „3,6 GB frei“, „von 31,7 GB“, „✘ zu wenig frei“ oder „✓ genug frei“ | `node harness-core/tools/measure.mjs ram` (gemessen am 18.12.2026: `{"freeGb":10.89,"totalGb":31.66}`); Takt der Messung offen und einstellbar | nichts | geklärt (Owner 18.12.2026: Abschnitt „Rechner“) |
| Zustand (Rahmen „Arbeitsspeicher“ im Reiter „Einstellungen“, nur auf der Ebene Harness) | grünes ✓ „Genug frei: große Prozesse starten.“ oder rotes ✘ „Zu wenig frei: große Prozesse warten.“ | frei gegen Untergrenze, wie `hasRoomFor` in `harness-core/system/ram-floor.mjs` | nichts | geklärt |
| Wahlfeld „Untergrenze“ | „2 GB“, „3 GB“, „4 GB“ | Einstellung `overrides.freeRamFloorGb` in `runtime/voice/system-profile.json` (Vorgabe 4 GB, einstellbar von 2 bis 4) | schreibt die Untergrenze in diese Einstellung | geklärt (alte Einstellung) |

## 6. Hinweise (Kachel im Kopfstreifen, Warnrahmen darunter)

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Repo und Zweig | „rootwork-harness-mod · main“ | `.claude/repo-status.js` | nichts | abgeleitet (Entscheidung 33) |
| Ungesicherte Arbeit | „! Ungesicherte Arbeit: 3 Dateien dieser Arbeitskopie sind noch nicht gesichert.“ oder „✓ Alles gesichert.“ | `.claude/uncommitted-warn.js`, nur das Repo und die Arbeitskopie der eigenen Sitzung | nichts | abgeleitet |
| Fremdmaterial | „! Im Benutzerordner liegt Fremdmaterial: 2 Funde, sie gehören nicht zum Harness.“ | `.claude/pollution-warn.js` (misst, ob der Benutzerordner `~/.claude` Fremdmaterial in die Sitzung lädt) | nichts | abgeleitet |

## 7. Reiter „Einstellungen“

Alle Werte gelten je Ebene. Leer auf einer Ebene heißt „von oben“; die Kette ist Sitzung, Projekt, Harness (`mod/hooks/erbe.ts`, getestet in `mod/tests/erbe.test.ts`). Der Speicher der Einstellungen ist **Lücke**: Der alte Harness hat `runtime/data/process-models.json` (Modelle je Prozess, `harness-core/process-models/registry.mjs`), die Arbeitsweg-Wahl je Sitzung (`node harness-core/arbeitsweg/cli.cjs standard --weg einfach|paket|superboard|keiner`) und `.rootwork-harness.local.json`. Der Neubau hat drei Ebenen und fünf Agententypen; das Backend entwirft den einen Speicher dafür und liest dort, wo es schon Vorbilder gibt.

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Umschalter | „Gilt für“ und drei Knöpfe „Harness“, „Projekt“, „Sitzung“ (der gewählte ist hervorgehoben) | Mod-eigen (`wahl`) | wechselt die Ebene, für die die Felder darunter gelten | geklärt (Owner 18.12.2026: „Umschalter oben (Empfehlung)“) |
| Wahlfeld „Projekt“ (nur auf Projekt) | Liste der Projekte, vorbelegt mit dem Projekt des offenen Fensters | Projekte des Harness (Lücke: Quelle der Liste) | wählt das Projekt, für das die Felder gelten | geklärt (Owner 18.12.2026: „A, aber mit B als Vorauswahl“) |
| Wahlfeld „Sitzung“ (nur auf Sitzung) | „Name · Projekt“, vorbelegt mit der Sitzung des offenen Fensters | Sitzungsliste der App (Lücke: der Mod erreicht sie über `$.session`; zu prüfen) | wählt die Sitzung (und damit ihr Projekt) | geklärt, flache Liste abgeleitet |
| Arbeitsweg | Wahlfeld „Arbeitsweg“: „Direkter Weg“, „Allgemeiner Weg“, „Software-Weg“, auf Projekt und Sitzung dazu „von oben: Allgemeiner Weg“; darunter klein „gilt: Software-Weg · vom Projekt rootwork“ | Wahl je Ebene; Vorgabe auf Harness: Allgemeiner Weg (Entscheidung 25); Altbefehl `cli.cjs standard --weg …` kennt noch die drei alten Wege einfach, paket, superboard (Entscheidung 27: Unlazy fällt weg) | schreibt den Wert der Ebene; „von oben“ leert ihn | geklärt (Ebenen), Wegnamen aus Entscheidung 25 |
| Zugangs-Profil | Wahlfeld „Zugangs-Profil“ (Namen der Profile, auf Projekt und Sitzung „von oben: …“), darunter je Dienst „GitHub · coastcoder439 · ✓ angemeldet“ | Profile siehe Abschnitt 8 | schreibt die Wahl der Ebene | geklärt (Entscheidung 16) |
| Knopf „Anmelden“ je Dienst, der fehlt oder bald abläuft | „Anmelden“ | Zustand des Dienstes im Profil | startet den Anmeldeweg des Harness (siehe Abschnitt 8); zustimmen tut der Mensch im Browser | geklärt (Owner 18.12.2026: volle Einstellung) |
| Je Agententyp (Orchestrator, Planer, Bauer, Prüfer, Tester): Wahlfeld „Modell“ | „Claude · Opus (Neueste)“, „Claude · Sonnet (Neueste)“, „Claude · Haiku (Neueste)“, „Lokal (Ollama)“, auf Projekt und Sitzung „von oben: …“; klein „gilt: … · vom Harness“ | Modelle: `harness-core/process-models/registry.mjs` (einzige Stelle für Modellnamen); Entscheidung 17, 19, 20, 23 | schreibt das Modell der Ebene | geklärt (Entscheidung 17 und 20); Ollama abgeleitet |
| Je Agententyp: Wahlfeld „Aufwand“ | „Niedrig“, „Mittel“, „Hoch“, „Extra hoch“, „Max“, auf Projekt und Sitzung „von oben“; bei „Lokal (Ollama)“ stattdessen klein „ohne Aufwand“ | Aufwand wie in der Einstellung „Prozess-Modelle“ des alten Harness | schreibt den Aufwand der Ebene | geklärt |
| Sperren (nur auf Ebene Harness), je Sperre Wahlfeld mit „Aus“, „Hinweis“, „Sperre“ und ein klein grauer Satz | „Löschschutz: Löschen und Überschreiben auf GitHub.“, „Zugangsdaten-Wächter: Lesen von Zugangsdateien und Schreiben echter Schlüssel.“, „Datenschutz-Wächter: Geschützte Quellen ohne Anmeldung der Firma.“, „Freigabe-Sperre: Push auf main und Release ohne dein Ja.“, „Arbeitsweg-Sperre: Abschließen und Ausliefern ohne Karte mit Plan.“ | die vier Sperren aus Entscheidung 14, die Arbeitsweg-Sperre aus Entscheidung 28 (Vorgabe Hinweis); Altbestand: `.claude/` Wächter und `harness-core/arbeitsweg/` | schreibt die Stufe | abgeleitet (siehe `docs/klaerung.md`, offene Frage 2) |
| Auf Projekt und Sitzung statt der Sperren | „Die Sperren gelten für den ganzen Harness; darum stehen sie nur auf der Ebene Harness.“ | fest | nichts | abgeleitet |

## 8. Reiter „Profile“

Ein Profil bündelt vier Dienste: GitHub, Supabase, Claude, APIs. Je Dienst steht ein Konto und ein Zustand: „angemeldet“ (✓ grün), „fehlt“ (✘ rot), „läuft bald ab“ (⧖ gelb). Es steht nie ein Schlüssel, ein Token oder ein anderer Wert im Mod. **Lücke:** Wie ein Profil zu den Konten des Harness (`.accounts/<Konto>/`) steht, entscheidet das Backend; heute ist ein Konto ein Ordner, ein Profil bündelt mehrere solcher Zugänge (Entscheidung 16).

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Profil | Name, darunter je Dienst „GitHub · coastcoder439 · ✓ angemeldet“ | Zustand je Konto: `node harness-core/accounts/accounts.mjs status` und `check` (zeigen Konten, Orte, Belege, nie einen Wert) | nichts | geklärt |
| Knopf „Neues Profil“ | „Neues Profil“ | Profil-Speicher (Lücke) | legt „Neues Profil N“ mit allen Diensten „fehlt“ an und öffnet das Feld zum Benennen | geklärt (volle Einstellung) |
| Knopf „Ändern“ | „Ändern“ | – | zeigt je Dienst ein Wahlfeld „Konto“ („kein Konto“ und die vorhandenen Konten); eine Wahl macht den Dienst „angemeldet“, „kein Konto“ macht ihn „fehlt“; Knopf „Fertig“ beendet | geklärt |
| Knopf „Umbenennen“ | „Umbenennen“ | – | zeigt ein Eingabefeld „Name des Profils“; Eingabetaste speichert; Knopf „Abbrechen“ | geklärt |
| Knopf „Löschen“ | „Löschen“ | – | fragt „Das Profil „Privat“ wirklich löschen?“ mit „Ja, löschen“ und „Abbrechen“; gilt das Profil noch auf einer Ebene, steht stattdessen „Das Profil „Privat“ gilt noch für den Harness. Wähle dort zuerst ein anderes.“ und nur „Abbrechen“ | geklärt, Sperre beim Löschen abgeleitet |
| Knopf „Anmelden“ je Dienst, der nicht „angemeldet“ ist | „Anmelden“ | – | GitHub: `node harness-core/accounts/accounts.mjs login gh --konto <Konto>` (Gerätecode, nie `gh auth login`); Google: `accounts login google --konto <Konto> --google-adresse <Adresse>`; Claude: `accounts login claude --konto <Konto> --jahr` nur am eigenen Terminal des Menschen; die übrigen CLIs `accounts run --konto <Konto> --anmelden -- <cli>` (Vercel mit `--global-config`; Supabase nie mit dem Anmeldebefehl, sondern mit der Tokendatei des Kontos). Ein Agent oder der Mod legt nie ein Token an oder liest es (Regeln „Konten“); der Mod zeigt dem Menschen, was zu tun ist | geklärt (Owner 18.12.2026), Befehle aus `.claude/rules/rootwork-harness/konten.md` |

## 9. Reiter „Harness“

| Anzeige oder Knopf | Text | Herkunft der Daten | Beim Klick | Stand |
| --- | --- | --- | --- | --- |
| Version | „Version 0.2.0-beispiel“, klein grau „Neueste: 0.2.1-beispiel“ oder „Du hast die neueste Version.“ | `node harness-core/self-update/update-cli.mjs status` (ohne Netz), `… pruefen` (fragt beim Setup-Repo nach, GitHub-Anmeldung nötig) | nichts | abgeleitet (Owner 15.12.2026: „den abgedatet hält“) |
| Knopf „Aktualisieren“ (hervorgehoben, wenn es eine neuere Version gibt) | „Aktualisieren“ | – | `node harness-core/self-update/update-cli.mjs update --bestaetigt`; der Schalter `--bestaetigt` ist das Wort des Owners, hier sein Knopfdruck; danach `… status` zeigt „Letzte Aktualisierung“ (running, succeeded, current, failed) | abgeleitet |
| Schalter „Automatisch aktualisieren“ (Wahlfeld mit „An“ und „Aus“) | „An“ oder „Aus“ (alter Name der Werte: „Automatisch“ und „Nur auf Knopfdruck“; Owner 18.12.2026: „Das soll man an- oder ausstellen können.“) | Einstellung (Lücke: Speicher) | schreibt die Einstellung | geklärt (Owner 18.12.2026: „nein das bleibt auf jeden fall, wenn der user es auswählt <ls einstellung ist es nicht still, die regel ist quatsch“). Folge: Bei „Automatisch“ ist die Einstellung selbst das Wort des Owners; die Regel „kein stilles Selbst-Update“ in den Kommentaren von `harness-core/self-update/update-cli.mjs` und `update-core.mjs` (Entscheidung F vom 14.10.2026) und die Pflicht zum Schalter `--bestaetigt` müssen das zulassen. Vorgabe bleibt „Aus“ (abgeleitet) |
| Link „Roadmap öffnen“ | „Roadmap öffnen“ | Adresse der Roadmap: `https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw`, gebaut mit `node runtime/roadmap/sammeln.mjs` | öffnet die Adresse (im Prototyp wirklich) | abgeleitet (Owner 15.12.2026: „diese Roadmap-Seite anzeigt“) |
| Knopf „Projekt importieren“ | „Projekt importieren“ | – | Importer: `node harness-core/importer/cli.mjs vorschau <Pfad>…` (legt nichts an), danach `importiere <Pfad>… --bestaetigt`; er legt Karten im Backlog an und nennt Nummer und Adresse je Quelle. **Lücke:** Der Prototyp hat keine Ordnerwahl für den Pfad | abgeleitet (Entscheidung 22) |

## 10. Was die Backend-Sitzung zuerst klären muss

1. Woher kommen die Karten in Arbeit samt Plan als Liste, und woher die zwei Zustände „läuft“ und „fehlgeschlagen“, die eine Checkliste auf GitHub nicht kennt?
2. Wie wird eine Karte einem Agententyp und einer Sitzung zugeordnet (Abschnitt 4, Zeile klein grau)?
3. Wo liegt der eine Speicher der Einstellungen für drei Ebenen, fünf Agententypen, Profile und Sperren, und wie liest und schreibt ihn der Mod (der Prototyp hält die Werte nur in `$.state` der Sitzung; der alte Mod las Dateien mit `$.fs`, die Engine bietet daneben `$.store` über Sitzungen hinweg)?
4. Wie startet der Mod einen Befehl des Harness (`$.process`, so tat es der alte Mod), und wie kommt dessen Ausgang als Satz in die Rückmeldung oben im Fenster?
5. Wie steht ein Zugangs-Profil zu den Konten in `.accounts/<Konto>/`?
6. Wie löst die Einstellung „Automatisch“ das Aktualisieren aus (Takt, Zeitpunkt, was bei einem Fehler geschieht), wenn `update-cli.mjs update` heute nur mit `--bestaetigt` läuft?

## 11. Was bewusst nicht im Prototyp steht

- Keine Anzeige der Arbeitspakete (Unlazy fällt weg, Entscheidung 27).
- Keine Notizen (Entscheidung 13: Sitzungen teilen sich alles als Kommentar an der Karte).
- Keine Architekturbilder im Kern (Entscheidung 31).
- Keine Handy-Fassung (Desktop zuerst ab 1440 Pixeln Breite, Regel der Werkbank).
- Kein Backend: Jeder Knopf mit „Anmelden“, „Aktualisieren“ oder „Projekt importieren“ setzt im Prototyp nur den Satz „Im Prototyp ohne Wirkung: …“.

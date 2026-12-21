# Karte: Harness als Plugin: offene Fragen entscheiden und fertig bauen

**Weg:** einfach
**Status:** abgeschlossen

**Problem:** Der Prototyp des Harness-Plugins zeigt Beispieldaten, hinter keinem Knopf läuft ein Befehl; 25 abgeleitete Punkte der Oberfläche, 13 Fragen an das Backend und die offenen Punkte der 35 Entscheidungen sind nicht entschieden, und es gibt keinen Bauplan für den ganzen Harness.
**Intent:** Der Harness wird ohne weitere Fragen an den Owner fertig, und trotzdem ist jede Entscheidung so getroffen, wie er und wir bisher entschieden haben, einzeln geprüft, in einfachen Worten nachzulesen und zurücknehmbar.
**Goal:** Jede offene Frage steht mit Entscheidung, Warum, Rückweg und dem Ergebnis eines eigenen Prüfers in `docs/entscheidungen-orchestrator.md`; der Harness läuft als Plugin mit echten Daten und Befehlen hinter jeder Anzeige und jedem Knopf der Liste, mit Sperren, Regeln, Agententypen, Arbeitswegen und Import, und lässt sich frisch installieren.
**Scope:** Drin: die Entscheidungsliste, der Bauplan und der Bau im Repo rootwork-harness-mod, die Einrichtung über den Installer auf einem eigenen Zweig, ein Gesamtlauf und eine frische Installation in einem Wegwerf-Ordner. Nicht drin: der Umbau der Karte in der Live-Anzeige auf kurz plus Link (baut die Frontend-Sitzung), Änderungen am alten Harness, Push auf main, Release, neue Anmeldungen, der Wechsel dieser Werkbank auf das neue Plugin.
**Auftrag:** „Lies user-projects/rootwork-harness-mod/docs/uebergabe-orchestrator.md und mach danach weiter. Wichtig: Betrachte jede offene Frage einzeln, entscheide sie selbst und lass jede Entscheidung von einem extra Agenten (Haiku, xhigh) prüfen: Ist sie Unsinn, redundant, gegen den Plan, passt sie zu dem, wie ich und wir bisher entschieden haben? Erst danach bauen. Alles kommt in die Entscheidungsliste, dann baust du den Harness fertig.“ (Owner, 21.12.2026)

## Plan

- [x] 1. Messen, was für die Entscheidungen fehlt: die Schnittstelle des Mods, den Installer und die Plugin-Installation ohne Bedienung, super-board samt seinen Prüfern, die alten Bausteine und die alten Einstellungen. Beleg: `messungen.md`.
- [x] 2. Jede offene Frage einzeln entscheiden (docs/klaerung.md, Abschnitt 10 der Liste, offene Punkte der 35 Entscheidungen), jede von einem eigenen Agenten (Haiku, Aufwand xhigh) prüfen lassen, bei Einwand neu entscheiden und erneut prüfen; alles in docs/entscheidungen-orchestrator.md. Beleg: `docs/entscheidungen-orchestrator.md`: 50 Entscheidungen, alle geprüft.
- [x] 3. Den Bauplan aus Liste und Entscheidungen schreiben: Teile, Dateien, Reihenfolge, wer baut. Beleg: `bauplan.md` und `auftraege/`.
- [x] 4. Den Kern bauen: Speicher der Einstellungen über drei Ebenen, Zugangs-Profile, Arbeitsspeicher, Karten, Hinweise, Aktualisierung, Import, je Knopf ein Befehl mit einem Satz als Ergebnis. Beleg: `mod/core/` mit 16 Bereichen (`harness --hilfe`); `npm test` am 21.12.2026: 197 Tests, 197 grün.
- [x] 5. Die Hooks bauen: die vier Sperren, der Arbeitsweg-Hinweis, die Regeln, die Helfer der Sitzungen und die Rollentabelle. Beleg: `mod/core/guards/`, `rules/`, `repo/`, `sessions/`; in sechs echten Sitzungen am frisch installierten Endstand gemessen: Regeln kommen an, Löschen auf GitHub und Hochladen auf main werden angehalten, kein Hook meldet einen Fehler.
- [x] 6. Die Agententypen und die Arbeitswege bauen: fünf Agenten, die Fassungen ohne Code von super-build, super-qa und super-review, der direkte Weg. Beleg: `mod/agents/` (fünf Typen), `mod/skills/` (neun Anleitungen: Arbeitsweg, Planen, Karten schneiden, Bauen, Testen, Prüfen, Board abarbeiten, Software-Weg, Import); der Bauer lief in der Probe mit seinem eingestellten Modell.
- [x] 7. Das Fenster an die echten Daten und Befehle anschließen, nach dem Umbau der Frontend-Sitzung. Beleg: 17 verschiedene Befehle ruft das Fenster auf, jeder ist im Kern vorhanden (Suche in `mod/hooks` gegen `mod/core/*/commands.mjs`); Beispieldaten gibt es nur noch in den Tests (`mod/tests/beispiel.ts`); `claude plugin test mod`: 38 von 38 grün.
- [x] 8. Die Einrichtung über den Installer bauen, auf einem eigenen Zweig. Beleg: Zweig `claude/harness-plugin-installer` in `rootwork`, lokal gesichert; Windows 318 grün und 1 übersprungen, Mac-Skript in Git Bash 149 grün und 2 übersprungen.
- [x] 9. Einen Gesamtlauf über alles Gebaute ausführen und das Plugin in einem Wegwerf-Ordner frisch installieren und messen. Beleg: Gesamtlauf wie bei Schritt 4 und 7; Endstand in einem Wegwerf-Ordner mit eigenem Benutzerordner installiert (zwei Harnesse nebeneinander, zweiter Lauf ändert nichts, Selbstprüfung „Alles in Ordnung“), sechs Sitzungen, wieder entfernt; Messung in der Claude-App in `messungen.md`, Abschnitt 5.
- [x] 10. Am Ende jeden Schritt und Problem, Intent, Goal und Scope mit Beleg prüfen, lokal committen, dem Owner berichten. Beleg: Abschnitt „Prüfung am Ende“.

## Planprüfung vor Beginn

- Problem: Schritt 2 entscheidet alle offenen Fragen, Schritt 3 liefert den fehlenden Bauplan, Schritt 4 bis 7 bringen echte Daten und Befehle hinter die Anzeigen.
- Intent: Schritt 1 misst vor dem Entscheiden, Schritt 2 lässt jede Entscheidung von einem eigenen Agenten gegen die bisherigen Entscheidungen prüfen und hält den Rückweg fest.
- Goal: Schritt 2 liefert die Liste, Schritt 4 bis 8 bauen jeden genannten Teil, Schritt 9 misst die frische Installation.
- Scope: Schritt 7 wartet auf den Umbau der Frontend-Sitzung, Schritt 8 arbeitet auf einem eigenen Zweig, Schritt 10 sichert nur lokal; kein Schritt pusht auf main, liefert aus oder ändert den alten Harness.

## Prüfung am Ende

Geprüft am 2026-12-21

- 1: erfüllt — `docs/packages/harness-plugin-bau/messungen.md`, Abschnitte 1 bis 8
- 2: erfüllt — `docs/entscheidungen-orchestrator.md`: 50 Entscheidungen, je Zeile „Prüfung“ mit dem Ergebnis eines eigenen Agenten (Haiku, Aufwand xhigh); Frage 36 nach dem Bau geändert und zweimal neu geprüft
- 3: erfüllt — `docs/packages/harness-plugin-bau/bauplan.md` und die Aufträge je Teil, zum Beispiel `docs/packages/harness-plugin-bau/auftraege/teil-7-einrichtung.md`
- 4: erfüllt — `mod/core/cli.mjs` mit 16 Bereichen; `npm test` am 21.12.2026: 197 von 197 grün
- 5: erfüllt — `mod/core/hook.mjs` (ruft Sperren, Regeln, Hinweise und Rollentabelle auf), `mod/core/guards/approval.mjs`; sechs echte Sitzungen am frisch installierten Endstand: Regeln da, Löschen auf GitHub und Hochladen auf main angehalten, kein Hook-Fehler
- 6: erfüllt — `mod/agents/bauer.md` und vier weitere Typen, `mod/skills/arbeitsweg/SKILL.md` und acht weitere Anleitungen; der Bauer lief in der Probe mit dem eingestellten Modell
- 7: erfüllt — das Fenster ruft 17 Befehle auf (`mod/hooks/harness.ts`), alle im Kern vorhanden (`mod/core/cli.mjs`); Beispieldaten nur noch in `mod/tests/beispiel.ts`; `claude plugin test mod`: 38 von 38 grün
- 8: erfüllt — Auftrag `docs/packages/harness-plugin-bau/auftraege/teil-7-einrichtung.md`; gebaut auf dem Zweig claude/harness-plugin-installer im Repo rootwork (Ablauf.cs und das Mac-Skript), lokal gesichert; Windows 318 grün, Mac-Skript 149 grün; am echten Rechner erst messbar, wenn der Stand auf main liegt
- 9: erfüllt — Gesamtlauf wie 4 und 7; Endstand in einem Wegwerf-Ordner zweimal nebeneinander installiert, geprüft, benutzt und entfernt; Messung in der Claude-App in `docs/packages/harness-plugin-bau/messungen.md`, Abschnitt 5
- 10: erfüllt — diese Prüfung; gesichert mit `100d100`; alles lokal gesichert, nichts hochgeladen; Bericht an den Owner am 21.12.2026
- Problem: Kein Knopf zeigt mehr Beispieldaten, jede offene Frage ist entschieden, ein Bauplan liegt vor (`docs/packages/harness-plugin-bau/bauplan.md`)
- Intent: Der Owner wurde zu keiner Entscheidung gefragt; jede steht in einfachen Worten mit Grund, Rückweg und Prüfergebnis in `docs/entscheidungen-orchestrator.md`
- Goal: Das Plugin läuft mit echten Daten und Befehlen, Sperren, Regeln, Agententypen, Arbeitswegen und Import und ließ sich frisch installieren (`docs/packages/harness-plugin-bau/messungen.md`, Abschnitt 5; `docs/liste-anzeigen-und-knoepfe.md`)
- Scope: Nichts auf main, kein Release, keine neue Anmeldung, der alte Harness ist unverändert, diese Werkbank ist nicht umgestellt (`docs/entscheidungen-orchestrator.md`, Fragen 36 und 37)
Offen: keine

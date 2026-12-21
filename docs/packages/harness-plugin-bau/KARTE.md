# Karte: Harness als Plugin: offene Fragen entscheiden und fertig bauen

**Weg:** einfach
**Status:** offen

**Problem:** Der Prototyp des Harness-Plugins zeigt Beispieldaten, hinter keinem Knopf läuft ein Befehl; 25 abgeleitete Punkte der Oberfläche, 13 Fragen an das Backend und die offenen Punkte der 35 Entscheidungen sind nicht entschieden, und es gibt keinen Bauplan für den ganzen Harness.
**Intent:** Der Harness wird ohne weitere Fragen an den Owner fertig, und trotzdem ist jede Entscheidung so getroffen, wie er und wir bisher entschieden haben, einzeln geprüft, in einfachen Worten nachzulesen und zurücknehmbar.
**Goal:** Jede offene Frage steht mit Entscheidung, Warum, Rückweg und dem Ergebnis eines eigenen Prüfers in `docs/entscheidungen-orchestrator.md`; der Harness läuft als Plugin mit echten Daten und Befehlen hinter jeder Anzeige und jedem Knopf der Liste, mit Sperren, Regeln, Agententypen, Arbeitswegen und Import, und lässt sich frisch installieren.
**Scope:** Drin: die Entscheidungsliste, der Bauplan und der Bau im Repo rootwork-harness-mod, die Einrichtung über den Installer auf einem eigenen Zweig, ein Gesamtlauf und eine frische Installation in einem Wegwerf-Ordner. Nicht drin: der Umbau der Karte in der Live-Anzeige auf kurz plus Link (baut die Frontend-Sitzung), Änderungen am alten Harness, Push auf main, Release, neue Anmeldungen, der Wechsel dieser Werkbank auf das neue Plugin.
**Auftrag:** „Lies user-projects/rootwork-harness-mod/docs/uebergabe-orchestrator.md und mach danach weiter. Wichtig: Betrachte jede offene Frage einzeln, entscheide sie selbst und lass jede Entscheidung von einem extra Agenten (Haiku, xhigh) prüfen: Ist sie Unsinn, redundant, gegen den Plan, passt sie zu dem, wie ich und wir bisher entschieden haben? Erst danach bauen. Alles kommt in die Entscheidungsliste, dann baust du den Harness fertig.“ (Owner, 21.12.2026)

## Plan

- [x] 1. Messen, was für die Entscheidungen fehlt: die Schnittstelle des Mods, den Installer und die Plugin-Installation ohne Bedienung, super-board samt seinen Prüfern, die alten Bausteine und die alten Einstellungen. Beleg: `messungen.md`.
- [x] 2. Jede offene Frage einzeln entscheiden (docs/klaerung.md, Abschnitt 10 der Liste, offene Punkte der 35 Entscheidungen), jede von einem eigenen Agenten (Haiku, Aufwand xhigh) prüfen lassen, bei Einwand neu entscheiden und erneut prüfen; alles in docs/entscheidungen-orchestrator.md. Beleg: `docs/entscheidungen-orchestrator.md`: 50 Entscheidungen, alle geprüft.
- [x] 3. Den Bauplan aus Liste und Entscheidungen schreiben: Teile, Dateien, Reihenfolge, wer baut. Beleg: `bauplan.md` und `auftraege/`.
- [ ] 4. Den Kern bauen: Speicher der Einstellungen über drei Ebenen, Zugangs-Profile, Arbeitsspeicher, Karten, Hinweise, Aktualisierung, Import, je Knopf ein Befehl mit einem Satz als Ergebnis.
- [ ] 5. Die Hooks bauen: die vier Sperren, der Arbeitsweg-Hinweis, die Regeln, die Helfer der Sitzungen und die Rollentabelle.
- [ ] 6. Die Agententypen und die Arbeitswege bauen: fünf Agenten, die Fassungen ohne Code von super-build, super-qa und super-review, der direkte Weg.
- [ ] 7. Das Fenster an die echten Daten und Befehle anschließen, nach dem Umbau der Frontend-Sitzung.
- [ ] 8. Die Einrichtung über den Installer bauen, auf einem eigenen Zweig.
- [ ] 9. Einen Gesamtlauf über alles Gebaute ausführen und das Plugin in einem Wegwerf-Ordner frisch installieren und messen.
- [ ] 10. Am Ende jeden Schritt und Problem, Intent, Goal und Scope mit Beleg prüfen, lokal committen, dem Owner berichten.

## Planprüfung vor Beginn

- Problem: Schritt 2 entscheidet alle offenen Fragen, Schritt 3 liefert den fehlenden Bauplan, Schritt 4 bis 7 bringen echte Daten und Befehle hinter die Anzeigen.
- Intent: Schritt 1 misst vor dem Entscheiden, Schritt 2 lässt jede Entscheidung von einem eigenen Agenten gegen die bisherigen Entscheidungen prüfen und hält den Rückweg fest.
- Goal: Schritt 2 liefert die Liste, Schritt 4 bis 8 bauen jeden genannten Teil, Schritt 9 misst die frische Installation.
- Scope: Schritt 7 wartet auf den Umbau der Frontend-Sitzung, Schritt 8 arbeitet auf einem eigenen Zweig, Schritt 10 sichert nur lokal; kein Schritt pusht auf main, liefert aus oder ändert den alten Harness.

## Prüfung am Ende

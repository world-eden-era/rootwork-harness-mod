# Karte: Fenster des Prototyps modern gestalten, Schalter für automatisches Aktualisieren

**Weg:** einfach
**Status:** offen

**Problem:** Das Seitenfenster des Prototyps besteht fast nur aus Text und Aufklappzeilen und wirkt dem Owner unübersichtlich und grafisch beschränkt; dazu hat die Sitzung empfohlen, die Wahl „Automatisch“ beim Aktualisieren zu streichen, was der Owner nicht will.
**Intent:** Der Owner soll auf einen Blick sehen, was der Harness gerade tut und wie es ihm geht, und alles Einstellbare an einem klaren Platz finden; die Wahl, ob automatisch aktualisiert wird, bleibt ein An/Aus-Schalter in seiner Hand.
**Goal:** Das Fenster hat oben einen Kopfstreifen mit drei Kacheln (Arbeitsspeicher, Version, Hinweise) und darunter die Reiter Live, Einstellungen, Profile und Harness, von denen immer einer sichtbar ist; der Inhalt steht in Karten mit Rahmen, Abständen und Statusmarken; „Automatisch aktualisieren“ ist ein An/Aus-Schalter; validate, tsc und alle Tests sind grün, und die Liste für das Backend stimmt mit dem neuen Aufbau überein.
**Scope:** Drin: Aufbau und Gestaltung des Fensters im Mod rootwork-harness-mod, der Schalter, die Tests und die zwei Dokumente docs/klaerung.md und docs/liste-anzeigen-und-knoepfe.md. Nicht drin: ein Backend, andere Repos, Push, die Handy-Fassung, neue Funktionen über die bestehenden Anzeigen und Knöpfe hinaus.
**Auftrag:** „Nein, automatisch auf keinen Fall weglassen. Das soll man an- oder ausstellen können.“ (Owner, 18.12.2026); „Nur grafisch gesehen ist das noch ganz furchtbar und unübersichtlich. Das ist halt mainly Text mit so komischen Aufklappdingern. Kriegt man das nicht in so ein richtig modernes Design?“ (Owner, 18.12.2026); „Reiter und Kopfstreifen (Empfehlung)“ (Owner im Fenster zum Aufbau, 18.12.2026) · Wahl des Weges: „Einfacher Weg“

## Plan

- [ ] 1. Den neuen Aufbau bauen: Kopfstreifen mit drei Kacheln (Arbeitsspeicher, Version, Hinweise) und die vier Reiter Live, Einstellungen, Profile, Harness, immer nur einer sichtbar; die Wahl des Reiters steht in $.state.
- [ ] 2. Die Inhalte als Karten mit Rahmen und Abständen gestalten: Live-Karten, Karten der Einstellungen (Arbeitsweg und Profil, je Agententyp, Sperren, Arbeitsspeicher-Untergrenze), Profilkarten, Karte des Harness; Zustände als farbige Marken.
- [ ] 3. Den Schalter „Automatisch aktualisieren“ mit An und Aus einbauen und die Wörter in woerter.ts anpassen.
- [ ] 4. Die Tests an den neuen Aufbau anpassen und `claude plugin validate`, `claude plugin test` und `tsc -p mod --noEmit` laufen lassen.
- [ ] 5. docs/klaerung.md (Entscheidungen vom 18.12.2026, Aufbau, Schalter) und docs/liste-anzeigen-und-knoepfe.md (neuer Aufbau, Ort der Untergrenze) nachziehen.
- [ ] 6. Am Ende jeden Schritt und Problem, Intent, Goal und Scope mit Beleg prüfen, die Karte schließen und lokal committen; das Ansehen in der Desktop-App bleibt beim Owner.

## Planprüfung vor Beginn

- Problem: Schritt 1 und Schritt 2 ersetzen den Text mit Aufklappzeilen durch Kopfstreifen, Reiter und Karten, und Schritt 3 stellt den vom Owner gewollten Schalter her.
- Intent: Der Kopfstreifen aus Schritt 1 zeigt den Zustand auf einen Blick, Schritt 2 gibt dem Einstellbaren einen klaren Platz, und Schritt 3 lässt das automatische Aktualisieren in der Hand des Owners.
- Goal: Schritt 1 bis 3 bauen genau das beschriebene Fenster, Schritt 4 prüft es mit validate, tsc und den Tests, Schritt 5 hält die Liste für das Backend aktuell.
- Scope: Kein Schritt baut ein Backend, pusht oder ändert andere Repos; Schritt 5 fasst nur die zwei Dokumente des Prototyps an, und Schritt 6 überlässt dem Owner das Ansehen.

## Prüfung am Ende

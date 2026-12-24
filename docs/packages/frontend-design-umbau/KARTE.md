# Karte: Fenster des Prototyps modern gestalten, Schalter für automatisches Aktualisieren

**Weg:** einfach
**Status:** geht seit dem 24.12.2026 in Karte 1 auf GitHub weiter (https://github.com/world-eden-era/rootwork-harness-mod/issues/1, Schritte „Leiste und Fenster“ und „in der App ansehen“); hier wird nichts mehr abgehakt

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

Geprüft am 2026-12-18

- 1: erfüllt — `mod/hooks/kopfstreifen.tsx` (drei Kacheln), `mod/hooks/abschnitte.ts` (vier Reiter), `mod/hooks/fenster.tsx` (genau ein Reiter sichtbar, Wahl in $.state über `mod/hooks/zustand.ts`, Wert `reiter` im Vertrag `mod/types/index.d.ts`); Test „Fenster: immer nur ein Reiter ist sichtbar“ in `mod/tests/fenster.test.tsx` grün; Commit `bc188ea`
- 2: erfüllt — `mod/hooks/stil.ts` (KARTE_BOX, WARN_KARTE_BOX), eingesetzt in `mod/hooks/abschnitt-live.tsx`, `mod/hooks/abschnitt-einstellungen.tsx`, `mod/hooks/abschnitt-profile.tsx`, `mod/hooks/abschnitt-harness.tsx`, `mod/hooks/abschnitt-rechner.tsx`, `mod/hooks/abschnitt-hinweise.tsx`; Tests prüfen den Rahmen (borderStyle round) an Live-Karte, Agentenkarte und Profil; die Untergrenze des Arbeitsspeichers (2, 3, 4 GB) liegt als Rahmen im Reiter Einstellungen auf der Ebene Harness und bleibt wählbar
- 3: erfüllt — `mod/hooks/abschnitt-harness.tsx` und `mod/hooks/woerter.ts` (Schalter „Automatisch aktualisieren“ mit „An“ und „Aus“, Vorgabe „Aus“); Test „Harness: Version, Aktualisieren, der Schalter …“ wählt An und wieder Aus, grün
- 4: erfüllt — `claude plugin validate mod` → „Validation passed with warnings“ (nur: kein Symbol im Manifest); `claude plugin test mod` → „21 pass, 0 fail“; `tsc -p mod --noEmit` mit dem tsc aus dem Projekt rootwork → Ausgang 0, keine Meldung; Test auf verbotene Wörter im Fenstertext aller vier Reiter grün
- 5: erfüllt — `docs/klaerung.md` (Entscheidung 7 „Aufbau und Aussehen des Fensters“ mit Wortlaut, Offene Fragen 5 und 8 angepasst) und `docs/liste-anzeigen-und-knoepfe.md` (Kopfstreifen, Reiter, Schalter An und Aus, neuer Ort der Untergrenze); Commit `bc188ea`
- 6: erfüllt — Plan und die vier Punkte unten mit Beleg geprüft, Commit `bc188ea` nur lokal, nichts gepusht; das Ansehen in der Desktop-App bleibt beim Owner (so im Plan festgelegt)
- Problem: Der Text mit Aufklappzeilen ist durch Kopfstreifen, vier Reiter und Rahmenkarten ersetzt (`mod/hooks/fenster.tsx`, `mod/hooks/kopfstreifen.tsx`), und „Automatisch“ ist als An/Aus-Schalter erhalten statt gestrichen (`mod/hooks/abschnitt-harness.tsx`); ob es auf dem Bildschirm modern aussieht, ist nicht belegt, denn nur der Owner sieht die Desktop-App
- Intent: Der Zustand steht auf einen Blick oben (`mod/hooks/kopfstreifen.tsx`: Arbeitsspeicher, Version, Hinweise), das Einstellbare hat einen Reiter (`mod/hooks/abschnitt-einstellungen.tsx`), und das automatische Aktualisieren liegt als Schalter in der Hand des Owners (`mod/hooks/woerter.ts`)
- Goal: Das beschriebene Fenster ist gebaut; `claude plugin test mod` → „21 pass, 0 fail“, `tsc -p mod --noEmit` → Ausgang 0, `claude plugin validate mod` → bestanden; die Liste für das Backend stimmt mit dem Aufbau überein (`docs/liste-anzeigen-und-knoepfe.md`, `docs/klaerung.md`)
- Scope: Kein Backend (`mod/hooks/beispieldaten.ts` hält weiter nur Beispielwerte), kein Push, keine Änderung an anderen Repos, am alten Harness oder an Rootwork; der erste Stand des Repos liegt gepusht (`ef3cd06`), alles danach nur lokal
Offen: DEINE HANDLUNG: den umgebauten Mod in der Desktop-App ansehen (⬈ in der Leiste über dem Eingabefeld, oder der Befehl rootwork-harness) und sagen, was noch nicht modern genug aussieht; DEINE ENTSCHEIDUNG: die acht abgeleiteten Punkte in docs/klaerung.md, Empfehlung: alle wie eingebaut lassen; ICH: nach deinem Ansehen anpassen, die Karte frontend-prototyp schließen und den Verweis im dev-mods-Ordner entfernen

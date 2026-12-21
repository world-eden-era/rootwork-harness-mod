# Karte: Neuen Harness auf main hochladen und von dort messen

**Weg:** einfach
**Status:** abgeschlossen

**Problem:** Der fertige neue Harness liegt nur auf diesem Rechner; der Installer holt ihn vom Hauptzweig auf GitHub, dort liegt aber erst eine Startseite. Ob er sich von dort einrichten lässt, ist nicht gemessen.
**Intent:** Der Stand ist gesichert und für den Installer erreichbar, und vor einer Auslieferung ist an diesem Rechner belegt, dass die Einrichtung mit dem echten Repo gelingt.
**Goal:** Der Hauptzweig des Repos rootwork-harness-mod trägt den fertigen Stand; eine frische Einrichtung aus diesem Repo und der Schritt des Installers sind in einem Wegwerf-Ordner auf diesem Rechner gemessen; die Roadmap nennt den neuen Stand.
**Scope:** Drin: Prüfung auf Zugangsdaten, Hochladen des Repos rootwork-harness-mod auf main, Messung aus GitHub in einem Wegwerf-Ordner, Roadmap. Nicht drin: Auslieferung des Installers, Leserechte im Repo, Umstellen dieser Werkbank, Hochladen anderer Repos.
**Auftrag:** „Ja, hochladen“ (Owner, 21.12.2026, auf die Frage „Soll ich den neuen Harness auf main hochladen: „Ja, hochladen“ oder „Noch nicht“?“)

## Plan

- [x] 1. GitHub neu holen und alle neuen Stände auf Zugangsdaten prüfen, bevor etwas hochgeht. Beleg: 0 Stände hinter GitHub, 64 voraus; 534 Dateistände nach acht Mustern durchsucht: kein eigener Schlüssel, zwei harmlose Treffer (öffentliche Firebase-Kennung von Excalidraw in `mod/core/roadmap/template.html`, Beispiel-IBAN in `tests/privacy-lesen.test.mjs`).
- [x] 2. Den Hauptzweig von rootwork-harness-mod ohne Zwang hochladen und den Stand auf GitHub gegenlesen. Beleg: `git push origin main` ohne Zwang lief durch; `gh api repos/world-eden-era/rootwork-harness-mod/commits/main` nennt denselben Stand wie der lokale Hauptzweig, die Wurzel zeigt `.gitattributes .gitignore README.md docs install.mjs mod package.json tests`; nach erneutem `git fetch` am 21.12.2026 zählt `git rev-list --count` 0 Stände hinter und 0 vor GitHub.
- [x] 3. Den Harness aus GitHub frisch holen, in einem Wegwerf-Ordner mit eigenem Benutzerordner einrichten, prüfen, aktualisieren und wieder entfernen. Beleg (Messskript im Scratchpad, Aufruf `accounts run --konto person -- node von-github.mjs <Ordner> a|b`, 21.12.2026): wie der Installer mit `gh repo clone` geladen (2,1 s), eingerichtet (6,1 s, Version 1.0.0-alpha.1, bei Claude im eigenen Benutzerordner eingetragen), zweiter Lauf ändert nichts, Nachsehen ohne Netz und mit Netz antworten, Prüfung „Alles in Ordnung“, Entfernen klappt. Eine ältere Fassung aktualisiert sich von GitHub (5,9 s): der neue Code liegt danach in der eingesetzten Fassung, ein zweites Nachsehen meldet die neueste Version, nach dem Entfernen bleibt nur `settings.json`. Der echte Claude-Ordner dieses Rechners blieb in beiden Läufen unverändert. Ohne eigene Anmeldung nimmt ein neuer Harness im Modus „Übergang“ die GitHub-Anmeldung des Rechners (so gebaut, `mod/core/accounts/bind.mjs`); der Fall „kein Zugang“ ließ sich darum hier nicht nachstellen.
- [x] 4. Den Schritt „Harness in Claude einrichten“ des gebauten Installers ohne Fenster gegen das echte Repo messen. Beleg (21.12.2026): `node scripts/build-installer.mjs --check` im Installer-Zweig von Rootwork meldet „Datei, Manifest und Quellen passen zueinander“; die gebaute Datei lief mit `--auto` in einer Wegwerf-Kopie des Tests `src/test/installerWerkzeuge.test.ts` (Wegwerf-Profil, Ersatzprogramme), nur `gh repo clone world-eden-era/rootwork-harness-mod`, git und `claude plugin` gingen an die echten Programme. Ergebnis: Ende 0 nach 12,6 s, „[plugin-einrichten] Fertig: eingerichtet“, „[ende] Fertig. Alles ist installiert.“, das Plugin liegt im Harness (Version 1.0.0-alpha.1), der Ladeordner ist danach weg, der echte Claude-Ordner blieb unverändert. Die Kopie ist gelöscht, der Zweig ist sauber.
- [x] 5. Die Roadmap nachtragen und unter derselben Adresse veröffentlichen; die eigenen Reste löschen. Beleg (21.12.2026): `docs/roadmap/projekt.json` im Zweig claude/roadmap-4b-umbau von rootwork-harness nach dem Einführen von GitHub nachgetragen (Punkte „Auf main nach dem Wort des Owners“ und „Installer mit dem echten Repo auf diesem Rechner messen“ erledigt, Stand neu, `GELESEN` neu) und allein committet; in der vorher gelesenen Online-Fassung nur der Block des Harness ersetzt, die übrigen 20 Projekte blieben, wie sie online standen; unter https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw als Version 144 aktualisiert und gegengelesen. Gelöscht: die Wegwerf-Ordner und Ergebnisse der Messungen im Scratchpad, die Kopie des Installer-Tests und die Kopie der Seite.

## Planprüfung vor Beginn

- Problem: Schritt 2 bringt den Stand auf GitHub, Schritt 3 und 4 messen, ob er sich von dort einrichten lässt.
- Intent: Schritt 1 prüft vor dem Hochladen, Schritt 3 und 4 belegen die Einrichtung an diesem Rechner vor jeder Auslieferung.
- Goal: Schritt 2 füllt den Hauptzweig, Schritt 3 und 4 liefern die Messung, Schritt 5 trägt den Stand ein.
- Scope: Schritt 2 lädt nur dieses eine Repo hoch, Schritt 3 und 4 arbeiten in Wegwerf-Ordnern; kein Schritt liefert den Installer aus, ändert Rechte, stellt die Werkbank um oder lädt ein anderes Repo hoch.

## Prüfung am Ende

Geprüft am 2026-12-21

- 1: erfüllt — `docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitt 1: 534 Dateistände nach acht Mustern durchsucht, kein eigener Schlüssel
- 2: erfüllt — `docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitt 2: Hochladen ohne Zwang, auf GitHub gegengelesen, danach 0 Stände hinter und 0 vor GitHub
- 3: erfüllt — `docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitt 3; Weg in `mod/core/update/latest.mjs` und `mod/core/update/place.mjs`: aus GitHub eingerichtet, zweiter Lauf ohne Änderung, eine ältere Fassung aktualisiert sich, Entfernen lässt nur die Einstellungsdatei, echter Claude-Ordner unverändert
- 4: erfüllt — `docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitt 4: gebaute Installer-Datei passt zu den Quellen, Lauf mit `--auto` gegen das echte Repo mit Ende 0 und „[plugin-einrichten] Fertig: eingerichtet“
- 5: erfüllt — `docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitt 5: die Projektdatei der Roadmap im Repo rootwork-harness nachgetragen und committet, Roadmap Version 144 unter derselben Adresse, eigene Reste gelöscht
- Problem: Der fertige Stand liegt auf dem Hauptzweig von GitHub, seine Einrichtung von dort ist gemessen (`docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitte 2 bis 4)
- Intent: Vor dem Hochladen geprüft, vor jeder Auslieferung an diesem Rechner belegt (`docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitte 1, 3 und 4)
- Goal: Hauptzweig trägt den Stand, frische Einrichtung und Installer-Schritt sind in Wegwerf-Ordnern gemessen, die Roadmap nennt den Stand (`docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitte 2 bis 5)
- Scope: Nur dieses Repo hochgeladen; Installer nicht ausgeliefert, keine Rechte geändert, Werkbank nicht umgestellt, kein anderes Repo hochgeladen (`docs/packages/harness-plugin-hochladen/messungen.md`, Abschnitte 4 und 5)
Offen: keine

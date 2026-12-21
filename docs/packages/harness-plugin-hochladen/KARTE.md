# Karte: Neuen Harness auf main hochladen und von dort messen

**Weg:** einfach
**Status:** offen

**Problem:** Der fertige neue Harness liegt nur auf diesem Rechner; der Installer holt ihn vom Hauptzweig auf GitHub, dort liegt aber erst eine Startseite. Ob er sich von dort einrichten lässt, ist nicht gemessen.
**Intent:** Der Stand ist gesichert und für den Installer erreichbar, und vor einer Auslieferung ist an diesem Rechner belegt, dass die Einrichtung mit dem echten Repo gelingt.
**Goal:** Der Hauptzweig des Repos rootwork-harness-mod trägt den fertigen Stand; eine frische Einrichtung aus diesem Repo und der Schritt des Installers sind in einem Wegwerf-Ordner auf diesem Rechner gemessen; die Roadmap nennt den neuen Stand.
**Scope:** Drin: Prüfung auf Zugangsdaten, Hochladen des Repos rootwork-harness-mod auf main, Messung aus GitHub in einem Wegwerf-Ordner, Roadmap. Nicht drin: Auslieferung des Installers, Leserechte im Repo, Umstellen dieser Werkbank, Hochladen anderer Repos.
**Auftrag:** „Ja, hochladen“ (Owner, 21.12.2026, auf die Frage „Soll ich den neuen Harness auf main hochladen: „Ja, hochladen“ oder „Noch nicht“?“)

## Plan

- [x] 1. GitHub neu holen und alle neuen Stände auf Zugangsdaten prüfen, bevor etwas hochgeht. Beleg: 0 Stände hinter GitHub, 64 voraus; 534 Dateistände nach acht Mustern durchsucht: kein eigener Schlüssel, zwei harmlose Treffer (öffentliche Firebase-Kennung von Excalidraw in `mod/core/roadmap/template.html`, Beispiel-IBAN in `tests/privacy-lesen.test.mjs`).
- [ ] 2. Den Hauptzweig von rootwork-harness-mod ohne Zwang hochladen und den Stand auf GitHub gegenlesen.
- [ ] 3. Den Harness aus GitHub frisch holen, in einem Wegwerf-Ordner mit eigenem Benutzerordner einrichten, prüfen, aktualisieren und wieder entfernen.
- [ ] 4. Den Schritt „Harness in Claude einrichten“ des gebauten Installers ohne Fenster gegen das echte Repo messen.
- [ ] 5. Die Roadmap nachtragen und unter derselben Adresse veröffentlichen; die eigenen Reste löschen.

## Planprüfung vor Beginn

- Problem: Schritt 2 bringt den Stand auf GitHub, Schritt 3 und 4 messen, ob er sich von dort einrichten lässt.
- Intent: Schritt 1 prüft vor dem Hochladen, Schritt 3 und 4 belegen die Einrichtung an diesem Rechner vor jeder Auslieferung.
- Goal: Schritt 2 füllt den Hauptzweig, Schritt 3 und 4 liefern die Messung, Schritt 5 trägt den Stand ein.
- Scope: Schritt 2 lädt nur dieses eine Repo hoch, Schritt 3 und 4 arbeiten in Wegwerf-Ordnern; kein Schritt liefert den Installer aus, ändert Rechte, stellt die Werkbank um oder lädt ein anderes Repo hoch.

## Prüfung am Ende

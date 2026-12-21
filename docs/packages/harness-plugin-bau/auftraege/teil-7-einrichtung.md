# Teil 7: Einrichten, Aktualisieren, Umstellen

**Dateien in M:** `install.mjs`, `mod/core/update/`, `mod/core/switch/`, `tests/install-*.test.mjs`, `tests/update-*.test.mjs`, `tests/switch-*.test.mjs`
**Dateien im Repo rootwork:** ein eigener Zweig `claude/harness-plugin-installer` von `origin/main` in einer eigenen Arbeitskopie `W/user-projects/rootwork/.claude/worktrees/harness-plugin-installer`; nie `main`, nie hochladen
**Fragen:** 24, 25, 35, 36, 37, 45 (was der Installer mitbringt); aus dem Plan (`W/docs/packages/neubau-funktionsliste/entscheidungen.md`) die Punkte 1 bis 4

**Vorlagen:** `W/harness-core/self-update/` (`update-cli.mjs` und was es lädt), das Setup-Programm des alten Harness (Pfad in `messungen.md`, Abschnitt 5, Quellbaum `W/user-projects/rootwork-harness`); im Repo rootwork `tools/installer/*.cs`, `tools/installer/mac/rootwork-installer.sh`, `tools/helper.mjs` (Stellen in `messungen.md`, Abschnitt 5) und die Tests `src/test/installer*.test.ts`.

1. `install.mjs`: richtet den Harness in einem Ordner ein, ohne Oberfläche und ohne Rückfrage: Plugin nach `.rootwork-harness/plugin/rootwork-harness` kopieren, `marketplace.json` mit eigenem Namen erzeugen, bei Claude eintragen (Marktplatz und `--scope local`), Einstellungen anlegen, wenn es keine gibt, Projekte eintragen, Git-Ausnahmen setzen, alles in `install.json` festhalten. Ein zweiter Lauf ändert nichts. `--entfernen` nimmt nur weg, was in `install.json` steht; Einstellungen, Anmeldungen und Projekte bleiben. Neben dem alten Harness eingerichtet lässt er dessen Dateien unberührt (Frage 37).
2. `core/update/`: Bereich `aktualisierung` (stand, jetzt) und `session-start.mjs`: neueste Fassung auf GitHub nachsehen, in einen Nebenordner laden, prüfen, tauschen, die vorige Fassung behalten; bei „automatisch“ beim Start einer Sitzung, sonst nur Hinweis (Frage 25, 36).
3. `core/switch/`: Bereich `umstellung` (stand, einschalten, zurueck): schaltet in einem Harness-Ordner die Hooks des alten Harness ab und die des Plugins ein, sichert vorher, macht es mit einem Befehl rückgängig. Nur ein Mensch darf es (`person: true`).
4. Installer im Repo rootwork: ein Schritt nach „Harness installieren“ ruft `install.mjs`; Erkennung „installiert“, Aktualisieren, Reparieren und Deinstallieren kennen das Plugin; Windows und Mac gleich. Die Oberfläche bekommt nur die Wörter, die sie dafür braucht. Bauen und prüfen mit `node scripts/build-installer.mjs --build` und `--check`.

Tests richten nur in Wegwerf-Ordnern ein, mit eigenem Konfigurationsordner für Claude; nie im echten Benutzerordner, nie in W.

**Fertig**, wenn Einrichten, zweites Einrichten, Aktualisieren aus einem örtlichen Ersatz, Umstellen und zurück sowie Entfernen in den Tests grün sind, zwei Harnesse nebeneinander je ihr eigenes Plugin laden (`claude plugin list --json` in beiden Ordnern) und die Installer-Tests im Repo rootwork grün sind. Commit in beiden Repos nur mit deinen Pfaden, nichts hochladen.

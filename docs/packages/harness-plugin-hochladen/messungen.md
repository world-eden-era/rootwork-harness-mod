# Messungen zur Karte „Neuen Harness auf main hochladen und von dort messen“

Alle Messungen am 21.12.2026 auf diesem Rechner. Die Messskripte lagen im Scratchpad der Sitzung „Rootwork-Harness Orchestrator“ und liefen mit
`node harness-core/accounts/accounts.mjs run --konto person -- …`; ausgegeben wurden nie Werte einer Anmeldung.

## 1. Inhalt vor dem Hochladen

- `git fetch` und `git rev-list --count`: 0 Stände hinter GitHub, 64 voraus, alle vom eigenen Git-Namen.
- Ein Suchskript ging über alle 534 Dateistände der noch nicht hochgeladenen Stände, mit acht Mustern für Schlüssel, Tokens und Kontonummern.
  Ergebnis: kein eigener Schlüssel. Zwei Treffer sind harmlos: die öffentliche Firebase-Kennung von Excalidraw in `mod/core/roadmap/template.html`
  und eine bekannte Beispiel-IBAN in `tests/privacy-lesen.test.mjs`.

## 2. Hochladen

- `git push origin main` ohne Zwang lief durch.
- `gh api repos/world-eden-era/rootwork-harness-mod/commits/main` nennt denselben Stand wie der lokale Hauptzweig. Die Wurzel auf GitHub zeigt
  `.gitattributes .gitignore README.md docs install.mjs mod package.json tests`.
- Nach einem erneuten `git fetch` am Abend: 0 Stände hinter und 0 vor GitHub.

## 3. Einrichten und Aktualisieren aus GitHub

Wegwerf-Ordner mit eigenem Benutzerordner (USERPROFILE, HOME, APPDATA, LOCALAPPDATA, TEMP umgelenkt), zwei Läufe nebeneinander.

Lauf A, wie der Installer:

| Schritt | Ergebnis | Dauer |
|---|---|---|
| `gh repo clone world-eden-era/rootwork-harness-mod … -- --depth 1` | Ende 0, Stand von main | 2,1 s |
| `node install.mjs install --target <Harness> --json` | ok: eingerichtet, Version 1.0.0-alpha.1, Projekt „beispiel“ eingetragen, bei Claude eingetragen | 6,1 s |
| derselbe Aufruf noch einmal | ok: „Es war schon alles eingerichtet … Nichts wurde geändert.“ | 4,0 s |
| `harness aktualisierung stand` (ohne Netz) | ok: Version 1.0.0-alpha.1 | 0,1 s |
| `harness aktualisierung jetzt` | ok: „Du hast die neueste Version (1.0.0-alpha.1).“ | 2,7 s |
| `install.mjs doctor` | ok: „Alles in Ordnung.“ | 1,4 s |
| `install.mjs uninstall` | ok: entfernt; Einstellungen, Anmeldungen und Projekte bleiben | 2,9 s |

Die eingesetzte Fassung liegt unter `.rootwork-harness/plugin/rootwork-harness/` im Harness-Ordner.

Lauf B, eine ältere Fassung (Stand vor `terminalCommand` in `mod/core/lib/root.mjs`) aktualisiert sich selbst:

| Schritt | Ergebnis | Dauer |
|---|---|---|
| ältere Fassung einrichten | ok; der neue Code fehlt, wie erwartet | 7,2 s |
| `harness aktualisierung jetzt` | ok: „Der Harness ist jetzt auf Version 1.0.0-alpha.1.“; der neue Code liegt danach in der eingesetzten Fassung, die alte bleibt in `plugin-vorher` | 5,9 s |
| noch einmal nachsehen | ok: „Du hast die neueste Version (1.0.0-alpha.1).“ | 2,8 s |
| `install.mjs doctor` | ok: „Alles in Ordnung.“ | 1,4 s |
| `install.mjs uninstall` | ok; im Ordner `.rootwork-harness` bleibt nur `settings.json` | 3,0 s |

Der Aktualisierungsweg steht in `mod/core/update/latest.mjs` (Klonen, Prüfen, Einspielen) und `mod/core/update/place.mjs` (Tausch mit `plugin-neu`
und `plugin-vorher`). In beiden Läufen blieben `settings.json`, `plugins/known_marketplaces.json` und `plugins/installed_plugins.json` im echten
Claude-Ordner dieses Rechners unverändert (Prüfsummen vorher und nachher gleich).

Ohne eigene Anmeldung nimmt ein neuer Harness im Modus „Übergang“ die GitHub-Anmeldung des Rechners (`mod/core/accounts/bind.mjs`, aus dem alten
Harness übernommen). Der Fall „kein Zugang“ ließ sich darum auf diesem Rechner nicht nachstellen.

## 4. Schritt „Harness in Claude einrichten“ des gebauten Installers

- Zweig claude/harness-plugin-installer im Repo rootwork, 0 Stände hinter dem Hauptzweig von GitHub.
- `node scripts/build-installer.mjs --check`: „Installer: Datei, Manifest und Quellen passen zueinander.“
- Die gebaute Datei `public/installer/Rootwork-Installer.exe` lief mit `--auto` in einer Wegwerf-Kopie des Tests `src/test/installerWerkzeuge.test.ts`
  (Wegwerf-Profil, Ersatzprogramme). Nur drei Dinge gingen an die echten Programme: `gh repo clone world-eden-era/rootwork-harness-mod` mit der
  Anmeldung des Kontos person, git und `claude plugin`.
- Ergebnis: Ende 0 nach 12,6 s für den ganzen Lauf; „[plugin-einrichten] Fertig: eingerichtet“; „[ende] Fertig. Alles ist installiert.“; das Plugin
  liegt im Harness des Wegwerf-Profils (Version 1.0.0-alpha.1); der Ladeordner ist danach weg; der echte Claude-Ordner blieb unverändert.
- Die Kopie des Tests ist gelöscht, der Zweig hat keine ungesicherte Datei.

## 5. Roadmap

- `docs/roadmap/projekt.json` im Zweig claude/roadmap-4b-umbau von rootwork-harness: erst den Hauptzweig von GitHub eingeführt, dann die Punkte
  „Auf main nach dem Wort des Owners“ und „Installer mit dem echten Repo auf diesem Rechner messen“ erledigt, den Stand neu geschrieben, `GELESEN` neu;
  nur diese Datei committet.
- Die Online-Fassung vorher gelesen; nur der Block des Harness ersetzt, die übrigen 20 Projekte blieben, wie sie online standen.
- https://claude.ai/artifact/XFYUAwoGwpv5QW2odLEiXw als Version 144 aktualisiert; gegengelesen: der neue Stand steht darin, die Daten der anderen
  Projekte sind noch da.
- Gelöscht: die Wegwerf-Ordner und Ergebnisse der Messungen, die Kopie des Installer-Tests und die Kopie der Seite.

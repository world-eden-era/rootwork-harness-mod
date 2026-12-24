# Bauplan: der Harness als Plugin

Stand 21.12.2026. Quellen: die 35 Entscheidungen des Owners (`W/docs/packages/neubau-funktionsliste/entscheidungen.md`), der Beschluss zum Kartenmodell daneben, die Liste der Anzeigen und Knöpfe (`docs/liste-anzeigen-und-knoepfe.md`), die Entscheidungsliste (`docs/entscheidungen-orchestrator.md`, „Frage N“) und die Messungen (`messungen.md`). Widerspricht dieser Plan einer Entscheidung, gilt die Entscheidung.

**Was hier nicht nachzulesen ist:** Die 35 Entscheidungen des Owners und der Beschluss zum Kartenmodell liegen nur auf dem anderen Rechner, in der Werkbank `rootwork-harness-live-1` unter `docs/packages/neubau-funktionsliste/`. Auf GitHub liegen sie nicht (nachgesehen am 24.12.2026 in allen Zweigen von `rootwork-harness` und `rootwork-harness-setup`). Wo es auf ihren Wortlaut ankommt, zitiert ihn `docs/entscheidungen-orchestrator.md` als „Im Plan steht: …“. Was seit dem 24.12.2026 anders gilt, steht dort in Teil 5 und geht diesem Bauplan vor.

W = Werkbank `rootwork-harness-live-1`, M = dieses Repo, H = der Harness-Ordner einer Installation.

## 1. Regeln für jeden, der hier baut

1. **Kopieren, nicht nachbauen.** Jeder Teil nennt seine Vorlage. Neu geschrieben wird nur, was in der Vorlage fehlt oder zu verwoben ist.
2. **Einstellbar, nichts fest verdrahtet.** Jede Schwelle und Liste steht in `core/lib/defaults.mjs` und lässt sich in den Einstellungen überschreiben.
3. **Plain Node, keine Abhängigkeiten.** ES-Module (`.mjs`), Pfade mit `path.join`, Verhalten je Betriebssystem hinter `process.platform`. Datei- und Bezeichnernamen im Kern englisch, Texte an Menschen deutsch; die Datenform des Fensters bleibt die aus `mod/types/index.d.ts`.
4. **Nie ein Geheimnis ausgeben.** Kein Token, kein Schlüssel, kein Dateiinhalt aus `.accounts/` oder `.secrets/` in Ausgabe, Protokoll oder Test.
5. **Tests ohne echtes Benutzerprofil.** Jeder Test legt H und Benutzerordner in einem Wegwerf-Ordner an und löscht ihn; GitHub, Claude und Ollama werden ersetzt.
6. **Jeder ändert nur seine Dateien** (Abschnitt 4), sichert nur eigene Pfade (`git commit -m … -- <eigene Pfade>`) und lädt nichts hoch.
7. **Texte ohne Geschichte.** Kein „früher war das …“, keine Fundnummern in Texten für Menschen.

## 2. Aufbau

```
M/
  install.mjs                 Einrichtung: install | status | doctor | update | uninstall, --target <H> --json
  package.json                nur Skripte: test, check
  tests/                      Tests des Kerns (node --test)
  mod/                        das Plugin
    .claude-plugin/plugin.json   Name rootwork-harness
    hooks/hooks.json             modules (Fenster) und klassische Hooks
    hooks/*.tsx, *.ts            Leiste und Fenster
    core/cli.mjs                 der eine Befehl des Harness
    core/hook.mjs                der eine Einstieg für alle klassischen Hooks
    core/lib/                    Ort, Einstellungen, Vorgaben, Sperrdatei, Programme starten, Ergebnis
    core/cards/ sessions/        Karten auf GitHub, Sitzungen
    core/importer/ roadmap/      Import, Roadmap-Seite
    core/accounts/ profiles/     Konten, Zugangs-Profile
    core/guards/ rules/          Sperren, Regelblock
    core/repo/ system/ models/   Git-Stand, Arbeitsspeicher, Modelle
    core/privacy/                Lese-Auftrag über die Anmeldung der Firma
    core/update/ switch/         Aktualisieren, Umstellen vom alten Harness
    core/window/                 die Daten des Fensters in einem Stück
    bin/harness, harness.cmd     derselbe Befehl kurz im Terminal einer Sitzung
    agents/                      planer, bauer, pruefer, tester
    skills/                      die Arbeitswege, Planen, Bauen, Testen und Prüfen ohne Code, Import, Sichern, Roadmap
```

In einer Installation:

```
H/
  .rootwork-harness/settings.json      Einstellungen (Frage 22)
  .rootwork-harness/plugin/            Marktplatz-Ordner: .claude-plugin/marketplace.json (erzeugt, Name aus `marketName(H)`) und rootwork-harness/ (= mod/)
  .claude/settings.local.json          eine Zeile enabledPlugins, dieselbe in jedem bekannten Projekt und jeder Arbeitskopie
  .rootwork-harness/install.json       was die Einrichtung angelegt hat (`state.json`, `backups/` und `transactions/` daneben gehören dem alten Harness)
  .accounts/ .secrets/ runtime/        wie bisher; runtime/harness/ für Sitzungen, Protokoll, Sperrdateien
  .claude/                             eigene Regeln und Zusätze dieses Harness; das Setup rührt sie nie an (Frage 39)
  user-projects/                       die Projekte
```

## 3. Verträge zwischen den Teilen

**Der Harness-Ordner (`core/lib/root.mjs`).** `findHarness({ cwd, env, root })` liefert den Harness, zu dem das Plugin an seinem Ort gehört, wenn `cwd` darin liegt, sonst `null`; `requireHarness` wirft stattdessen einen Satz. Beim Entwickeln mit `--plugin-dir` erlaubt `ROOTWORK_HARNESS_DEV=1` einen anderen Ort. `projectOf(H, cwd)` nennt das Projekt (bei einer Arbeitskopie das Repo, aus dem sie stammt), `projectDir`, `runtimeDir(H)` = `H/runtime/harness`. `oldHarnessActive(H)` meldet, ob die Hooks des alten Harness noch laufen (Frage 37).

**Einschalten je Ordner (`core/lib/enable.mjs`).** `marketName(H)`, `pluginKey(H)`, `enableFolder(H, dir)`, `disableFolder(H, dir)`, `foldersOf(H, settings)`, `missingFolders(H, settings)`. Projekte trägt `registerProject(ctx, id, ordner)` aus `core/projects/commands.mjs` ein; auch der Import benutzt das.

**Einstellungen (`core/lib/settings.mjs`).** `readSettings(H)` mit allen Vorgaben, `updateOwn(H, change)` (Sperrdatei, Nebendatei, umbenennen), `setField(H, { ebene, id, feld, wert })`, `effective(settings, { sitzung, projekt }, feld)` → `{ wert, ebene, id }`, `effectiveAgent(settings, target, typ)`, `value(settings, "live.taktSekunden")`. Vorgabe, erlaubte Werte und Erklärung jeder Einstellung stehen in `core/lib/defaults.mjs`; wer eine neue braucht, meldet sie dem Orchestrator, der sie dort einträgt.

**Der Befehl (`core/cli.mjs`).** `harness <bereich> <befehl> [--schalter wert] [--json]`. Mit `--json` genau eine Zeile `{ "ok": true|false, "satz": "…", "daten": … }`; der Satz ist für Menschen und steht oben im Fenster (Frage 23). Ausgang 0 bei `ok`, sonst 1. Jeder Bereich ist ein Modul `core/<ordner>/commands.mjs` mit `export const commands = { name: { hilfe, person?, run(ctx, args) } }`; die Bereiche und ihre Ordner stehen in `AREAS`. `ctx` hat `harness, cwd, env, pluginRoot, version, session, project, person, settings, reload()`. Fehler für Menschen sind `HarnessError(satz, code)` aus `core/lib/result.mjs`, Erfolg ist `done(satz, daten)`. Vorbild für den Aufbau: `core/settings/commands.mjs` und `core/projects/commands.mjs`.

**Was nur ein Mensch ändert.** Felder mit `person: true` in `defaults.mjs` und Befehle mit `person: true` lehnt der Befehl in einer Sitzung ab. Ein Mensch ist: das Fenster (startet mit `ROOTWORK_HARNESS_FENSTER=1`) oder ein Terminal außerhalb von Claude (kein `CLAUDECODE`). `guards/settings.mjs` hält in Sitzungen an, was das umgeht: direktes Schreiben an `settings.json` und Befehle, die `ROOTWORK_HARNESS_FENSTER` setzen oder `CLAUDECODE` entfernen (Frage 1).

**Hooks (`core/hook.mjs`).** Ein Einstieg für alle Ereignisse. Die Liste `HANDLERS` nennt je Ereignis die Module; jedes exportiert `handle(input, ctx)` und liefert `null` oder `{ block?, hint?, context?, updatedInput? }`. Die erste Sperre gewinnt, Hinweise und Kontext werden gesammelt. Wirft ein Modul, steht es im Protokoll `runtime/harness/log/hooks.log`; bei `outward: true` wird dann angehalten, sonst geschwiegen. Ohne `beside: true` schweigt ein Modul, solange der alte Harness im selben Ordner läuft.

**Karten (`core/cards/index.mjs`).** `listInWork(ctx)` liefert Karten in der Form `Karte` aus `mod/types/index.d.ts`; `readCard`, `createCard`, `tickStep`, `comment`, `setStatus`, `move`, `finish`. Alles Schreiben auf GitHub läuft hier durch (Frage 32).

**Sitzungen (`core/sessions/index.mjs`).** `startCard(ctx, { session, card, type })`, `current(ctx, session)`, `list(ctx)`; Datei je Sitzung unter `runtime/harness/sessions/` (Frage 21).

**Konten und Profile (`core/profiles/index.mjs`).** `profileFor(ctx, target)`, `environment(ctx, profile)` (Variablen für einen Kindprozess), `state(ctx)` (Profile und Katalog in der Form des Fensters, nie ein Wert).

**Fenster (`core/window/commands.mjs`).** `fenster lokal` (schnell: Version, Speicher, Git-Stand, Einstellungen, Projekte, Sitzungen, Profile, Modelle) und `fenster karten` (GitHub). Der Mod liest nur diese zwei und ruft für Knöpfe die Befehle der Bereiche.

## 4. Teile, Vorlagen, Besitzer

Der Auftrag jedes Teils steht in `auftraege/`, das für alle Geltende in `auftraege/gemeinsam.md`.

| Teil | Dateien | Vorlage im alten Harness (`W/`) | Fragen |
|---|---|---|---|
| 0 Fundament (Orchestrator) | `mod/.claude-plugin/plugin.json`, `mod/hooks/hooks.json`, `mod/bin/`, `mod/core/cli.mjs`, `hook.mjs`, `lib/`, `settings/`, `projects/`, `package.json`, `tests/helpers.mjs`, `tests/foundation.test.mjs` | `mod/hooks/erbe.ts`, `harness-core/karten/direkt-sperre.mjs`, `harness-core/execution/{atomic-file,claude-executable}.mjs` | 22, 23, 35 |
| 1 Karten und Sitzungen | `core/cards/`, `core/sessions/`, `tests/cards-*`, `tests/sessions-*` | `harness-core/karten/{github,ticket,github-felder,direkt-befehle,direkt-sperre}.mjs`, `kontext/aktive-karte.mjs` | 20, 21, 26, 32, 40, 42 |
| 2 Import und Roadmap | `core/importer/`, `core/roadmap/`, `tests/importer-*`, `tests/roadmap-*` | `harness-core/importer/{quelle,karte,abgleich}.mjs`, `runtime/roadmap/{sammeln.mjs,vorlage.html}` | 29, 47 |
| 3 Zugänge | `core/accounts/`, `core/profiles/`, `core/privacy/`, `tests/accounts-*`, `tests/profiles-*`, `tests/privacy-*` | `harness-core/accounts/`, `harness-core/datenschutz/auftrag.mjs` | 24, 27, 28, 50 |
| 4 Sperren (4a) und Regeln, Repo, Rechner, Modelle (4b) | 4a: `core/guards/`, `tests/guards-*`; 4b: `core/rules/`, `core/repo/`, `core/system/`, `core/models/`, `tests/rules-*`, `tests/repo-*`, `tests/system-*`, `tests/models-*` | `.claude/{github-delete-guard,zugangsdaten-guard,datenschutz-guard,repo-status,uncommitted-warn,pollution-warn,pretool-regeln,session-roles}.js`, `harness-core/freigabe/{sperre,protokoll}.mjs`, `harness-core/tools/measure.mjs`, `harness-core/system/ram-floor.mjs`, der Git-Hook `pre-push` des alten Harness | 1, 3, 30, 31, 33, 34, 38, 39, 46, 48 |
| 5 Agententypen und Wege | `mod/agents/`, `mod/skills/`, `core/software/`, `tests/software-*` | super-board im Repo rootwork (`super-build`, `super-qa`, `super-review`, `grilling`, `to-spec`, `to-tickets`), für das Einrichten im Projekt `harness-core/super-board/` und `templates/setup/` | 41, 42, 43, 44, 45 |
| 6 Fenster | `mod/hooks/` (ohne `hooks.json`), `mod/types/`, `mod/tests/`, `core/window/`, `tests/window-*`, `docs/liste-anzeigen-und-knoepfe.md` | der Prototyp | 1 bis 20, 25 bis 31, 49 |
| 7 Einrichtung (die Einträge je Ordner macht `core/lib/enable.mjs` aus Teil 0) | `install.mjs`, `core/update/`, `core/switch/`, `tests/install-*`, `tests/update-*`, `tests/switch-*`; dazu ein eigener Zweig im Repo rootwork | `harness-core/self-update/`, `W/user-projects/rootwork/tools/installer/`, `helper.mjs` | 25, 35, 36, 37 |

Reihenfolge: Teil 0 zuerst und fertig, mit einem vollständigen Beispielbereich, damit alle dasselbe Muster haben. Danach Teil 1 bis 7 gleichzeitig, ohne gemeinsame Dateien. Teil 6 beginnt mit den Fragen 1 bis 19 und schließt danach die Befehle an. Zum Schluss baut der Orchestrator zusammen.

## 5. Prüfen

- Jeder Teil prüft nur seine eigenen Testdateien (`node --test tests/<teil>-*.test.mjs`; Teil 6 `claude plugin validate mod` und `claude plugin test mod`).
- Am Ende läuft einmal alles: `npm test`, `claude plugin validate mod`, `claude plugin test mod`.
- Danach eine frische Installation in einem Wegwerf-Ordner mit eigenem Konfigurationsordner von Claude: einrichten, Sitzung ohne Oberfläche starten, messen: Regelblock kommt an, Löschschutz hält an, Profil setzt das Konto, Modell je Agententyp greift, zwei Harnesse nebeneinander laden je ihr eigenes Plugin, eine Projekt-Sitzung lädt es auch, Umstellen und zurück, Deinstallieren hinterlässt nichts.
- Das Fenster wird mit den Tests der App geprüft; angesehen wird es vom Owner in der App, nie mit einem Testfenster auf seinem Bildschirm.

## 6. Was nicht gebaut wird

Arbeitspakete mit Leaves und Prüftoren, das alte Dashboard, die Sprachsteuerung, die Übernahme aus Keel, der Windows-Schnelltest, Probe-Werkbank und Bau-Klon (Punkte 3, 4 und 27 des Plans); Architekturbilder (Punkt 31, später als Zusatz); der persönliche Assistent (Punkt 30, eigene Karte in Rootwork); das Umschreiben alter Karten (Punkt 9, später).

## 7. Was beim Owner bleibt

Hochladen auf `main`, Ausliefern des Installers, das Umstellen dieser Werkbank auf das neue Plugin, neue Anmeldungen und ob das Repo umbenannt wird.

# Messungen vor dem Bau (21.12.2026)

W = Werkbank `rootwork-harness-live-1`. Gemessen auf diesem Rechner mit Claude Code 2.1.337, Node 24.16.0, gh 2.96.0. Alles nur gelesen; Proben liefen in Wegwerf-Ordnern und sind gelöscht.

## 1. Schnittstelle für Mods und Hooks

Aus den Typen (`mod/.claude-plugin/types/claude-code/index.d.ts`) gelesen, wo nicht anders vermerkt:
- `$.process.run(argv, …)` startet ein Programm ohne Shell und liefert Ausgang, Ausgabe und Fehlertext; Vorgabe 30 Sekunden, höchstens 10 Minuten.
- `$.fs` liest und schreibt Dateien mit absolutem Pfad; `$.store` liegt im Ordner von Claude, nicht im Harness-Ordner.
- `$.session` nennt Kennung, Ordner, Modell; keinen Titel und keine Liste anderer Sitzungen. `$.session.info()` nennt unter `agentType` den Agententyp nur, wenn die Sitzung mit `--agent` gestartet ist; in einer Sitzung, die ein Mensch in der App öffnet, fehlt er.
- `$.process.run` lehnt ab, wenn das Programm nicht startet oder die Frist reißt; dann gibt es keine Antwort des Programms.
- `$.prompt.submit({ text, consent })` gibt der Sitzung nach einem Knopfdruck einen Auftrag. Das Protokoll nennt dabei das Plugin als Herkunft, nie einen Menschen.
- Kein Element bettet eine Webseite ein; `Link` öffnet außerhalb. Klicks erreichen die verkleinerte Form des Fensters nicht sicher.
- Ein Plugin darf klassische Hooks (Befehle) und ein Hook-Modul in derselben `hooks.json` haben (Vorbild: offizielles Plugin `code-modernization`), dazu `agents/`, `skills/`, `commands/`.
- `claude -p` führt Hooks aus, zeichnet aber keine Oberfläche.

Als Probe gelaufen (`claude -p --plugin-dir <Probe>`, Konto person, 21.12.2026):
- Ein Hook `SessionStart` schrieb `export RH_PROFIL=probe-wert` in `CLAUDE_ENV_FILE`; der Befehl `echo wert=$RH_PROFIL` in der Sitzung gab `wert=probe-wert` aus. Zweite Probe am selben Tag mit dem PowerShell-Werkzeug: `$env:RH_PROFIL` gab `probe-wert`. Das gilt nur für Werte ohne Schrägstrich, siehe unten. Beide Proben liefen ohne Oberfläche (`claude -p`); in der Desktop-App ist es nicht gemessen.
- Ein Hook `PreToolUse` für `Agent` ersetzte mit `updatedInput` das bestellte Modell `sonnet` durch `haiku`; der Lauf nennt in `modelUsage` nur `claude-haiku-5-5`. Das Feld `effort` wurde angenommen; ob es wirkt, ist nicht gemessen. Messbar ist es: Das Protokoll eines Agenten nennt je Antwort den Aufwand (`"effort":"xhigh"` in einem Prüfer-Protokoll dieser Sitzung).
- Gemessen am 21.12.2026 mit `claude -p`, Haiku, Rechte `default`: Ein Hook `PreToolUse` gab nur `updatedInput` zurück, ohne `permissionDecision`. Aus dem erlaubten Befehl `echo alpha` wurde `beta`; der nicht erlaubte Befehl `mkdir alpha` brauchte weiter die Freigabe. Darum genehmigt der Hook des Harness geänderte Aufrufe nicht mit.

## 2. GitHub

- Ein Aufruf `gh api` oder `gh issue view`: 0,45 bis 0,63 Sekunden.
- Eine GraphQL-Abfrage für 50 Karten mit Text, Zahl der Kommentare, Etiketten, Elternkarte und Spalte: 0,9 bis 1,2 Sekunden, Kosten 2 von 5000 je Stunde.
- Das Board liefert auf Wunsch nur bestimmte Spalten: `items(first: 50, query: "status:Building,QA,Review")` auf dem Board von Rootwork (243 offene Einträge) gab die 4 Karten in Arbeit samt Text und den letzten 20 Kommentaren in 1,1 Sekunden, Kosten 1 von 5000 je Stunde (21.12.2026).
- Offene Karten: rootwork-harness 29, davon 28 mit Checkliste; rootwork 247, von 50 geprüften 47 mit Checkliste.
- Der alte Befehl `karte haken` (`W/harness-core/karten/direkt-befehle.mjs`, um Zeile 483) liest den Text, hakt ab und schreibt den ganzen Text ohne erneutes Lesen. Eine Sperre je Karte auf einem Rechner gibt es als `mitSperre` in `direkt-sperre.mjs`.
- Kartenformat: Rootwork liest zwei Formen (`src/core/cards/text.ts` auf origin/main): den Kartentext mit der Marke `<!-- rootwork-karte:1 -->` (Beschreibung, Problem, Intent, Goal, Scope, Checkliste) und das Ticketformat von super-board (Checkliste = Haken unter „Acceptance Criteria“). Der alte Harness schreibt Karten im Ticketformat mit dem Abschnitt `## Auftrag` davor (`W/harness-core/karten/ticket.mjs`, `ticketBauen`).
- Kartenadresse in Rootwork: `<Adresse der Instanz>/#/projects?karte=<Organisation>/<Repo>/<Nummer>` (`src/areas/navHash.ts`, `formatCardLink`).
- Umgezogene Karten: 242, davon 233 ohne Problem, Intent, Goal und Scope (Messung vom 15.12.2026, `W/docs/packages/neubau-funktionsliste/entscheidungen.md`, „Messung zu Bereich 4“).

## 3. Bausteine des alten Harness

| Baustein | Zeilen | Urteil |
|---|---|---|
| Speicher messen (`tools/measure.mjs`), Untergrenze (`system/ram-floor.mjs`, Kern) | 176 und rund 60 | übernehmen; Untergrenze kommt aus dem neuen Einstellungsspeicher |
| Konten (`accounts/` ohne `firm-abbau.mjs`) | 4222 | übernehmen, in sich geschlossen; `status --json` und `check --json` vorhanden; Register mit 21 Zugängen |
| Löschschutz, Zugangsdaten-Wächter | 237 und 185 | übernehmen, hängen nur an Node |
| Datenschutz-Wächter mit fünf Modulen | 1158 | übernehmen, Wurzel anpassen; `auftrag.mjs` (345) übernehmen ohne den Ausführer für Arbeitspakete: Sperren des Plugins, die Beobachtung hängender Läufe mitnehmen (`vendor/unlazy/scripts/lib/silence-watch.mjs` und `process-tree.mjs`, ohne weitere Abhängigkeiten, Lizenz MIT; keine Gesamtdauer, Vorgabe 30 Minuten Stille), Muster für E-Mail, Telefon und IBAN aus `ontologie/pruefen.mjs`, für Schlüssel aus `checks/credential-scan.mjs` (`matchText`) und `.claude/zugangsdaten-guard.js` (`hitLines`) (Frage 50) |
| Freigabe-Sperre | Befehlserkennung in `freigabe/sperre.mjs` Zeilen 29 bis 400, `protokoll.mjs` 213 | Erkennung und Lesen der Owner-Nachricht übernehmen (`origin.kind` ist „human“); Register und Deutung (1062 Zeilen) fallen weg |
| Helfer der Sitzung (Statuszeile, Repo-Status, ungesicherte Arbeit, Fremdmaterial, Regeln) | 1381 | übernehmen mit Anpassung; ungesicherte Arbeit nur im eigenen Repo |
| Karten lesen (`github`, `ticket`, `github-felder`, `card-model`, `aktive-karte`) | 2144 | Lesekerne übernehmen |
| Importer (`quelle`, `karte`, `abgleich`) | 623 | Lesen und Doppelte erkennen übernehmen; Phase und JSON-Ausgabe fehlen |
| Roadmap (`runtime/roadmap/sammeln.mjs`, `vorlage.html`) | 178 und 12,7 MB | übernehmen; liest heute `user-projects/*/docs/roadmap/projekt.json` (19 Dateien); ein Sprung zu einer Karte ist nicht gefunden |
| Arbeitsweg-Sperre | 4984 | zu verwoben; neu und klein |

Ungesicherte Arbeit: Der alte Wächter erinnert ab mehr als 8 Dateien oder 120 Minuten (`W/.claude/uncommitted-warn.js`).
Einstellungen des alten Harness, die seine Anleitungen nennen: `karten.ready`, `karten.readyVon`, `karten.laufSpalten`, `karten.spalten`, `karten.arten`, `karten.felder`, `karten.titelMax`, `karten.zustaendigeVorgabe` (Vorgabe `["lepoewee"]`), `karten.agentenkonten`, `karten.verbindung`, `karten.direkt`, `karten.abgleich`, `processModels.opusOnMax`, `packageContract`, `overrides.freeRamFloorGb`, `accounts.uebersicht`, `accounts.jahreszugang`, `accounts.jahreszugangWarnTage` (30), `accounts.guard`, `arbeitsweg.sperre`.

## 4. super-board und seine Prüfer

- super-board 3.3.0 von EricTechPro, Lizenz MIT, liegt im Projekt unter `.claude/skills/` und `.claude/bin/`; Spalten Backlog, Ready, Building, QA, Review, Blocked, Done.
- 13 fertige Läufe ausgezählt (3 Pull Requests in `world-eden-era/rootwork`, sonst `rootwork-probe`; alles Probekarten): in 4 ein echter Befund, in 3 nur Kleinigkeiten, in 5 nichts, in 1 lief kein Prüfer.
- Der Tester sah in zwei Karten eine Lücke („Medium, nicht im AC“) und ließ sie durch; der Prüfer fand sie.
- Bei Pull Request 89 meldete der Prüfer 100 von 100 Punkten, das Prüftor danach fand ein fehlendes Bündel. Bei Karte 23 schrieben zwei Prüfer zwei gegensätzliche Berichte.
- Läufe scheiterten öfter an der Umgebung (Prüftor, Zeichensatz, fehlender Ordner) als am Code.
- `/to-spec` verlangt einen eingerichteten Tracker, lässt das Repo durchsuchen und stimmt Teststellen ab. Problem, Lösung, Nutzergeschichten und „Nicht dabei“ gehen ohne Code.
- Modellwahl: super-board kennt je Karte ein Modell, keinen Aufwand; der Lauf `claude-p` startet ohne Modellangabe.

## 5. Installer und Plugin

- Der Installer liegt in `world-eden-era/rootwork`, `tools/installer/*.cs`, für den Mac `tools/installer/mac/rootwork-installer.sh`. Er holt das Repo `rootwork-harness-setup` mit `gh repo clone` und ruft `node install.mjs install --target <Ziel> --json` auf; „installiert“ erkennt er an `harness-core/self-update/update-cli.mjs` (rund 15 Stellen in Installer, Hilfsprogramm und Mac-Skript).
- `claude plugin marketplace add <Ordner>`, `install`, `update`, `uninstall`, `list --json` laufen ohne Rückfrage (Ausgang 0; unbekanntes Plugin Ausgang 1). Eintrag nur im Konfigurationsordner von Claude; mit `--scope project` im Projekt, das verlangt beim Sitzungsstart ein Vertrauen.
- Ein Marktplatz aus einem Ordner lädt die Dateien an Ort und Stelle, ohne Kopie.
- Probe mit zwei Harness-Ordnern, je eigenem Marktplatz und einem Plugin mit demselben Namen (eigener Konfigurationsordner, Sitzungen ohne Oberfläche, 21.12.2026):
  - Für den ganzen Benutzer eingetragen (`--scope user`): `claude plugin list` nennt beide als eingeschaltet, geladen wird in jeder Sitzung nur das erste. Der zweite Harness liefe ohne Plugin.
  - Je Ordner eingeschaltet (`--scope local`, schreibt nur `.claude/settings.local.json` des Ordners): Jede Sitzung lädt genau das Plugin ihres Harness. Außerhalb lädt keines.
  - Eine Sitzung in einem Projekt unter `user-projects/` lädt es nur, wenn das Projekt dieselbe Zeile `enabledPlugins` in seiner `.claude/settings.local.json` hat; die Zeile genügt, ein eigener Installationsbefehl ist nicht nötig. In einer neuen Arbeitskopie (`git worktree`) fehlt die Zeile.
  - Den Ort des Marktplatzes merkt sich Claude in jedem Fall in seinem Konfigurationsordner.
- Ein privates Repo als Marktplatz braucht die Git-Anmeldung des Rechners; der Weg über den geholten Ordner braucht sie nicht.
- Git ruft den Hook `post-checkout` des Repos bei `git worktree add` in der neuen Arbeitskopie auf, auch mit `--detach`; erster Wert sind lauter Nullen, `process.cwd()` ist die neue Arbeitskopie, eine dort geschriebene `.claude/settings.local.json` liegt danach da (Wegwerf-Repo, 21.12.2026, Git für Windows).
- Arbeitskopien der App (`.claude/worktrees/` der Werkbank): In allen vier liegt `.claude/settings.local.json` (geprüft mit `git worktree list` und Dateiprobe, 21.12.2026). In den Arbeitskopien von `user-projects/rootwork` fehlt sie, dort hat auch der Hauptordner keine. Abgeleitet: Die App nimmt die Datei des Hauptordners mit.
- Gemessen am 21.12.2026 in der Desktop-App: Ein Probe-Plugin (Marktplatz aus einem Ordner, eingeschaltet mit `--scope local`), Ordner `runtime/harness-probe-app/ort`, eine von der App gestartete Sitzung (Haiku, Aufwand niedrig). Belege: Protokoll der Probe und das Sitzungsprotokoll `12ed1a5e-416f-443e-93fc-140a5733d3fe`; Plugin, Marktplatz und Dateien sind danach entfernt.
  - Der klassische Hook `SessionStart` lief. Was er in `CLAUDE_ENV_FILE` schrieb, kam im Bash-Werkzeug (`bash=probe-wert`) und im PowerShell-Werkzeug (`ps=probe-wert`) an.
  - Der Fensterteil (`$.process.run`) startete `node` und bekam die Ausgabe; der Vermerk „CLI only“ in den Typen meint den gehosteten Server, nicht die App. In diesem Aufruf fehlen `CLAUDECODE` und die Werte aus `CLAUDE_ENV_FILE`.
  - `$.prompt.submit` gab der Sitzung nach ihrem Zug einen zweiten Auftrag; sie führte ihn aus (`zweiter-auftrag.txt`).
  - Kommandozeile, Wegwerf-Ordner mit eigenen Hooks: Ein Text aus `SubagentStart` (`additionalContext`) kommt beim Agenten an, bei `Agent` (`agent_type` „general-purpose“) wie bei einem Agenten eines Workflows (`agent_type` „workflow-subagent“). Ein Hook vor `Agent` kann den Auftragstext ergänzen (`updatedInput.prompt`), der Agent las den Zusatz.
  - Kommandozeile, Probe-Plugin mit `turn.step` (21.12.2026): Die Sitzung war mit `--model sonnet --effort low` gestartet; der Mod las `{"model":"claude-sonnet-5-5","effort":"low"}` und schickte mit `next({ ...e, model: "haiku", effort: "high" })` weiter; `modelUsage` nannte danach nur `claude-haiku-5-5`. Ein Mod sieht und ändert also Modell und Aufwand der Hauptsitzung. In der Desktop-App gemessen, siehe unten.
  - In einer Sitzung der App steht ihre Kennung in jedem Befehl als `CLAUDE_CODE_SESSION_ID`, dazu `CLAUDECODE=1` (gelesen in der Orchestrator-Sitzung, Bash und PowerShell).
  - Ein Hook vor dem Werkzeug `Agent` setzte Modell und Aufwand: Verlangt war `sonnet` ohne Aufwand in einer Sitzung mit Aufwand niedrig; der Unteragent lief auf `claude-haiku-5-5` mit `"effort":"high"`.
- Gemessen am 21.12.2026 mit dem fertigen Plugin in der Desktop-App (Version 2.1.353, dieselbe Probe-Sitzung, Ordner mit eigenem Git, eingerichtet mit `install.mjs`):
  - Regelblock, Sitzungsstart, Skills und Agenten des Plugins kommen an; kein Hook meldet einen Fehler.
  - `rootwork-harness:bauer`, bestellt ohne Modell und Aufwand, lief mit den eingestellten Werten (Haiku, niedrig) und bekam den Regelblock.
  - Die Sitzung war mit Haiku und Aufwand niedrig gestartet. Nach `modellEinsetzen: alle` und Orchestrator auf Sonnet und mittel nennt das Protokoll je Antwort `claude-sonnet-5-5` und `"effort":"medium"`. Der Fensterteil stellt also Modell und Aufwand einer Sitzung der App um.
  - `CLAUDE_ENV_FILE` im PowerShell-Werkzeug: Jeder Wert mit `/` oder `\` fehlt dort, in jeder Schreibweise (einfache, doppelte, keine Anführungszeichen, verdoppelte Schrägstriche); Werte ohne Schrägstrich kommen an (`a:b`, `a b`). In Bash kommen alle an. Gemessen mit kurzen Läufen von `claude -p`, eine Schreibweise je Lauf, und in der App. Darum setzt `core/profiles/pre-tool.mjs` die Pfade der Konten vor jeden PowerShell-Befehl; danach gaben beide Werkzeuge in der App denselben Ordner aus.
  - Nicht gemessen: eine eigene Sitzung (`start_session`), die mit der Zeile „Agententyp“ startet. Die App lässt neue Sitzungen nur auf ein Wort des Owners zu.
- Gemessen am 24.12.2026 in der Desktop-App (Version 2.1.355) an den Mitschriften der Agenten (`message.model` und `effort` je Antwort):
  - **Werkzeug `Agent`:** Ein Helfer, bestellt ohne Modell und Aufwand, lief auf `claude-sonnet-5-6` mit `xhigh`, den Werten des Bauers in diesem Harness.
  - **super-board über das Werkzeug `Workflow`** (Testlauf 3, `docs/testlauf-ohne-code.md`): Bauer für leichte Karten `claude-haiku-5-5` mit `xhigh`, Tester `claude-haiku-5-5` mit `medium`, Prüfer `claude-haiku-5-5` mit `xhigh`; genau die eingestellten Werte. Vorprüfung (`claude-sonnet-5-6`) und Einstufung (`claude-haiku-5-5`), beide `medium`, behalten die Modelle von super-board.

## 6. Farben

- An den Bildschirmfotos des Owners vom 19.12.2026 gemessen (`docs/klaerung.md`, `mod/hooks/stil.ts`): Hintergrund #242424, Grau der Nebentexte #9e9e9e, Gelb #fbb315. Gerechnet am 21.12.2026 (Kontrast nach WCAG, auf Weiß und auf #242424): #8a8a8a 3,45 und 4,50; #3f9c60 3,42 und 4,54; #fbb315 1,82 und 8,55; #e5534b 3,70 und 4,19.

## 7. Lokale Modelle

- Ollama 0.40.13 ist installiert, es lief nicht, und es ist kein Modell geladen (die Ordner `manifests`, `manifests-v2` und `blobs` unter `~/.ollama/models` sind leer).

## 8. Regeln bei jeder Nachricht

Gezählt am 21.12.2026 an den Zeilen „Anlass …“ der Quellen, die `W/.claude/prompt-form.js` liest (`AGENTS.md`, `.claude/rules/rootwork-harness/`, `.claude/rules/workbench/`, `.claude/skills/i-have-adhd/SKILL.md`):

| Quelle | immer | vor einer Handlung, steht trotzdem in jeder Nachricht | zusammen |
|---|---|---|---|
| Harness | 16 | 12 (ohne die eine, die nur für Arbeitsschritte eines Pakets gilt) | 28 |
| Werkbank des Owners | 27 | 4 | 31 |

Zuordnung für den neuen Block (Frage 39): immer A3, A4, A5, A6, A8, F1, F2, G3, G8, G9, G10, N1, S1, S2, S3, S4; vor einer Handlung A1, B3, S8 (Löschen und Zurücksetzen), A2, T5, S9 (Aufträge an Agenten), G7 und W4 (Sperren), G2, G4, W8 (Arbeitspakete), W6 (Ordnername).

Zusammen 59; eine weitere kommt dazu, wenn ein Arbeitspaket gebunden ist, und eine andere bei aktiver Karte.
- Boards und Repos (21.12.2026): 22 Projekte unter `user-projects`, alle mit Repo auf GitHub (11 coastcoder439, 8 world-eden-era, 3 fremde Konten). `gh project list`: coastcoder439 0 Boards, world-eden-era 22.
- super-board nimmt nur Karten ohne Zuständigen (`super-board-wave-plan.sh` Zeile 151) und holt beim Start Karten in Building zurück, an denen nur `bot_identity` steht (`super-board-run.sh`, `reclaim_stranded_building`).

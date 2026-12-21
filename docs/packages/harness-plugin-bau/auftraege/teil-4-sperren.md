# Teil 4a: Sperren

**Dateien:** `mod/core/guards/`, `tests/guards-*.test.mjs`
**Fragen:** 1, 35 (Git-Hook), 37, 38, 46, 48, 50; aus dem Plan (`W/docs/packages/neubau-funktionsliste/entscheidungen.md`) die Punkte 14 und 28

**Vorlagen:** `W/.claude/{github-delete-guard,zugangsdaten-guard,freigabe-sperre}.js`, `W/harness-core/freigabe/{sperre,protokoll,pre-push}.mjs`, `W/harness-core/arbeitsweg/` (nur, was für „fehlt etwas an der Karte?“ gebraucht wird), `W/harness-core/system/ram-floor.mjs`, dazu die Tests im alten Harness.

Jedes Modul hat `handle(input, ctx)` nach dem Bauplan; die Namen stehen in `HANDLERS` in `mod/core/hook.mjs`. Bei Stufe „hinweis“ liefert ein Modul `hint` statt `block`, bei „aus“ nichts.

1. `github-delete.mjs`: wie heute, Bash und PowerShell; geöffnet durch das Wort des Owners im Chat (Frage 38).
2. `release.mjs` mit `approval.mjs`: Hochladen auf `main` und Release nur mit dem Ja des Owners, direkt in seinen letzten Nachrichten im Protokoll der Sitzung gesucht (`freigabe.nachrichten`), ohne Register und ohne Deutungsblock. Es zählen nur echte Nachrichten des Menschen, keine Werkzeugergebnisse, Benachrichtigungen oder Nachrichten anderer Sitzungen.
3. `git-hooks.mjs`: `installGitHooks(ctx, repo)` und `removeGitHooks(ctx, repo)` legen in jedem eingetragenen Projekt zwei kleine Hooks an, die `node <Plugin>/core/guards/git-hooks.mjs <name>` rufen (der gemeinsame Hook-Ordner des Repos, `core.hooksPath` beachten). Ein fremder Hook wird nie überschrieben, sondern gemeldet. `post-checkout` schaltet das Plugin in einer neuen Arbeitskopie ein (`enableFolder`; gemessen: Git ruft ihn bei `git worktree add` dort mit lauter Nullen als erstem Wert). `pre-push` ist dieselbe Prüfung wie in `release.mjs`. Aus einer Claude-Sitzung (`CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`) findet er deren Protokoll selbst; aus dem Terminal eines Menschen hält er nie an.
4. `credentials.mjs`: Lesen von Zugangsdateien, Schreiben echter Schlüssel, wie heute; die Muster stehen in `core/privacy/patterns.mjs` (`keyHits(text)`, Teil 3, gleichzeitig).
5. `privacy.mjs`: ruft `handle` aus `core/privacy/guard.mjs` auf (baut Teil 3 gleichzeitig); ohne Quellenliste schweigt es.
6. `settings.mjs`: hält in Sitzungen an, was die Sperre für Werte der Person umgeht (Bauplan, „Was nur ein Mensch ändert“).
7. `way.mjs`: die Arbeitsweg-Sperre (Frage 46): meldet beim Arbeiten einmal je Sitzung, was an der Karte fehlt; hält nur Abschließen und Ausliefern an, und nur auf der Stufe Sperre. Die aktive Karte nennt `current(ctx, session)` aus `core/sessions/index.mjs` (Teil 1, gleichzeitig); in den Tests ersetzen.
8. `memory.mjs`: Speicherprüfung vor großen Prozessen (Frage 48, `speicher.befehle`) und vor Untersitzungen (`mcp__ccd_session__start_session` zählt `speicher.sitzungGb`) und vor Servern der App-Vorschau (`mcp__Claude_Browser__preview_start`: das Muster trifft den Namen und den Befehl aus `.claude/launch.json`); gemessen wird mit `freeGb()` aus `core/system/memory.mjs` (Teil 4b, gleichzeitig).

**Fertig**, wenn die Fälle aus den alten Tests, die noch gelten, grün sind, dazu Umgehungen (Verkettung, Anführungszeichen, `git -C`, Schreibweisen in PowerShell), und jede Meldung in einem Satz sagt, was angehalten wurde und wie es weitergeht.

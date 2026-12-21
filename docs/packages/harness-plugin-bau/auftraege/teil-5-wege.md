# Teil 5: Agententypen und Arbeitswege

**Dateien:** `mod/agents/`, `mod/skills/`, `mod/core/software/`, `tests/software-*.test.mjs`
**Fragen:** 40, 41, 42, 43, 44, 45, 46, 32 (letzter Punkt der Entscheidung); aus dem Plan (`W/docs/packages/neubau-funktionsliste/entscheidungen.md`) die Punkte 17, 20, 24, 25, 26, 30

**Vorlagen:** super-board und seine Skills in `W/user-projects/rootwork/.claude/skills/` (`super-build`, `super-qa`, `super-review`, `super-board`, `grilling`, `to-spec`, `to-tickets`; nur lesen), dazu `.claude/workflows/super-board-wave.js`; für das Einrichten im Projekt `W/harness-core/super-board/` und `W/templates/setup/` (`einrichtung.md`, `rootwork-shortcuts.mjs`).

1. `mod/agents/`: fünf Agententypen als Dateien des Plugins: `orchestrator.md`, `planer.md`, `bauer.md`, `tester.md`, `pruefer.md`. Jede sagt in einfachen Worten: wofür, was er liest (die Karte zuerst), was er an die Karte schreibt (`harness karte …`), wann er aufhört. Kein festes Modell in der Datei; Modell und Aufwand setzt der Harness beim Start ein (Frage 34).
2. `mod/skills/`: je Skill ein Ordner mit `SKILL.md`, kurz, Einzelheiten in `references/`:
   - `arbeitsweg`: die drei Wege, wann welcher, wie eine Karte beginnt und endet.
   - `planen` (aus `to-spec` und `grilling`) und `karten-schneiden` (aus `to-tickets`), beide ohne Code (Frage 44).
   - `bauen`, `testen`, `pruefen`: Fassungen von `super-build`, `super-qa`, `super-review` ohne Code (Punkt 26); `testen` und `pruefen` enthalten die drei Regeln der Frage 43. Rückgabe mit `harness karte zurueck` (Frage 42).
   - `board-abarbeiten`: der allgemeine Weg für den Orchestrator (Frage 42): Karten aus Ready nehmen, Agenten je Spalte starten, höchstens `board.gleichzeitig`, Speicher vorher prüfen.
   - `software-weg`: wann super-board genommen wird, was vorher da sein muss, wer welchen Befehl tippt.
   - `import`: wie eine Sitzung einen Import begleitet (die Befehle baut Teil 2: `harness import quellen|vorschau|ausfuehren|stand`).
3. `core/software/`: Bereich `software` (stand, einrichten, entfernen): richtet super-board in einem Projekt ein, in der festen Fassung, mit den technischen Korrekturen aus Frage 45 (die Skripte `setze-waechter-fix`, `setze-freigabe-fix`, `setze-runner-fixe` ohne `laneBuendel` und `setze-leitern` aus `W/harness-core/super-board/`), den Modellen aus den Einstellungen und dem Lesebefehl für gekennzeichnete Abkürzungen. Vorher nennt er, was fehlt: Board, Anmeldung, und für größere Vorhaben das Ja für `zweigeHochladen` (ohne das bleiben Vorhaben ab sechs Karten im Backlog, kleinere laufen auf einem gemeinsamen Zweig, Frage 32), und ob im Projekt Prüfläufe beim Hochladen von selbst starten (`.github/workflows`). Das Agentenkonto (`board.agentenkonto`, sonst `bot_identity` der Board-Datei) trägt er als `notifications.bot_identity` ein (Vorlage `lokale-konfig.mjs`); ist es dasselbe wie das GitHub-Konto des geltenden Profils, richtet er nicht ein und sagt, warum; fehlt es, sagt er, dass nur ein Rechner je Board laufen darf (Frage 32). `entfernen` nimmt nur weg, was `einrichten` angelegt hat. Eine vorhandene Einrichtung wird nie überschrieben.

**Fertig**, wenn die Tests ein ausgedachtes Projekt einrichten, ein zweites Mal ohne Änderung laufen und wieder entfernen, und wenn jeder Skill und jeder Agententyp für jemanden ohne Fachwissen verständlich ist und keinen Befehl nennt, den es nicht gibt (eigener Test gegen die Befehlslisten der Aufträge).

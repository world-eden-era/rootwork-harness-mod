# Teil 6: Fenster und Leiste

**Dateien:** `mod/hooks/` (ohne `hooks.json`), `mod/types/index.d.ts`, `mod/tests/`, `mod/core/window/`, `tests/window-*.test.mjs`, `docs/liste-anzeigen-und-knoepfe.md`
**Fragen:** 1 bis 20, 23, 25 bis 31, 34, 48, 49; dazu `docs/klaerung.md` und die Liste der Anzeigen

**Vorlage:** der Prototyp in `mod/hooks/`. Aussehen, Aufteilung und Wörter hat der Owner abgenommen; sie bleiben, außer eine Frage ändert sie.

1. Die Fragen 1 bis 19, 25 bis 31, 34, 48 und 49 im Fenster umsetzen (neuer Abschnitt „Board“, drei Stufen je Sperre mit zweitem Druck beim Abschwächen, Zuständiger, Fristen, Aussehen aus den Einstellungen statt aus festen Werten in `stil.ts`).
2. Echte Daten statt `beispieldaten.ts`: Der Mod startet `node <Plugin>/core/cli.mjs …` mit `$.process.run`, `ROOTWORK_HARNESS_FENSTER=1` und `--json`, wartet nie im Zeichnen, zeigt vorhandene Daten weiter, während er neu liest, und schreibt den Satz des Befehls oben ins Fenster, auch bei Fehlern (Frage 23). Die Beispieldaten ziehen in die Tests um.
3. `core/window/commands.mjs` (Bereich `fenster`): `lokal` (schnell, ohne Netz: Version, Speicher, Git-Stand, Einstellungen, Projekte, Sitzungen, Profile, Modelle, Hinweise) und `karten` (GitHub, im Takt `live.taktSekunden`, nur solange das Fenster offen ist). Beide setzen sich aus den Bereichen der anderen Teile zusammen, die gleichzeitig entstehen: `listInWork` (cards), `list` und `current` (sessions), `state` (profiles), `repo stand` und `hinweise`, `freeGb` (system), `modell liste`, `import quellen`, `roadmap stand`, `aktualisierung stand`. Lade sie dynamisch; fehlt einer oder wirft er, steht dort ein Satz statt eines leeren Fensters. In den Tests ersetzen.
4. Knöpfe und Felder rufen die Befehle der Bereiche: `einstellung setzen`, `konto login`, `profil …`, `import …`, `aktualisierung jetzt`, `software einrichten`. „Jetzt sichern“ gibt der Sitzung den Auftragstext aus `repo sichern` (`$.prompt.submit`, gemessen in der App).
5. Leiste: Sitzungstyp, Weg, Modell, Karte und Hinweise der eigenen Sitzung (Frage 21, 34). Modell und Aufwand kommen aus dem Ereignis `turn.step` (`e.model`, `e.effort`, nur ohne `e.agentId`). Derselbe Haken setzt Modell und Aufwand der eigenen Sitzung ein, wenn für die Ebene „Sitzung“ etwas eingestellt ist oder `modellEinsetzen` auf „alle“ steht (`return yield* next({ ...e, model, effort })`, gemessen auf der Kommandozeile).

**Fertig**, wenn `claude plugin validate mod` und `claude plugin test mod` grün sind, kein Beispielwert mehr im ausgelieferten Code steht, jeder Knopf einen Befehl auslöst und jeder Fehlersatz im Fenster erscheint. Kein Testfenster auf dem Bildschirm des Owners.

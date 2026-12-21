# Für alle Bauaufträge

Arbeitsweg: Einfacher Weg, geerbt von der Orchestrator-Sitzung; die stehende Karte ist `harness-plugin-bau` (`M\docs\packages\harness-plugin-bau\KARTE.md`). Lege keine eigene Karte an und ändere diese nicht.

M = `C:\Users\Lonsinator\WORKSPACES\rootwork-harness-live-1\user-projects\rootwork-harness-mod` (hier wird gebaut), W = `C:\Users\Lonsinator\WORKSPACES\rootwork-harness-live-1` (der alte Harness, nur lesen, dort nichts ändern).

Lies zuerst ganz: `M\docs\packages\harness-plugin-bau\bauplan.md`. Dann die genannten Fragen in `M\docs\entscheidungen-orchestrator.md`; sie sind entschieden und geprüft, sie gelten. Dann `M\docs\packages\harness-plugin-bau\messungen.md` zu deinem Teil und das Fundament in `M\mod\core\lib\`, `M\mod\core\settings\commands.mjs`, `M\mod\core\projects\commands.mjs`, `M\tests\helpers.mjs`: So wie diese Dateien sehen auch deine aus.

Regeln für den Bau:
- Kopieren, nicht nachbauen: Nimm die genannte Vorlage, passe Orte und Einstellungen an, lass weg, was der neue Harness nicht hat. Neu schreibst du nur, was es dort nicht gibt.
- Kleinster Code, der es richtig macht. Keine Abhängigkeiten, keine Ausweichwege für Fälle, die es nicht gibt. Kurze Kommentare, die sagen, warum; keine Geschichte, keine Paketnummern aus dem alten Harness.
- Jede Schwelle und Liste steht in `M\mod\core\lib\defaults.mjs`. Fehlt dir dort eine, ändere die Datei nicht selbst: Lies den Wert mit einer Vorgabe in deinem Modul und nenne ihn im Bericht; ich trage ihn ein.
- Sätze an Menschen: einfaches Deutsch, ganze Sätze, kein Fachwort, keine Fundnummer. „Karte“ heißt nur, was auf einem Board liegt.
- Nie einen Schlüssel, ein Token oder den Inhalt der Anmeldeordner lesen oder ausgeben. Keine echten Firmendaten. Nichts auf GitHub schreiben, nichts anmelden, nichts global einrichten.
- Tests: Node-Tests in `M\tests\<teil>-*.test.mjs` mit den Helfern; GitHub, Claude und Ollama werden ersetzt; nie der echte Benutzerordner; ein Lauf deiner Tests bleibt unter einer Minute. Führe nur deine eigenen Tests aus, keinen Gesamtlauf, keine Prüfer-Agenten.
- Andere Sitzungen bauen gleichzeitig im selben Ordner. Ändere nur deine Dateien. Sichere am Ende mit genau einem Commit und nur deinen Pfaden: `git add -- <Pfade>` und `git commit -m "…" -- <Pfade>`; Nachricht wie im Repo üblich (Zeichen, Bereich in eckigen Klammern, deutsch), letzte Zeile `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Kein Push, kein Stash, kein Reset, kein Zweigwechsel. Räum eigene Reste weg.
- Bist du an einer Stelle unsicher, gilt die Entscheidungsliste, dann der Bauplan, dann die Vorlage; entscheide selbst und nenne es im Bericht. Frag nicht den Owner.

Bericht am Ende (kurz): was steht, was du aus welcher Vorlage übernommen hast, Testbefehl mit Ergebnis, welche Vorgaben ich in `defaults.mjs` eintragen soll, was offen oder nicht gemessen ist.

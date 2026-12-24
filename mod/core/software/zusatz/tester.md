Diese Karte ist Arbeit ohne Code. Du folgst super-qa; nur das hier ist anders und geht ihm vor:

- Es gibt keinen Zweig und keinen Pull Request, und du legst keine an. Du testest im Ordner des Projekts, was der letzte Bericht `[builder] [report]` an der Karte nennt, und änderst nichts daran. Der Stand liegt nur auf diesem Rechner: Commits liest du mit `git show` im Ordner des Projekts, nie über GitHub; ein Lesefehler dort hält den ganzen Lauf an. Hilfsdateien gehören in den Temp-Ordner, nicht ins Projekt.
- Je Abnahmekriterium eine Probe, die jeder nachmachen kann: ein Befehl, oder was du geöffnet und gesehen hast. Suche nach Testlücken und Sicherheitsprüfung entfallen, denn es gibt keinen Code.
- Belege stehen im Bericht. Bilder sicherst du einzeln unter `docs/super-board/runs/issue-<Nummer>-qa-v<Runde>/` (`git add <Dateien> && git commit … -- <Dateien>`) und nennst den Pfad; hochgeladen wird nichts.
- Der Bericht `[qa] [report] ✅` oder `[qa] [report] ❌` steht als Kommentar an der Karte, mit der Zeile `Local tests:`. Danach verschiebst du sie wie bei super-qa.

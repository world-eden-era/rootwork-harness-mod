# Ersatz-GitHub: ein `gh`, das nur auf diesem Rechner arbeitet

Damit lassen sich super-board und der Harness durchspielen, ohne GitHub anzufassen. Der Stand liegt in einer Datei, Git in einem Bare-Repo.

## Eine Welt bauen

    node tests/stand-in/world.mjs <leerer Ordner> [--ohne-code] [--karten karten.json] [--konten mensch,agent]

Die Ausgabe (JSON) nennt Programm, Umgebung, Stand, `origin`, Arbeitskopie und Board (`probe-org`, Nummer 1, sieben Spalten).
Karten: `[{ "titel": "…", "body": "…", "spalte": "Ready", "labels": ["feature"], "assignees": [], "kommentare": [] }]`.

## Eine Sitzung darin starten (Git Bash)

    source <Ordner>/env.sh
    cd <Ordner>/projekt
    command -v gh      # muss in <Ordner>/bin liegen
    claude -p "<Auftrag>" --allowedTools "Bash,Read,Edit,Write,Glob,Grep"

- Für super-board: seine Skripte nach `projekt/.claude/bin` kopieren und `.claude/super-board/config.json` mit Board und `verify_commands` anlegen.
- Als zweites Konto: `GH_STANDIN_LOGIN=agent gh …`. Das erste Konto darf alles, die anderen schreiben mit.
- Prüfungen eines Pull Requests vorgeben: `gh api repos/probe-org/probe/statuses/<Commit> -f state=success -f context=ci`.

## Den Stand ansehen

    gh issue list --state all
    gh project item-list 1 --owner probe-org
    git -C <Ordner>/origin/probe-org/probe.git log --oneline main

`<Ordner>/state/state.json` ist der ganze Stand, `<Ordner>/state/calls.jsonl` nennt jeden Aufruf mit Konto, Ordner, Argumenten und Ausgang.

## Was es absichtlich nicht gibt

- `gh auth login`, `gh repo clone|create|fork`, Releases, Geheimnisse, Variablen und das Ausführen von Actions.
- Die automatischen Abläufe eines Boards: Eine geschlossene Karte wandert nicht von selbst nach Done.
- Unbekannte GraphQL-Felder, REST-Pfade, Kommandos und Schalter werden mit einer Fehlermeldung abgewiesen, nie erraten.

super-board schreibt unter Windows Umlaute verfälscht zurück, solange `PYTHONUTF8=1` fehlt; mit dem echten `gh` wäre es genauso.

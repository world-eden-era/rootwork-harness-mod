# rootwork-harness-mod

Frontend-Prototyp des Rootwork-Harness als Plugin für Claude.

Der alte Harness wird neu gebaut. Dieses Repo ist der erste Schritt: Der Mod zeigt in der Desktop-App, was das Plugin anzeigt und was jeder Knopf tut, mit Beispieldaten in der Form der echten Daten. Ein Backend gibt es hier nicht.

## Was hier entsteht

1. Der Prototyp als echter Mod für die Desktop-App von Claude.
2. Die Liste aller Anzeigen und Knöpfe: was dort steht, woher es kommt und welcher Befehl beim Klick laufen muss. Diese Liste ist der Bauauftrag für das Backend.

## Quelle der Aufgabe

- Owner 14.12.2026: „mein ziel ist die optische fertigstellung, unabhängig vom harness, aber dennoch erkunden wir die funktionen um zu wissen was funktional fehlt“
- Owner 18.12.2026: „Ja, Frontend zuerst“

## Stand

Der Prototyp (Ordner `mod/`) steht, mit Beispieldaten; geprüft mit `claude plugin validate mod` und `claude plugin test mod` (21 Tests). Was der Mod nicht kann: Er tut am echten Harness nichts, jeder Knopf mit Wirkung zeigt „Im Prototyp ohne Wirkung: …“.

- `docs/klaerung.md`: was der Owner entschieden hat (mit Wortlaut und Datum) und was noch offen ist.
- `docs/liste-anzeigen-und-knoepfe.md`: der Bauauftrag für das Backend.
- `docs/packages/frontend-prototyp/KARTE.md`: die Karte der Arbeit.

## Ansehen

Der Mod lädt aus dem Ordner `mod/`:

- In der Sitzung, in der er gebaut wurde: Er liegt als Verweis unter `~/.claude/dev-mods/<Sitzungskennung>/rootwork-harness-mod` und lädt, wenn der Zug endet; die App fragt einmal „Turn on the mods Claude writes in this session?“.
- In jeder anderen Sitzung: `claude --plugin-dir <Pfad zu mod>` (oder die Umgebungsvariable `CLAUDE_CODE_PLUGIN_DIRS`).
- Dann in der Leiste über dem Eingabefeld auf ⬈ drücken oder `/rootwork-harness` eingeben.

Beim Bauen stand der alte Mod (`world-eden-era/rootwork-mod`) nicht daneben; ist er installiert, erscheinen zwei Leisten „Rootwork Harness“.

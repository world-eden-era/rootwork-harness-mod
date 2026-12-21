# Teil 2: Import und Roadmap

**Dateien:** `mod/core/importer/`, `mod/core/roadmap/`, `tests/importer-*.test.mjs`, `tests/roadmap-*.test.mjs`
**Fragen:** 2, 29, 40, 47, 49; aus dem Plan (`W/docs/packages/neubau-funktionsliste/entscheidungen.md`) die Punkte 5, 8, 9, 22

**Vorlagen:** `W/harness-core/importer/{quelle,karte,abgleich}.mjs` samt Anleitung; `W/runtime/roadmap/{sammeln.mjs,vorlage.html}` und `W/user-projects/roadmap-vorlage/ANLEITUNG.md` (die Vorlage dort kennt seit dem 21.12.2026 den Zusatz `PROJEKT_WAHL`, mit dem die Seite gleich beim richtigen Projekt aufgeht; nimm die neuere der beiden `sammeln.mjs`); für GitHub `W/harness-core/karten/{github,github-felder,ticket}.mjs`. Karten schreibt am Ende Teil 1 (`core/cards/index.mjs`: `createCard`, `comment`, `move`), der gleichzeitig entsteht: Ruf ihn über eine kleine Schnittstelle auf, die du in den Tests ersetzt, und nenn im Bericht genau, was du von ihm brauchst.

1. `core/importer/`: Quellen lesen (Trello-Export, Markdown-Dateien, Projektdatei der Roadmap, Karten, die schon auf GitHub liegen), in Karten der Form aus Frage 40 übersetzen, Phasen und Abnahmen als eigene Karten, Doppelte erkennen, Vorschau vor dem Schreiben, danach Bericht mit dem, was nicht übernommen wurde und warum. Der Import trägt das Projekt mit `registerProject` ein. Ein zweiter Lauf legt nichts doppelt an.
2. `core/importer/commands.mjs` (Bereich `import`: quellen, vorschau, ausfuehren, stand) in der Form, die das Fenster zeigt (`ImportQuelle` in `mod/types/index.d.ts`, `mod/hooks/abschnitt-import.tsx`).
3. `core/roadmap/`: die Seite aus den Karten auf GitHub bauen; ein noch nicht importiertes Projekt kommt aus seiner Projektdatei mit dem Hinweis „noch nicht importiert“ (Frage 47, `roadmap.uebergang`). Aussehen und Vorlage unverändert übernehmen; der Wunsch `projektwahl` nennt außer dem Projekt auch eine Karte (`{ projekt, karte?, am }`, Frage 26), die Seite öffnet sie dann gleich. Bereich `roadmap`: bauen, stand. Veröffentlicht wird die Seite von einer Sitzung, nicht vom Befehl; der Befehl nennt Datei und Adresse.

**Fertig**, wenn die Tests mit ausgedachten Quellen je Sorte grün sind, ein zweiter Import nichts verdoppelt und die Seite aus ausgedachten Projekten dieselben Abschnitte hat wie die heutige. Echte Projektdateien in W nur lesen und nur die Zahl der Projekte und Karten nennen.

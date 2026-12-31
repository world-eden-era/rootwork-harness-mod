---
name: arbeitsweg
description: Die vier Arbeitswege des Harness (direkt, einfach, erweitert, software), welcher für eine Karte gilt und wie eine Karte beginnt und endet. Nimm ihn, wenn eine neue Aufgabe kommt oder du nicht weißt, wie es an einer Karte weitergeht.
---

# Arbeitsweg

Jede Arbeit, die etwas ändert, hat eine Karte. Ohne Karte gehen: Fragen beantworten, Planen, Karten pflegen und Aufräumen in Git. Unterpunkte, Folgearbeiten und Helfer bleiben auf derselben Karte; einzige Ausnahme: Soll Fertiges hoch, während noch Schritte offen sind, zieht der Orchestrator oder die Sitzung, die mit dem Menschen spricht, das Offene mit `harness karte auslagern <Nummer> --titel <Titel> -- <Schritt>` auf neue Karten um, Zusammengehöriges auf eine, einen großen Punkt auf eine eigene. Bauer, Tester und Prüfer legen nie eine Karte an, auch nicht direkt auf GitHub: Was dazukommt, wird ein Unterpunkt (`harness karte unterpunkte <Nummer> --unter <Schritt> -- <Unterpunkt>`), was nicht zur Karte gehört, eine Notiz an ihr (`harness karte notiz <Nummer> <Was dir auffiel>`).

## Welcher Weg gilt

1. Das Etikett an der Karte: `weg:direkt`, `weg:einfach`, `weg:erweitert` oder `weg:software`.
2. Ohne Etikett die Einstellung der Sitzung, dann des Projekts, dann des Harness.

`harness karte zeigen <Nummer>` nennt den Weg einer Karte und, nach welchem Weg sie getestet und geprüft wird. Nennt der Mensch im Chat einen anderen Weg, schreibst du ihn an die Karte: `harness karte weg <Nummer> <Weg>`. Selbst wählst du nie einen Weg mit weniger Prüfung.

| Weg | Wer arbeitet | Karten | Wer testet und prüft |
|---|---|---|---|
| direkt | diese Sitzung oder ein Bauer | eine, die es schon gibt | wie es der Weg der Auftragskarte verlangt |
| einfach | der Mensch und diese Sitzung | eine Karte mit Checkliste | diese Sitzung, erst Test, dann Prüfung |
| erweitert | super-board: Planer, Bauer, Tester, Prüfer | eine Auftragskarte, jeder Unterpunkt eine Unterkarte | ein Tester, danach ein anderer Agent als Prüfer |
| software | super-board mit Code | wie erweitert | dazu Pull Request und Prüfgate |

## Direkter Weg

Die Karte gibt es schon, und sie ist freigegeben. Du klärst nichts neu mit dem Menschen und legst keine Karte an, gleich ob der Weg am Etikett steht oder für die Sitzung gewählt ist.

1. Beginnen: `harness karte beginnen <Nummer>`.
2. Selbst planen (`/plan`) und jeden Unterpunkt selbst ausarbeiten. Fehlen Unterpunkte, kommen sie an dieselbe Karte: `harness karte unterpunkte <Nummer> --unter <Schritt> -- <Unterpunkt> <Unterpunkt>`.
3. Jeden Unterpunkt sofort abhaken, mit Beleg: `harness karte haken <Nummer> <Schritt> -- "<was du gesehen hast>" "<wo>"`. Ohne Beleg bleibt er offen; bei mehreren Schritten folgt nach `--` je Schritt beides, in derselben Reihenfolge.
4. Bericht: `harness karte bericht <Nummer> --getan <was und wo>`. Test, Prüfung und Abschluss laufen danach so, wie es der Weg der Auftragskarte vorgibt.

## Einfacher Weg

1. Unklares mit dem Menschen klären (`/grill-me`); Fakten suchst du selbst. Lässt sich ein Skill von super-board nicht aufrufen, nennt `harness software anleitung <Skill>` seine Datei (für `/grill-me` ist es `grilling`): lies sie ganz und richte dich danach.
2. Eine Karte im Ticketformat anlegen: `harness karte anlegen --titel … --problem … --intent … --goal … --scope … --zitat <Wortlaut> -- <Schritt 1> <Schritt 2>`. Der Auftrag im Chat ist die Freigabe: Nimm als Wortlaut den Satz, mit dem der Mensch die Arbeit verlangt hat, Zeichen für Zeichen; ein Gruß oder eine Frage zählt nicht.
3. Beginnen und abarbeiten wie auf dem direkten Weg.
4. Testen nach `/super-qa`: jedes Kriterium mit Beleg durchgehen, `harness karte bericht <Nummer> --getestet <je Punkt: getan, gesehen>`.
5. Prüfen nach `/super-review`: das Ergebnis gegen den Auftrag halten, `harness karte bericht <Nummer> --geprueft <was, womit, was auffiel>`.
6. Abschließen: `harness karte abschliessen <Nummer>`. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja.

## Zweig, Hochladen, Zusammenführen (direkter und einfacher Weg)

- Wer baut, arbeitet auf dem Zweig `karte-<Nummer>` und lädt ihn selbst hoch, spätestens vor dem Bericht (`zweigeHochladen`: an ohne Rückfrage, aus nur mit Ja).
- Zusammengeführt wird nach Test und Prüfung, vor dem Abschluss. Arbeitest du für einen Orchestrator, tut er es, in den Auftragszweig. Sonst tust du es selbst, nach main, wie der Schalter `nachMain` es sagt.

## Erweiterter Weg und Software-Weg

Du bist Orchestrator und startest super-board selbst: Skill `board-abarbeiten`. Auf dem Software-Weg kommen Arbeitskopie, Tests, Änderungsanfrage (Pull Request) und Prüfgate dazu. Dort endet eine Karte in dieser Reihenfolge:

1. Der Prüfer schreibt sein Ja als Bericht an die Karte. Damit ist er fertig; die Karte bleibt in Review.
2. Der Pull Request wird in den Auftragszweig zusammengeführt: in einem Lauf von super-board vom Prüfer, bei sichtbaren Sitzungen vom Orchestrator nach dem Ja des Prüfers. Nach main geht danach nur der ganze Auftrag in einem Stück. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja.
3. Danach schließt die Karte, wer sie steuert: `harness karte abschliessen <Nummer>`. Vorher hält der Befehl an und sagt, worauf sie wartet. Hat GitHub sie beim Zusammenführen schon geschlossen, bringt er sie nach Done.

## Spalten

Backlog (angelegt), Ready (freigegeben), Building (in Arbeit), QA (wird ausprobiert), Review (wird geprüft), Blocked (wartet auf eine Antwort), Done (fertig). Ob der Orchestrator nach Ready zieht, Fragen aus Blocked beantwortet und fertige Sitzungen ohne Rückfrage archiviert, sagen `ready`, `fragenSelbst` und `archivierenSelbst` (`harness einstellung zeigen`); ohne eigene Wahl folgen sie dem Auto-Modus.

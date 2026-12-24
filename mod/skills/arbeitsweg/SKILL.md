---
name: arbeitsweg
description: Die vier Arbeitswege des Harness (direkt, einfach, erweitert, software), welcher für eine Karte gilt und wie eine Karte beginnt und endet. Nimm ihn, wenn eine neue Aufgabe kommt oder du nicht weißt, wie es an einer Karte weitergeht.
---

# Arbeitsweg

Jede Arbeit, die etwas ändert, hat eine Karte. Ohne Karte gehen: Fragen beantworten, Planen, Karten pflegen und Aufräumen in Git. Unterpunkte, Folgearbeiten und Helfer bleiben auf derselben Karte.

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

Die Karte gibt es schon, und sie ist freigegeben. Du klärst nichts neu mit dem Menschen und legst keine Karte an.

1. Beginnen: `harness karte beginnen <Nummer>`.
2. Selbst planen (`/plan`) und jeden Unterpunkt selbst ausarbeiten. Fehlen Unterpunkte, kommen sie an dieselbe Karte: `harness karte unterpunkte <Nummer> --unter <Schritt> -- <Unterpunkt> <Unterpunkt>`.
3. Jeden Unterpunkt sofort abhaken: `harness karte haken <Nummer> <Schritt>`.
4. Bericht: `harness karte bericht <Nummer> --getan <was und wo>`. Test, Prüfung und Abschluss laufen danach so, wie es der Weg der Auftragskarte vorgibt.

## Einfacher Weg

1. Unklares mit dem Menschen klären (`/grill-me`); Fakten suchst du selbst. Lässt sich ein Skill von super-board nicht aufrufen, nennt `harness software anleitung <Skill>` seine Datei (für `/grill-me` ist es `grilling`): lies sie ganz und richte dich danach.
2. Eine Karte im Ticketformat anlegen: `harness karte anlegen --titel … --problem … --intent … --goal … --scope … --zitat <Wortlaut> -- <Schritt 1> <Schritt 2>`. Der Auftrag im Chat ist die Freigabe.
3. Beginnen und abarbeiten wie auf dem direkten Weg.
4. Testen nach `/super-qa`: jedes Kriterium mit Beleg durchgehen, `harness karte bericht <Nummer> --getestet <je Punkt: getan, gesehen>`.
5. Prüfen nach `/super-review`: das Ergebnis gegen den Auftrag halten, `harness karte bericht <Nummer> --geprueft <was, womit, was auffiel>`.
6. Abschließen: `harness karte abschliessen <Nummer>`. Hochladen auf den Hauptzweig und Veröffentlichen nur nach seinem Wort.

## Erweiterter Weg und Software-Weg

Du bist Orchestrator und startest super-board selbst: Skill `board-abarbeiten`. Auf dem Software-Weg kommen Arbeitskopie, Tests, Änderungsanfrage und Prüfgate dazu; zusammengeführt wird erst nach dem Menschen.

## Spalten

Backlog (angelegt), Ready (freigegeben), Building (in Arbeit), QA (wird ausprobiert), Review (wird geprüft), Blocked (wartet auf einen Menschen), Done (fertig). Auf dem erweiterten Weg und dem Software-Weg zieht der Mensch nach Ready.

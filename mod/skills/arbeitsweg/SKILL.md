---
name: arbeitsweg
description: Die drei Arbeitswege des Harness (direkt, allgemein, Software), welcher gilt und wie eine Karte beginnt und endet. Nimm ihn, wenn eine neue Aufgabe kommt.
---

# Arbeitsweg

Jede Arbeit, die etwas ändert, hat eine Karte. Ohne Karte gehen: Fragen beantworten, Planen, Karten anlegen und Git-Pflege.

## Welcher Weg gilt

Er steht in der Einstellung des Harness, des Projekts oder der Sitzung: `harness einstellung zeigen --feld arbeitsweg --projekt <Name>`. Sagt der Mensch im Chat etwas anderes, gilt sein Wort. Du stellst den Weg nicht um.

| Weg | Wer arbeitet | Braucht |
|---|---|---|
| direkt | diese eine Sitzung | ein Repo auf GitHub |
| allgemein | Planer, Bauer, Tester und Prüfer an einem Board | Repo und Board |
| Software | super-board | Repo, Board, super-board im Projekt (Skill `software-weg`) |

## Wie eine Karte beginnt und endet

1. Problem, Intent, Goal und Scope aus dem Auftrag ableiten. Nur Unklares fragen.
2. Die Karte anlegen: `harness karte anlegen --titel … --problem … --intent … --goal … --scope … --zitat <Wortlaut> -- <Schritt 1> <Schritt 2>`.
3. Beginnen: `harness karte beginnen <Nummer>`.
4. Jeden erledigten Schritt sofort abhaken: `harness karte haken <Nummer> <Schritt>`.
5. Am Ende jeden Punkt mit Beleg prüfen: `harness karte bericht <Nummer> --geprueft …`.
6. Abschließen: `harness karte abschliessen <Nummer>`. Das geht nur, wenn alle Schritte abgehakt sind und eine Prüfung an der Karte steht.

## Direkter Weg

Du machst alles selbst, in dieser Reihenfolge: Unklares klären (Skill `planen`), Karte anlegen, Schritte abarbeiten (Skill `bauen`), ausprobieren (Skill `testen`), Ergebnis prüfen (Skill `pruefen`).

## Allgemeiner Weg

Du bist Orchestrator: Skill `board-abarbeiten`.

## Spalten

Backlog (angelegt), Ready (freigegeben), Building (in Arbeit), QA (wird ausprobiert), Review (wird geprüft), Blocked (wartet auf einen Menschen), Done (fertig). Wer nach Ready ziehen darf, ist eingestellt.

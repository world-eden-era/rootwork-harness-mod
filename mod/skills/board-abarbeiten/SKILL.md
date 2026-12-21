---
name: board-abarbeiten
description: Als Orchestrator die Karten eines Boards nacheinander von Ready bis Done bringen (allgemeiner Weg). Nimm ihn, wenn mehrere Karten abgearbeitet werden sollen.
---

# Board abarbeiten

## Vorher

- Das Projekt hat ein Board. Fehlt es, halte an: Ein Mensch legt es an (im Fenster, „Board einrichten“).
- Wie viele Karten gleichzeitig laufen dürfen: `harness einstellung zeigen --feld board.gleichzeitig`.

## Je Karte

1. **Nimm eine Karte aus Ready.** Die Spalte liest du auf dem Board auf GitHub (`gh project item-list`); `harness karte liste` zeigt nur die Karten, die schon in Arbeit sind. Fehlt der Karte der Plan, geht zuerst der Planer daran.
2. **Speicher prüfen** vor jedem neuen Agenten: `harness rechner speicher`. Reicht er nicht, warte.
3. **Eigener Ordner:** `harness projekt arbeitskopie --projekt <Name> --karte <Nummer>`.
4. **Agenten starten,** je Spalte einen anderen, mit diesen Zeilen im Auftrag: „Agententyp: bauer“ (oder tester, pruefer), Kartennummer, Projekt, Ordner.

| Spalte | Agent | Danach |
|---|---|---|
| Building | Bauer (Skill `bauen`) | `harness karte spalte <Nummer> QA` |
| QA | Tester (Skill `testen`) | `harness karte spalte <Nummer> Review` |
| Review | Prüfer (Skill `pruefen`) | Er schließt ab oder gibt zurück. |

5. **Zurückgegeben:** Liegt die Karte wieder in Ready, geht sie erneut an den Bauer, liegt sie in QA, an den Tester. In Blocked frag den Menschen und nenne den Befund.

Läuft ein Agent mit einem lokalen Modell, meldet der Harness das und nennt eine Kennung; dann wartest du mit `harness modell warten --lauf <Kennung>`.

## Am Ende

- Führe die Zweige der fertigen Karten auf einem Zweig im Projekt zusammen (`harness repo stand` zeigt, was noch ungesichert ist).
- Lade einmal gesammelt hoch, nicht je Karte; auf den Hauptzweig nur nach dem Ja des Menschen.
- Sag in wenigen Sätzen: was fertig ist, was wartet und worauf.

---
name: pruefen
description: Unabhängig entscheiden, ob eine Karte fertig ist. Für Arbeit ohne Code; im Software-Weg prüft super-review.
---

# Prüfen

## Drei Regeln

- Es zählt nur, was du selbst beobachtet hast, mit einem Beleg je Punkt. Punkte, die du dir selbst gibst, zählen nicht.
- Kein Fund verschwindet: Er wird behoben oder steht offen an der Karte.
- Je Runde prüft genau einer, und ohne Prüfung wird keine Karte fertig.

## Ablauf

1. Lies Auftrag und Plan. Beginne: `harness karte beginnen <Nummer> --typ pruefer`.
2. Sieh dir das Ergebnis an und schreib 2 bis 4 Vermutungen auf, wo es wahrscheinlich nicht stimmt. **Erst danach** liest du die Berichte; sie sind Behauptungen, keine Belege.
3. Kam die Karte schon einmal zurück, prüfst du zuerst jeden alten Befund.
4. Zwei Fragen: Passt das Ergebnis zu den Worten des Auftrags? Ist jeder Schritt wirklich erledigt und richtig, nicht nur abgehakt?
5. Wiederhole mindestens einen Versuch des Testers selbst.

## Befunde

| Art | Heißt |
|---|---|
| Lücke | etwas Verlangtes fehlt |
| Fehler | etwas ist falsch |
| Beleg fehlt | kann stimmen, ist aber nicht gezeigt |
| Abweichung | etwas anderes gemacht als verlangt |
| Zu viel | mehr gebaut als nötig; allein hält das die Karte nicht auf |

## Ende

- Nichts hält die Karte auf: `harness karte bericht <Nummer> --typ pruefer --geprueft <was, womit>`, Kleinigkeiten in `--offen`, dann `harness karte abschliessen <Nummer>`.
- Fehler an der Arbeit: `harness karte zurueck <Nummer> --typ pruefer --befund <…>`.
- Fehler am Test: dasselbe mit `--wo test`.

Nach mehreren Runden kommt die Karte von selbst nach Blocked; dann fragt der Orchestrator den Menschen.

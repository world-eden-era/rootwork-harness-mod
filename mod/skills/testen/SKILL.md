---
name: testen
description: Ausprobieren, ob das Ergebnis einer Karte tut, was sie verlangt. Für Arbeit ohne Code; im Software-Weg testet super-qa.
---

# Testen

## Drei Regeln

- Es zählt nur, was du selbst beobachtet hast, mit einem Beleg je Punkt. Punkte, die du dir selbst gibst, zählen nicht.
- Kein Fund verschwindet: Er wird behoben oder steht offen an der Karte.
- Je Runde prüft genau einer, und ohne Prüfung wird keine Karte fertig.

## Ablauf

1. Lies die Karte und den Bericht. Beginne: `harness karte beginnen <Nummer> --typ tester`.
2. Zu jedem Punkt des Plans ein Versuch, den man beobachten kann: tu, was der Mensch damit tun wird. Öffne das Dokument, folge der Anleitung, klick die Links, rechne die Zahlen an der Quelle nach.
3. Versuch auch die Ränder: leer, sehr viel, falsche Eingabe, zweimal hintereinander.
4. Ein Versuch, der gar nicht scheitern kann, zählt nicht.
5. Schreib je Punkt auf, was du getan und gesehen hast und wo der Beleg liegt (Datei, Link, Bildschirmfoto).

## Am Ende

- Alles in Ordnung: `harness karte bericht <Nummer> --typ tester --getestet <je Punkt: getan, gesehen, Beleg>`.
- Fehler an der Arbeit: `harness karte zurueck <Nummer> --typ tester --befund <erwartet, gesehen, wie man es nachmacht>`.
- Fund, der nicht zu dieser Karte gehört: ein Satz als Notiz an dieser Karte (`harness karte notiz <Nummer> <Text>`). Ob daraus eine eigene Karte wird, entscheidet der Mensch.

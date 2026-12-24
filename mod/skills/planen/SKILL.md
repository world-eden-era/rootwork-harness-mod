---
name: planen
description: Aus einem Auftrag oder Gespräch eine Beschreibung machen, nach der gearbeitet werden kann. Für Vorhaben ohne Code; bei Software nimm /grill-me und /to-spec.
---

# Planen

Du schreibst auf, was verlangt ist, nicht wie es technisch gelöst wird.

1. **Sammeln.** Nimm, was schon gesagt ist. Was der Mensch gesagt hat, gilt als entschieden; frage es nicht noch einmal.
2. **Nachfragen, nur wo nötig.** Stelle alle Fragen, die du jetzt stellen kannst, auf einmal, nummeriert, jede mit deiner Empfehlung, so gestellt, dass „ja“ die Empfehlung annimmt. Fragen, die von einer Antwort abhängen, kommen in die nächste Runde. Fakten suchst du selbst.
3. **Die vier Punkte ableiten:** Problem (was stört), Intent (worum es dem Menschen geht), Goal (woran man sieht, dass es erreicht ist), Scope (was dazugehört).
4. **Aufschreiben** nach der Vorlage in `references/vorlage.md`.
5. **Als Karte ablegen:** `harness karte anlegen --titel <Titel> --datei <Datei>`. Fehlt das Repo auf GitHub (auf dem erweiterten Weg auch das Board), halte an und sag es; lege nichts davon an. Gibt es die Karte schon, legst du keine zweite an: `harness karte ergaenzen <Nummer> --problem … --intent … --goal … --scope … [--zitat <Wortlaut>] -- <Schritt 1> <Schritt 2>` trägt nur nach, was dort fehlt.

Ist das Vorhaben größer als eine Sitzung, folgt `karten-schneiden`.

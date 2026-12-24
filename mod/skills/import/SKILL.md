---
name: import
description: Einen Menschen durch den Import eines Projekts auf GitHub begleiten (vorhandene Aufgaben werden Karten). Nimm ihn, wenn ein Import gewünscht ist oder unterbrochen wurde.
---

# Import begleiten

1. **Ansehen:** `harness import quellen`, dann `harness import vorschau --projekt <Name>` (oder `--pfad <Ordner oder Datei>`). Die Vorschau legt nichts an. Nenne die Zahlen und **jeden Hinweis**: Dort steht, was nicht oder nicht sicher mitkommt, je Art mit Anzahl und Beispiel. Fragt der Mensch, ob alles mitkommt, antworte mit den Hinweisen, nie mit einem bloßen Ja.
2. **Der Mensch startet den Import selbst,** im Fenster mit „Importieren“. Du startest ihn nicht.
3. **Nachsehen:** `harness import stand --projekt <Name>`. Karten ohne Projektphase hängst du nach ihrem Inhalt ein: `harness import einsortieren --projekt <Name> --karte 12,13 --phase <Name der Phase>`.
4. **super-board:** Gilt für das Projekt der erweiterte Weg oder der Software-Weg, braucht es super-board. Der Import richtet es selbst ein und sagt am Ende, was noch fehlt (zum Beispiel ein Board). Ging es nicht, steht der Grund im Satz; nachholen: `harness software einrichten --projekt <Name>`.
5. **Roadmap:** `harness roadmap bauen`; die gebaute Datei veröffentlichst du unter der Adresse aus der Einstellung (`harness einstellung zeigen --feld roadmap.adresse`).

## Wenn etwas nicht geht

- **„Der Import ist noch nicht fertig“** oder im Stand „unterbrochen“: Sag, was fertig ist, was fehlt und warum; das steht im Satz. Ist der Grund behoben (zum Beispiel die Anmeldung), startet der Mensch den Import noch einmal, im Fenster oder mit dem Befehl aus dem Satz. Der nächste Lauf holt an jeder Karte nach, was ihr fehlt, und legt nichts doppelt an.
- **Zwei Ordner im Satz:** Name, Ordner und Quelle passen nicht zusammen. Frag den Menschen, welches Projekt gemeint ist; ein Projekt heißt wie sein Ordner.
- **Eine Karte auf GitHub ist anders als die Quelle:** Hat dort jemand gearbeitet, bleibt es so. Der Import überschreibt keine Arbeit.

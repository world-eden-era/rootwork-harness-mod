---
name: import
description: Einen Menschen durch den Import eines Projekts auf GitHub begleiten (vorhandene Aufgaben werden Karten). Nimm ihn, wenn ein Import gewünscht ist oder unterbrochen wurde.
---

# Import begleiten

1. **Ansehen:** `harness import quellen`, dann `harness import vorschau --projekt <Name>` (oder `--pfad <Ordner oder Datei>`). Die Vorschau legt nichts an. Nenne die Zahlen.
2. **Der Mensch startet den Import selbst,** im Fenster mit „Importieren“. Du startest ihn nicht.
3. **Nachsehen:** `harness import stand --projekt <Name>`. Karten ohne Projektphase hängst du nach ihrem Inhalt ein: `harness import einsortieren --projekt <Name> --karte 12,13 --phase <Name der Phase>`.
4. **Roadmap:** `harness roadmap bauen`; die gebaute Datei veröffentlichst du unter der Adresse aus der Einstellung (`harness einstellung zeigen --feld roadmap.adresse`).

Steht der Stand auf „unterbrochen“, bitte den Menschen, den Import noch einmal zu starten. Nichts wird doppelt angelegt.

---
name: roadmap
description: Die Roadmap-Seite mit allen Projekten und Karten bauen, zeigen und unter ihrer festen Adresse aktualisieren. Nimm ihn, wenn der Mensch die Roadmap sehen oder erneuern will oder eine Karte dort öffnen möchte.
---

# Roadmap

Die Roadmap zeigt alle Projekte des Harness mit ihren Phasen und Karten. Quelle ist GitHub; ändern lässt sich dort nichts, geändert werden die Karten.

- **Zeigen:** `harness roadmap zeigen [--projekt <Name>] [--karte <Nummer>]` nennt eine Adresse auf diesem Rechner. Öffne sie im Browser-Fenster der App; sie braucht keine Anmeldung. Die Knöpfe im Fenster des Harness tun dasselbe.
- **Neu bauen:** `harness roadmap bauen` holt den Stand aus GitHub und nennt je Projekt die Zahl der Karten und, was fehlt, mit Grund. Sag dem Menschen die Lücken, statt nur „ist gebaut“.
- **Veröffentlichen:** Nur wenn der Mensch es will. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja. Die feste Adresse steht in der Einstellung `roadmap.adresse`; gibt es noch keine, trägst du sie nach dem ersten Veröffentlichen ein (`harness rechner anschliessen --roadmap <Adresse>`). Lies die Seite dort zuerst: Steht etwas darauf, das in deinem Bau fehlt (ein anderer Harness kann an dieselbe Adresse schreiben), überschreibst du nichts und fragst ihn.
- **Fehlt eine Karte oder steht sie falsch:** Sieh sie dir an (`harness karte zeigen <Nummer> --projekt <Name>`). Karten ohne Projektphase hängst du ein: `harness import einsortieren --projekt <Name> --karte <Nummern> --phase <Name der Phase>`.

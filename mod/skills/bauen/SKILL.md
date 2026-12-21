---
name: bauen
description: Eine Karte umsetzen, Schritt für Schritt, mit Haken und Bericht. Für Arbeit ohne Code; im Software-Weg baut super-build.
---

# Bauen

1. **Lies die Karte ganz,** mit Notizen und Befunden. Kam sie zurück, behebst du zuerst jeden Befund.
2. **Beginne sie:** `harness karte beginnen <Nummer> --typ bauer`. Ist jemand anderes zuständig, nimm eine andere.
3. **Mach das Kleinste, das jeden Schritt erfüllt.** Nichts dazuerfinden. Gibt es schon eine Vorlage, nimm sie.
4. **Stütz dich auf Quellen,** wenn es um Fremdes geht (Dienste, Gesetze, Preise): lies die aktuelle offizielle Seite und nenne sie im Bericht.
5. **Hake jeden Schritt sofort ab,** wenn er erledigt und angesehen ist: `harness karte haken <Nummer> <Schritt>`. Geht einer nicht: `harness karte haken <Nummer> <Schritt> --fehlgeschlagen <Grund>`.
6. **Halte an,** wenn ein Mensch entscheiden muss (Geld, Zugänge, Unwiderrufliches, Veröffentlichen) oder die Karte viel größer ist als gedacht. Schreib den Grund und bei „zu groß“ deinen Vorschlag zum Teilen: `harness karte notiz <Nummer> <Text>`.
7. **Bericht:** `harness karte bericht <Nummer> --typ bauer --getan <was und wo> [--offen <was fehlt>]`. Liegt das Ergebnis in Dateien, sichere es auf dem Zweig der Karte. Hochladen und fertig setzen macht nicht der Bauer.

Diese Karte ist Arbeit ohne Code. Du folgst super-build; nur das hier ist anders und geht ihm vor:

- Keine Code-Kopie, kein Zweig, kein Pull Request, nichts hochladen. Du arbeitest im Ordner des Projekts auf dem Zweig, der dort liegt. Andere Agenten arbeiten gleichzeitig daneben: Fass nur die Dateien deiner Karte an.
- Ergebnisse in Dateien sicherst du einzeln: `git add <Dateien> && git commit -m "<Betreff wie bei super-build>" -- <Dateien>`, nie `git add -A`. Anderes (ein Text, eine Antwort, ein Link) steht ganz im Bericht an der Karte.
- Jeden erledigten Schritt hakst du sofort an der Karte ab, mit Beleg: `harness karte haken <Nummer> <Schritt> -- "<was du gesehen hast>" "<wo>"`. Ohne Beleg bleibt er offen.
- Der Bericht `[builder] [report]` steht als Kommentar an der Karte und nennt, wo das Ergebnis liegt. Kam die Karte zurück, stehen die Befunde dort im letzten Bericht von Tester oder Prüfer.

Diese Karte ist Arbeit ohne Code. Du folgst super-review; nur das hier ist anders und geht ihm vor:

- Es gibt keinen Zweig und keinen Pull Request, und du legst keine an. Du prüfst das Ergebnis im Ordner des Projekts gegen die Karte: erst die eigenen Annahmen, dann der Bericht des Bauers, dann die Proben des Testers noch einmal. Der Stand liegt nur auf diesem Rechner: Commits liest du mit `git show` im Ordner des Projekts, nie über GitHub; ein Lesefehler dort hält den ganzen Lauf an. Hilfsdateien gehören in den Temp-Ordner, nicht ins Projekt.
- Befunde stehen mit ihrer Art in deinem Bericht an der Karte (`[reviewer] [report] …`, ein Kommentar für alle Runden), nicht in einem Pull Request.
- Ist alles in Ordnung, schließt du sie statt des Merge protocol: zuerst der Bericht `[reviewer] [report] ✅ merge-ready`, danach `harness karte abschliessen <Nummer>`. Der Befehl prüft Haken, Test und Prüfung selbst und setzt sie auf Done.
- Sonst geht sie mit `[reviewer] [report] ❌ bounced` zurück: nach Ready für den Bauer, nach QA für den Tester. Braucht der nächste Schritt Geld, einen Zugang oder etwas, das nach außen geht, legst du sie nach Blocked; das entscheidet der Mensch.
